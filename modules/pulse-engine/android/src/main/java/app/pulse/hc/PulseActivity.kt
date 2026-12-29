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
  /**
   * Every step is named, and every step can fail without taking the app down with it.
   *
   * The native surface is loaded by super.onCreate, and that is where a missing or unloadable libpulse_blood.so fails -
   * an UnsatisfiedLinkError thrown before a single frame exists. A crash there tells nobody anything, so each step is
   * caught and, if one fails, the activity draws a plain page naming it. That page is ugly and it is the whole point:
   * the next install says which link broke instead of closing on the icon.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    var step = "start"
    try {
      // The very first frame is plain Android text, so a phone that dies later still showed something.
      step = "first frame"
      trace(step)
      // The Blood surface draws edge to edge, so without this the card's title sits under the status bar clock.
      // Letting the decor fit the system windows keeps the whole screen below the status bar and above the nav bar.
      try {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
          window.setDecorFitsSystemWindows(true)
        } else {
          @Suppress("DEPRECATION")
          window.decorView.systemUiVisibility = 0
        }
      } catch (t: Throwable) {
        trace("insets: ${t.javaClass.name}")
      }
      setContentView(startingPage("Pulse is starting"))
      step = "previous crash"
      trace(step)
      val crashed = lastCrashText()
      if (crashed != null) {
        setContentView(startingPage(crashed))
        return
      }
      step = "health connect read"
      trace(step)
      writeRows()
      step = "native surface"
      trace(step)
      super.onCreate(savedInstanceState)
      trace("native surface open")
      askForHealthPermissions()
    } catch (t: Throwable) {
      trace("failed at $step: ${t.javaClass.name}: ${t.message}")
      showFailure(step, t)
    }
  }

  /**
   * Asks Health Connect for the reads the engine needs, once the surface is up.
   *
   * Without this the app can only ever draw the honest empty page: the read path returns "permission missing" forever,
   * because nothing else in the app ever asks. The request goes out after the surface opens so the dialog has a resumed
   * activity to sit on, and a granted answer writes the rows again and restarts the screen so it draws them.
   */
  private fun askForHealthPermissions() {
    try {
      if (hasAllPermissions()) return
      requestPermissions(PERMISSIONS.toTypedArray(), REQUEST_CODE)
      trace("asked for health permissions")
    } catch (t: Throwable) {
      trace("permission request failed: ${t.javaClass.name}: ${t.message}")
    }
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode != REQUEST_CODE) return
    try {
      val granted = grantResults.count { it == android.content.pm.PackageManager.PERMISSION_GRANTED }
      trace("permission result: $granted of ${grantResults.size} granted")
      writeRows()
      // The Blood screen reads the rows once, when its surface opens, so a restart is what makes it draw them.
      if (granted == grantResults.size && grantResults.isNotEmpty()) recreate()
    } catch (t: Throwable) {
      trace("after permissions: ${t.javaClass.name}: ${t.message}")
    }
  }

  /** Whether every read the engine needs is already granted. A failure here reads as "not granted", never as a crash. */
  private fun hasAllPermissions(): Boolean = try {
    val client = HealthConnectClient.getOrCreate(this)
    val granted = runBlocking { client.permissionController.getGrantedPermissions() }
    PERMISSIONS.all { it in granted }
  } catch (t: Throwable) {
    false
  }

  /**
   * Appends one line to files/pulse_startup.log.
   *
   * The last line of that file says how far startup got, which is the only evidence left when the failure is a native
   * fault that no Java catch can see. Tracing is a diagnostic, so it never throws and never blocks the launch.
   */
  private fun trace(step: String) {
    try {
      File(filesDir, TRACE_FILE).appendText("$step\n")
    } catch (t: Throwable) {
      // A missing trace must not be the reason the app dies.
    }
  }

  /** Plain scrolling text, built with nothing but the framework, so it renders even when everything else does not. */
  private fun startingPage(body: String): android.view.View {
    val text = android.widget.TextView(this).apply {
      this.text = body
      setTextColor(android.graphics.Color.WHITE)
      textSize = 15f
      setPadding(44, 120, 44, 44)
      setTextIsSelectable(true)
    }
    return android.widget.ScrollView(this).apply {
      addView(text)
      setBackgroundColor(android.graphics.Color.rgb(19, 25, 29))
    }
  }

  /**
   * The text of the last run's crash, Java or native, or null when the last run ended cleanly.
   *
   * This is the whole point of the guard: a close with nothing on screen becomes a page of text on the next launch,
   * which is something he can photograph or copy instead of describing.
   */
  private fun lastCrashText(): String? {
    val java = try {
      val file = File(filesDir, CrashGuard.CRASH_FILE)
      if (file.isFile) file.readText() else null
    } catch (t: Throwable) {
      null
    }
    val native = try {
      val file = File(filesDir, NATIVE_CRASH_FILE)
      if (file.isFile) file.readText() else null
    } catch (t: Throwable) {
      null
    }
    if (java == null && native == null) return null
    return buildString {
      append("Pulse closed on the last run. This is what it recorded.\n\n")
      if (java != null) append("Java exception:\n").append(java).append("\n")
      if (native != null) append("Native fault:\n").append(native).append("\n")
      append("\nSend this text on. It names the failure, so the next build can fix it.")
    }
  }

  /** A plain Android page, built without the native library, naming the step that failed. */
  private fun showFailure(step: String, t: Throwable) {
    val message = try {
      "${t.javaClass.name}: ${t.message ?: "no message"}"
    } catch (inner: Throwable) {
      t.javaClass.name
    }
    val body = "Pulse could not start.\n\nFailed at: $step\n\n$message\n\n" +
      "libpulse_blood.so and libhcv.so are the two native libraries; the native surface step loads the first. " +
      "Send this text on and it says where to look."
    try {
      val text = android.widget.TextView(this).apply {
        this.text = body
        setTextColor(android.graphics.Color.WHITE)
        textSize = 15f
        setPadding(48, 120, 48, 48)
      }
      val scroll = android.widget.ScrollView(this).apply { addView(text) }
      scroll.setBackgroundColor(android.graphics.Color.rgb(19, 25, 29))
      setContentView(scroll)
    } catch (inner: Throwable) {
      // Nothing left to draw with; the exception above is at least in logcat.
    }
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
    val zone = profile().zone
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

    val owner = profile()
    val meta = JSONObject()
      .put("max_hr", owner.maxHr ?: 0)   // 0 means "use the engine's own estimate", which is what the app does too
      .put("goal_hours", owner.goalHours)
      .put("tz_offset_s", owner.zone.rules.getOffset(Instant.now()).totalSeconds)
      .put("sex_male", owner.male)
      .put("age", owner.age(today))
      .put("scoring_version", SCORING_VERSION)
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

  /** What the app knows about its owner, read from the store it already has. A missing profile reads as the defaults. */
  private fun profile(): Owner {
    val db = try {
      android.database.sqlite.SQLiteDatabase.openDatabase(
        getDatabasePath(DB_NAME).absolutePath, null, android.database.sqlite.SQLiteDatabase.OPEN_READONLY,
      )
    } catch (t: Throwable) {
      return Owner.DEFAULT
    }
    try {
      db.rawQuery("select birth_date, sex, max_hr, time_zone, sleep_goal from profile where id = 1", null).use { c ->
        if (!c.moveToFirst()) return Owner.DEFAULT
        val zone = try { ZoneId.of(c.getString(3)) } catch (t: Throwable) { ZoneId.systemDefault() }
        return Owner(
          birthDate = c.getString(0),
          male = c.getString(1)?.equals("male", ignoreCase = true) ?: true,
          maxHr = if (c.isNull(2)) null else c.getDouble(2),
          zone = zone,
          goalHours = goalHours(c.getString(4)),
        )
      }
    } catch (t: Throwable) {
      return Owner.DEFAULT
    } finally {
      try { db.close() } catch (t: Throwable) { }
    }
  }

  /** The sleep goal the app stores as JSON ({"hours":7.5,...}); the engine's own default when it is absent. */
  private fun goalHours(json: String?): Double = try {
    if (json.isNullOrBlank()) 7.5 else JSONObject(json).optDouble("hours", 7.5)
  } catch (t: Throwable) {
    7.5
  }

  private data class Owner(
    val birthDate: String?,
    val male: Boolean,
    val maxHr: Double?,
    val zone: ZoneId,
    val goalHours: Double,
  ) {
    /** Whole years on `day`, the way the app counts them: birthdays already passed this year. */
    fun age(day: LocalDate): Int = try {
      val born = LocalDate.parse(birthDate)
      var years = day.year - born.year
      if (day.monthValue < born.monthValue || (day.monthValue == born.monthValue && day.dayOfMonth < born.dayOfMonth)) years -= 1
      years.coerceAtLeast(0)
    } catch (t: Throwable) {
      0
    }

    companion object {
      val DEFAULT = Owner(birthDate = null, male = true, maxHr = null, zone = ZoneId.systemDefault(), goalHours = 7.5)
    }
  }

  companion object {
    /** The file the Blood UI reads, in the app's own files directory. */
    const val ROWS_FILE = "pulse_rows.json"

    /** How far the last startup got, one line per step. */
    const val TRACE_FILE = "pulse_startup.log"

    /** Where the native crash handler writes, next to the Java crash log. */
    const val NATIVE_CRASH_FILE = "native_crash.log"

    /** The code the permission request answers on. */
    const val REQUEST_CODE = 4711

    /** The app's own store, which holds the profile the engine's meta comes from. */
    const val DB_NAME = "pulse-store.db"

    /** The pipeline's scoring version, so a Blood row and a TypeScript row are stamped the same way. */
    const val SCORING_VERSION = 40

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
