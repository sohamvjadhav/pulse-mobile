package app.pulse.hc

import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import java.time.LocalDate
import java.time.ZoneId

/**
 * Shows what the Blood bridge can do on this device: the JNI probes, whether Health Connect has granted this app
 * the read permissions, and then one real read. The permission flow is the androidx one, which opens Health
 * Connect's own screen for this app; the app only appears in Health Connect's list because the manifest carries the
 * PermissionsRationaleActivity intent filters.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var output: TextView

    private val permissions = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
    )

    private val requestPermissions =
        registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
            output.text = report(granted)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val layout = LinearLayout(this)
        layout.orientation = LinearLayout.VERTICAL
        layout.setPadding(32, 96, 32, 32)

        output = TextView(this)
        output.textSize = 16f
        layout.addView(output)

        val grant = Button(this)
        grant.text = "Allow Health Connect reads"
        grant.setOnClickListener { requestPermissions.launch(permissions) }
        layout.addView(grant)

        setContentView(layout)
        output.text = report(null)
    }

    private fun report(granted: Set<String>?): String {
        val sb = StringBuilder()
        sb.appendLine("JNI probe: " + runCatching { HealthBridge.probe() }.getOrElse { "error: ${it.message}" })
        sb.appendLine("HC class probe: " + runCatching { HealthBridge.probeHc() }.getOrElse { "error: ${it.message}" })

        val status = runCatching { HealthConnectClient.getSdkStatus(this) }.getOrElse { -1 }
        sb.appendLine("Health Connect sdkStatus: $status")

        if (status != HealthConnectClient.SDK_AVAILABLE) {
            sb.appendLine("permissions: unknown (Health Connect not available)")
            sb.appendLine("steps on -: -1")
            sb.appendLine("crossed into Blood and back: 0")
            return sb.toString()
        }

        val client = HealthConnectClient.getOrCreate(this)
        val current = granted ?: runCatching { runBlocking { client.permissionController.getGrantedPermissions() } }
            .getOrElse { emptySet() }
        val missing = permissions - current
        sb.appendLine("permissions granted: ${permissions.size - missing.size} of ${permissions.size}")
        if (missing.isNotEmpty()) {
            sb.appendLine("still missing: steps=${missing.contains(HealthPermission.getReadPermission(StepsRecord::class))}" +
                " sleep=${missing.contains(HealthPermission.getReadPermission(SleepSessionRecord::class))}")
        }

        val day = LocalDate.now().toString()
        val steps = runCatching {
            val zone = ZoneId.systemDefault()
            val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
            val end = start.plusSeconds(86_400)
            runBlocking {
                client.readRecords(ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end)))
                    .records.sumOf { it.count }
            }
        }.getOrElse { -1L }
        sb.appendLine("steps on $day: $steps")
        sb.appendLine("blood constant: " + runCatching { HealthBridge.constant() }.getOrElse { "error" })
        val sleep = runCatching {
            val zone = ZoneId.systemDefault()
            val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
            val end = start.plusSeconds(86_400)
            runBlocking {
                client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(start, end)))
                    .records.sumOf { (it.endTime.epochSecond - it.startTime.epochSecond) / 60 }
            }
        }.getOrElse { -1L }
        sb.appendLine("sleep minutes on $day: $sleep")
        sb.appendLine("crossed into Blood and back: " + runCatching {
            HealthBridge.ingest(steps.coerceAtLeast(0L), sleep.coerceAtLeast(0L))
        }.getOrElse { "error" })
        sb.appendLine("expected crossing: " + (steps.coerceAtLeast(0L) * 1000 + sleep.coerceAtLeast(0L)))
        sb.appendLine("day JSON from Blood: " + runCatching {
            HealthBridge.dayJson(steps.coerceAtLeast(0L), sleep.coerceAtLeast(0L))
        }.getOrElse { "error: ${it.message}" })
        return sb.toString()
    }
}
