package app.pulse.hc

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app's host for the Blood engine. Health Connect itself is read by react-native-health-connect in
 * src/health/connect.ts, which already holds the app's permissions; nothing here talks to Health Connect. What this
 * module owns is the library: it loads libhcv.so and hands the engine the numbers the app already has.
 *
 * Every call crosses into Blood and back, so a wrong return shows up immediately: constant() must be 424242,
 * ingest() must give back steps * 1000 + sleepMinutes, and scoreJson() returns the Blood engine's scored rows.
 */
class PulseEngineModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PulseEngine")

    /** 2 when the Blood side found the Health Connect client class and its getOrCreate method through JNI. */
    Function("probe") { HealthBridge.probe() }

    /** 424242 when the library is bound and returning values; anything else means the library is the problem. */
    Function("constant") { HealthBridge.constant() }

    /** Proves the crossing: returns steps * 1000 + sleepMinutes. */
    Function("ingest") { steps: Long, sleepMinutes: Long -> HealthBridge.ingest(steps, sleepMinutes) }

    /** The day as the engine wants it: {"steps":N,"sleepMinutes":N,"sleepHours":H}. */
    Function("dayJson") { steps: Long, sleepMinutes: Long -> HealthBridge.dayJson(steps, sleepMinutes) }

    /** Runs the history-sized Blood scoring call off the JS thread and returns its per-day rows as JSON. */
    AsyncFunction("scoreJson") { fixture: String -> HealthBridge.scoreJson(fixture) }
  }
}
