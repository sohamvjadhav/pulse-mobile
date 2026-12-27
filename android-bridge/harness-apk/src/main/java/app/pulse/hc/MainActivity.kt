package app.pulse.hc

import android.os.Bundle
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import java.time.LocalDate
import java.time.ZoneId

/** Shows what the Blood bridge can do on this device: the JNI probes, then one real Health Connect read. */
class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = TextView(this)
        view.textSize = 18f
        view.setPadding(32, 96, 32, 32)
        setContentView(view)
        view.text = report()
    }

    private fun report(): String {
        val sb = StringBuilder()
        sb.appendLine("JNI probe: " + runCatching { HealthBridge.probe() }.getOrElse { "error: ${it.message}" })
        sb.appendLine("HC class probe: " + runCatching { HealthBridge.probeHc() }.getOrElse { "error: ${it.message}" })
        val status = runCatching { HealthConnectClient.getSdkStatus(this) }.getOrElse { -1 }
        sb.appendLine("Health Connect sdkStatus: $status")
        val day = LocalDate.now().toString()
        val steps = runCatching {
            val zone = ZoneId.systemDefault()
            val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
            val end = start.plusSeconds(86_400)
            val client = HealthConnectClient.getOrCreate(this)
            runBlocking {
                client.readRecords(ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end)))
                    .records.sumOf { it.count }
            }
        }.getOrElse { -1L }
        sb.appendLine("steps on $day: $steps")
        sb.appendLine("crossed into Blood and back: " + runCatching { HealthBridge.ingest(steps.coerceAtLeast(0L), 42L) }.getOrElse { "error" })
        return sb.toString()
    }
}
