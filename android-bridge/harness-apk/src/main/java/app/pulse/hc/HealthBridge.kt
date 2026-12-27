package app.pulse.hc

/**
 * The JNI surface of libhcv.so, the Blood bridge. Names must match the exports in android-bridge/bridge.blood:
 * probe and probeHc report whether the Blood side can reach the JVM and the Health Connect client; constant proves
 * the symbol is bound and a return value comes back; ingest hands a day's read numbers across and gets them back,
 * which is how the app proves the crossing works; dayJson hands a day across and gets the engine JSON back.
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
}
