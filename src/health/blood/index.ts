import type { Store } from "@/data/store";
import type { Profile } from "@/data/types";
import { scoreJson } from "./engine";
import { buildFixture, type EngineFixture } from "./fixture";
import { scoreSeries, type ScoreResult } from "./score";

export { ENGINE_CONSTANT, engineStatus, scoreJson, type EngineStatus } from "./engine";
export { buildFixture, type EngineDay, type EngineFixture, type EngineMeta } from "./fixture";
export { scoreSeries, type ScorePath, type ScoreResult, type ScoredRow } from "./score";

/**
 * The app's one way in: score the days it has stored, through the Blood engine when it is there and through the
 * TypeScript values when it is not.
 *
 * `screen` is what the log line names, so a review of a build can tell which screens the engine actually served.
 */
export async function scoreStoredDays(
  store: Store,
  profile: Profile,
  opts: { from: string; to: string; scoringVersion: number; screen: string },
): Promise<ScoreResult> {
  const fixture = await buildFixture(store, profile, opts);
  return scoreSeries(fixture, { screen: opts.screen, engine: scoreJson });
}

/** The same, for a fixture a caller already built (a re-score of one day, a test, a parity run). */
export async function scoreFixture(fixture: EngineFixture, screen: string): Promise<ScoreResult> {
  return scoreSeries(fixture, { screen, engine: scoreJson });
}
