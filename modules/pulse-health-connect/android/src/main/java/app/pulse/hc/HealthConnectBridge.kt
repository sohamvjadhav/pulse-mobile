package app.pulse.hc

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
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
  private val reads = setOf(
    HealthPermission.getReadPermission(StepsRecord::class),
    HealthPermission.getReadPermission(SleepSessionRecord::class),
  )

  override fun definition() = ModuleDefinition {
    Name("HealthConnectBridge")

    /** 2 means the Blood side found the Health Connect class and its getOrCreate method through JNI. */
    Function("probe") { HealthBridge.probe() }

    /** 424242 when the Blood library is bound and returning values; anything else means the library is the problem. */
    Function("constant") { HealthBridge.constant() }

    /** Whether Health Connect is available on this device: 3 available, 2 update required, 1 not supported. */
    Function("sdkStatus") {
      val ctx = appContext.reactContext ?: return@Function 1
      HealthConnectClient.getSdkStatus(ctx)
    }

    /** The read permissions this app has been granted, as Health Connect permission strings. */
    Function("grantedPermissions") {
      val ctx = appContext.reactContext ?: return@Function emptyList<String>()
      if (HealthConnectClient.getSdkStatus(ctx) != HealthConnectClient.SDK_AVAILABLE) return@Function emptyList<String>()
      val client = HealthConnectClient.getOrCreate(ctx)
      runCatching { runBlocking { client.permissionController.getGrantedPermissions() } }.getOrElse { emptySet() }
        .filter { it in reads }
    }

    /** The permissions the app still needs; empty means it can read. */
    Function("missingPermissions") {
      val ctx = appContext.reactContext ?: return@Function reads.toList()
      if (HealthConnectClient.getSdkStatus(ctx) != HealthConnectClient.SDK_AVAILABLE) return@Function reads.toList()
      val client = HealthConnectClient.getOrCreate(ctx)
      val granted = runCatching { runBlocking { client.permissionController.getGrantedPermissions() } }
        .getOrElse { emptySet() }
      (reads - granted).toList()
    }

    /** Steps recorded for `day` (yyyy-mm-dd), or -1 when the read failed. */
    Function("stepsOn") { day: String ->
      val ctx = appContext.reactContext ?: return@Function -1L
      stepsOn(ctx, day)
    }

    /** Asleep minutes recorded for `day`, or -1 when the read failed. */
    Function("sleepMinutesOn") { day: String ->
      val ctx = appContext.reactContext ?: return@Function -1L
      sleepMinutesOn(ctx, day)
    }

    /**
     * The day as the engine wants it, built by the Blood bridge: {"steps":N,"sleepMinutes":N,"sleepHours":H}.
     * Returns an empty string when either read failed, so a caller cannot mistake a partial day for a real one.
     */
    Function("readDay") { day: String ->
      val ctx = appContext.reactContext ?: return@Function ""
      val steps = stepsOn(ctx, day)
      val sleep = sleepMinutesOn(ctx, day)
      if (steps < 0 || sleep < 0) "" else HealthBridge.dayJson(steps, sleep)
    }

  }

  private fun stepsOn(context: Context, day: String): Long = runCatching {
    val client = HealthConnectClient.getOrCreate(context)
    val zone = ZoneId.systemDefault()
    val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
    val end = start.plusSeconds(86_400)
    runBlocking {
      client.readRecords(ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end)))
        .records.sumOf { it.count }
    }
  }.getOrElse { -1L }

  private fun sleepMinutesOn(context: Context, day: String): Long = runCatching {
    val client = HealthConnectClient.getOrCreate(context)
    val zone = ZoneId.systemDefault()
    val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
    val end = start.plusSeconds(86_400)
    runBlocking {
      client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(start, end)))
        .records.sumOf { (it.endTime.epochSecond - it.startTime.epochSecond) / 60 }
    }
  }.getOrElse { -1L }

  companion object {
    /** The Health Connect permissions this module needs, for a screen that wants to request them itself. */
    val requiredReads: Set<String> = setOf(
      HealthPermission.getReadPermission(StepsRecord::class),
      HealthPermission.getReadPermission(SleepSessionRecord::class),
    )

    /**
     * The androidx contract an Activity registers with registerForActivityResult and launches to open Health
     * Connect's own permission screen for this app. The module cannot launch it: only an Activity can.
     */
    val permissionContract = PermissionController.createRequestPermissionResultContract()
  }
}
