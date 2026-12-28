package app.pulse.hc

import android.app.NativeActivity
import android.content.Context
import android.os.Bundle
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.RespiratoryRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The app's only screen: the Blood UI, drawn by libpulse_blood.so.
 *
 * Android starts this instead of the React Native activity. Before the native surface opens, this reads Health Connect,
 * lays the days out in the shape the Blood engine takes, scores them through the same JNI export the app already had,
 * and writes the answer where the UI reads it. The UI therefore draws a day that exists, and when it cannot, it draws
 * the reason instead of a screen of numbers nobody measured.
 */
class PulseActivity : NativeActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    writeRows()
    super.onCreate(savedInstanceState)
  }

  /** Writes the scored rows, or the reason there are none. Never throws, never blocks past the read. */
  private fun writeRows() {
    val text = try {
      read()
    } catch (t: Throwable) {
      failure(t.message ?: t.javaClass.simpleName)
    }
    try {
      val target = File(filesDir, ROWS_FILE)
      val tmp = File(filesDir, "$ROWS_FILE.tmp")
      tmp.writeText(text)
      if (!tmp.renameTo(target)) {
        target.writeText(text)
        tmp.delete()
      }
    } catch (t: Throwable) {
      // No file is written; the UI reports that as no data rather than as zeroes.
    }
  }

  private fun read(): String {
    val client = HealthConnectClient.getOrCreate(this)
    val granted = runBlocking { client.permissionController.getGrantedPermissions() }
    if (PERMISSIONS.any { it !in granted }) return failure("health_connect_permission_missing")
    val fixture = runBlocking { fixture(client) }
    // scoreJson runs the Blood engine inside libhcv.so and answers with the rows array. The wrapper keeps one schema on
    // both paths, so the UI never has to guess which of the two it got.
    return JSONObject().put("reason", "").put("rows", JSONArray(HealthBridge.scoreJson(fixture))).toString()
  }

  /** The engine's fixture for the last DAYS local days. A record the phone does not hold stays null. */
  private suspend fun fixture(client: HealthConnectClient): String {
    val zone = ZoneId.systemDefault()
    val today = LocalDate.now(zone)
    val first = today.minusDays((DAYS - 1).toLong())
    val range = TimeRangeFilter.between(first.atStartOfDay(zone).toInstant(), today.plusDays(1).atStartOfDay(zone).toInstant())

    val sleep = client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, timeRangeFilter = range)).records
    val rhr = client.readRecords(ReadRecordsRequest(RestingHeartRateRecord::class, timeRangeFilter = range)).records
    val hrv = client.readRecords(ReadRecordsRequest(HeartRateVariabilityRmssdRecord::class, timeRangeFilter = range)).records
    val resp = client.readRecords(ReadRecordsRequest(RespiratoryRateRecord::class, timeRangeFilter = range)).records
    val steps = client.readRecords(ReadRecordsRequest(StepsRecord::class, timeRangeFilter = range)).records

    val days = JSONArray()
    var date = first
    while (!date.isAfter(today)) {
      val start = date.atStartOfDay(zone).toInstant()
      val end = date.plusDays(1).atStartOfDay(zone).toInstant()
      days.put(day(date, start, end, sleep, rhr, hrv, resp, steps))
      date = date.plusDays(1)
    }

    val meta = JSONObject()
      .put("max_hr", 0)          // 0 means "use the engine's own estimate"; the profile is not read here yet
      .put("goal_hours", 7.5)
      .put("tz_offset_s", zone.rules.getOffset(Instant.now()).totalSeconds)
      .put("sex_male", true)
      .put("age", 0)
      .put("scoring_version", 0)
    return JSONObject().put("meta", meta).put("days", days).toString()
  }

  private fun day(
    date: LocalDate,
    start: Instant,
    end: Instant,
    sleep: List<SleepSessionRecord>,
    rhr: List<RestingHeartRateRecord>,
    hrv: List<HeartRateVariabilityRmssdRecord>,
    resp: List<RespiratoryRateRecord>,
    steps: List<StepsRecord>,
  ): JSONObject {
    val inDay = { s: Instant, e: Instant -> !e.isBefore(start) && !s.isAfter(end) }
    val sessions = sleep.filter { !it.endTime.isBefore(start) && !it.startTime.isAfter(end) }
    val main = sessions.maxByOrNull { Duration.between(it.startTime, it.endTime).toMinutes() }

    val segs = JSONArray()
    var asleep = 0L
    if (main != null) {
      for (stage in main.stages) {
        segs.put(JSONObject().put("s", stage.startTime.epochSecond).put("e", stage.endTime.epochSecond).put("stage", stageIndex(stage.stage)))
        if (stage.stage == SleepSessionRecord.STAGE_TYPE_LIGHT || stage.stage == SleepSessionRecord.STAGE_TYPE_DEEP || stage.stage == SleepSessionRecord.STAGE_TYPE_REM) {
          asleep += Duration.between(stage.startTime, stage.endTime).toMinutes()
        }
      }
      if (main.stages.isEmpty()) asleep = Duration.between(main.startTime, main.endTime).toMinutes()
    }

    return JSONObject()
      .put("day", date.toString())
      .put("epoch_day", date.toEpochDay())
      .put("day_start", start.epochSecond)
      .put("day_end", end.epochSecond)
      .put("has_main", main != null)
      .put("main_start", main?.startTime?.epochSecond ?: JSONObject.NULL)
      .put("main_end", main?.endTime?.epochSecond ?: JSONObject.NULL)
      .put("main_asleep_min", if (main == null) JSONObject.NULL else asleep)
      .put("main_processed", main?.stages?.isNotEmpty() ?: false)
      .put("main_stages_status", if (main == null) JSONObject.NULL else if (main.stages.isEmpty()) "NO_STAGES" else "SUCCEEDED")
      .put("segs", segs)
      .put("naps_asleep_min", sessions.filter { it !== main }.sumOf { Duration.between(it.startTime, it.endTime).toMinutes() })
      .put("hrv_ms", average(hrv.filter { inDay(it.time, it.time) }.map { it.heartRateVariabilityMillis }))
      .put("rhr", average(rhr.filter { inDay(it.time, it.time) }.map { it.beatsPerMinute.toDouble() }))
      .put("resp_bpm", average(resp.filter { inDay(it.time, it.time) }.map { it.rate }))
      .put("temp_delta_c", JSONObject.NULL)      // needs a baseline the app kept; an absolute reading is not a delta
      .put("sleeping_hr", JSONObject.NULL)
      .put("inactive_hr", JSONObject.NULL)
      .put("awake_runs", JSONArray())
      .put("awake_steps", steps.filter { inDay(it.startTime, it.endTime) }.sumOf { it.count })
      .put("workouts", JSONArray())
      .put("expected", JSONObject()
        .put("sleep", JSONObject.NULL).put("need_min", JSONObject.NULL).put("bank_min", JSONObject.NULL)
        .put("debt_min", JSONObject.NULL).put("consistency", JSONObject.NULL).put("recovery", JSONObject.NULL)
        .put("strain", JSONObject.NULL))
  }

  /** Health Connect's stage constants as the engine's four: awake 0, light 1, deep 2, rem 3. */
  private fun stageIndex(stage: Int): Int = when (stage) {
    SleepSessionRecord.STAGE_TYPE_LIGHT -> 1
    SleepSessionRecord.STAGE_TYPE_DEEP -> 2
    SleepSessionRecord.STAGE_TYPE_REM -> 3
    else -> 0
  }

  private fun average(values: List<Double>): Any = if (values.isEmpty()) JSONObject.NULL else values.average()

  private fun failure(reason: String) = JSONObject().put("reason", reason).put("rows", JSONArray()).toString()

  companion object {
    /** The file the Blood UI reads, in the app's own files directory. */
    const val ROWS_FILE = "pulse_rows.json"

    /** Days of history. The engine folds each day from the ones before it, so the first days are warm-up. */
    const val DAYS = 30

    private val PERMISSIONS = setOf(
      HealthPermission.getReadPermission(SleepSessionRecord::class),
      HealthPermission.getReadPermission(RestingHeartRateRecord::class),
      HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
      HealthPermission.getReadPermission(RespiratoryRateRecord::class),
      HealthPermission.getReadPermission(StepsRecord::class),
    )
  }
}
