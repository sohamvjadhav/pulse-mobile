import { requireNativeModule } from "expo-modules-core";

/**
 * The Blood engine, running in the app as libhcv.so. Everything here is a boundary: if the library is missing (an
 * x86_64 emulator, a JS-only test run) or a call throws, the caller falls back to the TypeScript pipeline and the
 * reason is logged. Nothing in this file decides a score.
 */
type PulseEngineModule = {
  constant(): number;
  scoreJson(fixture: string): Promise<string>;
};

let loaded: PulseEngineModule | null | undefined;

/** The native module once, or null when this build does not carry it. */
function module(): PulseEngineModule | null {
  if (loaded === undefined) load();
  return loaded ?? null;
}

function load(): void {
  if (loaded !== undefined) return;
  try {
    loaded = requireNativeModule<PulseEngineModule>("PulseEngine");
  } catch {
    loaded = null;
  }
}

/** The constant the Blood bridge exports. Its presence is what "the library is loaded" means. */
export const ENGINE_CONSTANT = 424242;

export type EngineStatus = { available: boolean; reason: string };

export function engineStatus(): EngineStatus {
  const mod = module();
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
export async function scoreJson(fixture: string): Promise<string> {
  const mod = module();
  if (!mod) throw new Error("library_not_loaded");
  const status = engineStatus();
  if (!status.available) throw new Error(status.reason);
  const out = await mod.scoreJson(fixture);
  if (!out) throw new Error("empty_result");
  return out;
}
