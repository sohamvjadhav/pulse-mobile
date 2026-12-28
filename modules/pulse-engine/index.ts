import { requireNativeModule } from "expo-modules-core";

/**
 * The Blood engine, running in the app as libhcv.so. Health Connect is read by react-native-health-connect in
 * src/health/connect.ts; this module only carries numbers into the engine and results back out.
 *
 * The library is arm64 only, so this is absent on an x86_64 emulator. Callers should check {@link available}.
 */
type PulseEngineModule = {
  /** 2 when the Blood side found the Health Connect client class and its getOrCreate method through JNI. */
  probe(): number;
  /** 424242 when the library is bound and returning values. Anything else means the library is the problem. */
  constant(): number;
  /** The crossing check: steps * 1000 + sleepMinutes. */
  ingest(steps: number, sleepMinutes: number): number;
  /** The day as the engine wants it: {"steps":N,"sleepMinutes":N,"sleepHours":H}. */
  dayJson(steps: number, sleepMinutes: number): string;
  /** Scores the app's fixture JSON and returns the Blood engine's per-day rows as JSON. */
  scoreJson(fixture: string): Promise<string>;
};

let cached: PulseEngineModule | null = null;

/** The native module, or null when it is not in this build (x86_64, or a JS-only run). */
export function engine(): PulseEngineModule | null {
  if (cached) return cached;
  try {
    cached = requireNativeModule<PulseEngineModule>("PulseEngine");
    return cached;
  } catch {
    return null;
  }
}

/** Whether the Blood library is loaded and returning values. 424242 is the constant the bridge exports. */
export function available(): boolean {
  try {
    return engine()?.constant() === 424242;
  } catch {
    return false;
  }
}

export type HealthConnectDay = {
  steps: number;
  sleepMinutes: number;
  sleepHours: number;
};

/**
 * Shapes a day through the engine. Returns null when the library is absent or the day cannot be read, so a caller
 * never mistakes a missing engine for a zero day.
 */
export function dayJson(steps: number, sleepMinutes: number): HealthConnectDay | null {
  const raw = engine()?.dayJson(steps, sleepMinutes);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as HealthConnectDay;
    if (typeof parsed.steps !== "number" || typeof parsed.sleepMinutes !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Scores a Blood engine fixture off the JS thread. Returns null when the native module is absent. */
export async function scoreJson(fixture: string): Promise<string | null> {
  const mod = engine();
  return mod ? await mod.scoreJson(fixture) : null;
}
