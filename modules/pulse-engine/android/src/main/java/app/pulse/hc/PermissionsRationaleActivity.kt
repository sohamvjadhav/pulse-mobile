package app.pulse.hc

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView

/**
 * The page Health Connect opens when someone taps "why does this app want my data".
 *
 * Health Connect looks for an activity that answers androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE. Without one the
 * permission screen has nothing to show, so the app is expected to explain itself here in plain words.
 */
class PermissionsRationaleActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val body = "Pulse reads sleep, resting heart rate, heart rate variability, breathing rate and steps from " +
      "Health Connect. All of it stays on this phone: the scoring runs in the app and nothing is uploaded. " +
      "Without these reads the app has nothing to score and says so instead of showing numbers it did not measure."
    val text = TextView(this).apply {
      this.text = body
      setTextColor(Color.WHITE)
      textSize = 16f
      setPadding(56, 140, 56, 56)
    }
    setContentView(ScrollView(this).apply {
      addView(text)
      setBackgroundColor(Color.rgb(19, 25, 29))
    })
  }
}
