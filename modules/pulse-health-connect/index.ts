import { requireNativeModule } from "expo-modules-core";

/**
 * The Blood engine's view of Health Connect. Kotlin reads; libhcv.so shapes the day. Nothing here scores anything.
 *
 * Install-time requirement: the app's manifest must carry the two Health Connect read permissions and the
 * PermissionsRationaleActivity intent filters (see android-bridge/README.md), or the app never appears in Health
 * Connect's permission list and every read throws.
 */
type HealthConnectBridgeModule = {
  /** 2 when the Blood side found the Health Connect client class and its getOrCreate method through JNI. */
  probe(): number;
  /** 424242 when the Blood library is bound and returning values. Anything else means the library is the problem. */
  constant(): number;
  /** 3 available, 2 update required, 1 not supported. */
  sdkStatus(): number;
  /** Health Connect read permissions this app holds. */
  grantedPermissions(): string[];
  /** Health Connect read permissions still missing; empty means reads will work. */
  missingPermissions(): string[];
  /** Steps recorded for `day` (yyyy-mm-dd), or -1 when the read failed. */
  stepsOn(day: string): number;
  /** Asleep minutes recorded for `day`, or -1 when the read failed. */
  sleepMinutesOn(day: string): number;
  /** The day as the engine wants it, built by the Blood bridge; empty string when either read failed. */
  readDay(day: string): string;
  /** Opens Health Connect's permission screen; resolves with the permissions still missing. */
  requestReads(): Promise<string[]>;
};

export default requireNativeModule<HealthConnectBridgeModule>("HealthConnectBridge");

/** The shape `readDay` returns, once parsed. */
export type HealthConnectDay = {
  steps: number;
  sleepMinutes: number;
  sleepHours: number;
};

/**
 * Reads a day and parses it, so callers do not have to handle the JSON or the empty-string failure.
 * Returns null when the reads failed or the day is not valid JSON.
 */
export function readDay(day: string): HealthConnectDay | null {
  const raw = requireNativeModule<HealthConnectBridgeModule>("HealthConnectBridge").readDay(day);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as HealthConnectDay;
    if (typeof parsed.steps !== "number" || typeof parsed.sleepMinutes !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}
