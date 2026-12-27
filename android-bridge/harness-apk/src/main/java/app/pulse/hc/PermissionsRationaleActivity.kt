package app.pulse.hc

import android.os.Bundle
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * What Health Connect shows when it explains this app's permissions, and what its app list opens. Its existence,
 * with the intent filters in the manifest, is also why the app appears in that list at all.
 */
class PermissionsRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = TextView(this)
        view.textSize = 18f
        view.setPadding(32, 96, 32, 32)
        view.text = "HC Bridge reads your step count and sleep sessions from Health Connect " +
            "and passes the numbers to the Pulse engine. It reads nothing else, and nothing leaves the phone."
        setContentView(view)
    }
}
