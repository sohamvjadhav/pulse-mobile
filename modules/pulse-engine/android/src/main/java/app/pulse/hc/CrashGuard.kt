package app.pulse.hc

import android.content.Context
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

/**
 * Writes an uncaught exception to a file the next launch can show.
 *
 * A crash in Application.onCreate happens before any screen exists, so from the outside it is just "it opens and
 * closes". This handler turns that into text: the exception, its message and the stack, in files/crash.log, which
 * PulseActivity reads at startup and puts on screen. Nothing here can itself throw into the crash path.
 */
object CrashGuard {
  const val CRASH_FILE = "crash.log"

  /** The last crash's text, or null when the last run ended cleanly. */
  fun lastCrash(context: Context): String? = try {
    val file = File(context.filesDir, CRASH_FILE)
    if (file.isFile) file.readText().takeIf { it.isNotBlank() } else null
  } catch (t: Throwable) {
    null
  }

  /** Installs the handler. Safe to call more than once; the last install wins and the old one is not chained. */
  fun install(context: Context) {
    try {
      val dir = context.filesDir
      val previous = Thread.getDefaultUncaughtExceptionHandler()
      Thread.setDefaultUncaughtExceptionHandler { thread, error ->
        try {
          val trace = StringWriter()
          error.printStackTrace(PrintWriter(trace))
          File(dir, CRASH_FILE).writeText(
            "Thread: ${thread.name}\n${error.javaClass.name}: ${error.message}\n\n$trace",
          )
        } catch (t: Throwable) {
          // Recording the crash must never be the thing that breaks the crash path.
        }
        previous?.uncaughtException(thread, error)
      }
    } catch (t: Throwable) {
      // Without the guard the app still runs; it just crashes silently again.
    }
  }
}
