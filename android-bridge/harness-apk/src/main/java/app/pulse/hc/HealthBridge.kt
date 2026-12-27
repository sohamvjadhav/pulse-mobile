package app.pulse.hc

/**
 * The JNI surface of libhcv.so, the Blood bridge. Names must match the exports in android-bridge/bridge.blood:
 * probe and probeHc report whether the Blood side can reach the JVM and the Health Connect client; ingest hands a
 * day's read numbers across and gets them back, which is how the app proves the crossing works.
 */
object HealthBridge {
  init {
    System.loadLibrary("hcv")
  }

  external fun probe(): Int
  external fun probeHc(): Int
  external fun ingest(steps: Long, sleepMinutes: Long): Long
}
