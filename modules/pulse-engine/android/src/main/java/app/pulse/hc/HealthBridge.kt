package app.pulse.hc

/**
 * The JNI surface of libhcv.so, the Blood bridge. Names must match the exports in android-bridge/bridge.blood.
 * probe and probeHc report whether the Blood side can reach the JVM and the Health Connect client; constant proves
 * the symbol is bound and the return path works; ingest hands two numbers across and gets them back; dayJson hands
 * a day read across and gets the engine JSON back; scoreJson sends the app fixture through the Blood scorer.
 */
object HealthBridge {
  init {
    System.loadLibrary("hcv")
  }

  external fun probe(): Int
  external fun probeHc(): Int
  external fun constant(): Long
  external fun ingest(steps: Long, sleepMinutes: Long): Long
  external fun dayJson(steps: Long, sleepMinutes: Long): String
  external fun scoreJson(fixture: String): String
}
