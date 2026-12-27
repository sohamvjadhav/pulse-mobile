package app.pulse.hc

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.runBlocking
import java.time.LocalDate
import java.time.ZoneId

/**
 * The one app-side piece the Blood engine cannot own: Health Connect's client API is a Kotlin suspend API, so a
 * Context has to be handed in and the read awaited here. Every number leaves this class as a plain Long and goes
 * straight into libhcv.so; nothing is scored, shaped or interpreted in Kotlin.
 */
class HealthConnectBridge : Module() {
  override fun definition() = ModuleDefinition {
    Name("HealthConnectBridge")

    /** 2 means the Blood side found the Health Connect class and its getOrCreate method through JNI. */
    Function("probe") { HealthBridge.probe() }

    /** Steps recorded for `day` (yyyy-mm-dd). */
    Function("stepsOn") { day: String ->
      val ctx = appContext.reactContext ?: return@Function -1L
      val steps = stepsOn(ctx, day)
      if (steps < 0) -1L else HealthBridge.ingest(steps, 0L) / 1000
    }

    /** Asleep minutes recorded for `day`. */
    Function("sleepMinutesOn") { day: String ->
      val ctx = appContext.reactContext ?: return@Function -1L
      val minutes = sleepMinutesOn(ctx, day)
      if (minutes < 0) -1L else HealthBridge.ingest(0L, minutes) % 1000
    }
  }

  private fun stepsOn(context: Context, day: String): Long = runBlocking {
    val client = HealthConnectClient.getOrCreate(context)
    val zone = ZoneId.systemDefault()
    val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
    val end = start.plusSeconds(86_400)
    val response = client.readRecords(
      ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end)),
    )
    response.records.sumOf { it.count }
  }

  private fun sleepMinutesOn(context: Context, day: String): Long = runBlocking {
    val client = HealthConnectClient.getOrCreate(context)
    val zone = ZoneId.systemDefault()
    val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
    val end = start.plusSeconds(86_400)
    val response = client.readRecords(
      ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(start, end)),
    )
    response.records.sumOf { (it.endTime.epochSecond - it.startTime.epochSecond) / 60 }
  }
}
