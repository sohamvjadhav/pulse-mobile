import { requireNativeModule } from "expo-modules-core";

/**
 * The Blood engine, running in the app as libhcv.so. Everything here is a boundary: if the library is missing (an
 * x86_64 emulator, a JS-only test run) or a call throws, the caller falls back to the TypeScript pipeline and the
 * reason is logged. Nothing in this file decides a score.
 */
type PulseEngineModule = {
  constant(): number;
  scoreJson(fixture: string): string;
};

let loaded: PulseEngineModule | null | undefined;

function load(): PulseEngineModule | null {
  if (loaded !== undefined) return loaded;
  try {
    loaded = requireNativeModule<PulseEngineModule>("PulseEngine");
  } catch {
    loaded = null;
  }
  return loaded;
}

/** The constant the Blood bridge exports. Its presence is what "the library is loaded" means. */
export const ENGINE_CONSTANT = 424242;

export type EngineStatus = { available: boolean; reason: string };

export function engineStatus(): EngineStatus {
  const mod = load();
  if (!mod) return { available: false, reason: "library_not_loaded" };
  try {
    const value = mod.constant();
    if (value !== ENGINE_CONSTANT) return { available: false, reason: `constant_${value}` };
    return { available: true, reason: "ok" };
  } catch (error) {
    return { available: false, reason: `constant_threw_${(error as Error).message}` };
  }
}

/** A scored series as JSON. Throws when the library is absent or the engine refuses the input; the caller falls back. */
export function scoreJson(fixture: string): string {
  const mod = load();
  if (!mod) throw new Error("library_not_loaded");
  const status = engineStatus();
  if (!status.available) throw new Error(status.reason);
  const out = mod.scoreJson(fixture);
  if (!out) throw new Error("empty_result");
  return out;
}
