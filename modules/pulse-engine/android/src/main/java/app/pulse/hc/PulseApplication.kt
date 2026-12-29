package app.pulse.hc

import android.app.Application
import java.io.File

/**
 * The app's process entry point, and deliberately almost empty.
 *
 * The generated app normally starts the React Native application class, which loads Hermes, SoLoader and the JS host
 * before any activity exists. The Blood build does not use any of that, and if that startup throws, the app closes on
 * the icon with nothing on screen to say why. This class replaces it: one line to prove the process started, and no
 * native or JS work at all. Everything the Blood UI needs is loaded by PulseActivity, where a failure can be shown.
 */
class PulseApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    // A trace of how far startup got. If the app closes again, the last line in this file is the last step that ran.
    trace("application")
  }

  companion object {
    const val TRACE_FILE = "pulse_startup.log"

    /** Appends one line to the startup trace. Never throws: a missing trace must not be the reason the app dies. */
    fun trace(step: String) {
      try {
        val dir = File("/data/data/in.portlabs.pulse/files")
        if (!dir.isDirectory) dir.mkdirs()
        File(dir, TRACE_FILE).appendText("$step\n")
      } catch (t: Throwable) {
        // Tracing is a diagnostic, not a feature.
      }
    }
  }
}
