package app.pulse.hc

/**
 * The JNI surface of libhcv.so, the Blood bridge. Names must match the exports in android-bridge/bridge.blood.
 * probe and probeHc report whether the Blood side can reach the JVM and the Health Connect client; constant proves
 * the symbol is bound and the return path works; ingest hands a day read numbers across and gets them back.
 */
object HealthBridge {
  init {
    System.loadLibrary("hcv")
  }

  external fun probe(): Int
  external fun probeHc(): Int
  external fun constant(): Long
  external fun ingest(steps: Long, sleepMinutes: Long): Long
}
