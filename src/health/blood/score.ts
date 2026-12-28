import type { EngineFixture } from "./fixture";

/**
 * Which path scored a screen: the Blood engine, or the TypeScript pipeline it replaces. A mixed build is real - the
 * library is arm64 only, and a call can fail on bad input - so every call says which path served it, in the log and
 * in the result. The person never sees this; the log is how we tell a fully ported build from a half-ported one.
 */
export type ScorePath = "blood" | "ts";

export type ScoredRow = {
  day: string;
  sleep: number | null;
  need_min: number | null;
  bank_min: number | null;
  debt_min: number | null;
  consistency: number | null;
  recovery: number | null;
  strain: number | null;
};

export type ScoreResult = {
  rows: ScoredRow[];
  servedBy: ScorePath;
  /** Why the engine did not serve, when it did not. "ok" when it did. */
  reason: string;
  /** How many of the app's own stored values the engine disagreed with, when both sides were available. */
  mismatches: number;
  /** End-to-end fixture serialization, native scoring, result parsing and comparison time in milliseconds. */
  elapsedMs: number;
};

export type EngineCall = (fixtureJson: string) => string | Promise<string>;

const FIELDS = ["sleep", "need_min", "bank_min", "debt_min", "consistency", "recovery", "strain"] as const;

/** The TypeScript pipeline's own numbers, laid out the way the engine lays out its rows. */
function fromExpected(fixture: EngineFixture): ScoredRow[] {
  return fixture.days.map((d) => ({ day: d.day, ...d.expected }));
}

function parseRows(json: string): ScoredRow[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const rows: ScoredRow[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    const row: ScoredRow = {
      day: "",
      sleep: null,
      need_min: null,
      bank_min: null,
      debt_min: null,
      consistency: null,
      recovery: null,
      strain: null,
    };
    for (const f of FIELDS) {
      const v = o[f];
      if (v === null || v === undefined) continue;
      if (typeof v !== "number" || Number.isNaN(v)) return null;
      row[f] = v;
    }
    rows.push(row);
  }
  return rows;
}

/** Compares the engine's rows with the app's stored values, field by field. Missing on both sides counts as equal. */
function countMismatches(fixture: EngineFixture, rows: ScoredRow[]): number {
  let bad = 0;
  for (let i = 0; i < fixture.days.length; i++) {
    const want = fixture.days[i].expected;
    const got = rows[i];
    if (!got) {
      bad += FIELDS.length;
      continue;
    }
    for (const f of FIELDS) {
      const a = want[f];
      const b = got[f];
      if (a === null && b === null) continue;
      if (a === null || b === null || a !== b) bad += 1;
    }
  }
  return bad;
}

type LogEntry = { screen: string; servedBy: ScorePath; reason: string; days: number; mismatches: number; elapsedMs: number };

function emit(entry: LogEntry, sink?: (line: string) => void) {
  // One line per call, so a screen served by the fallback cannot pass for a ported one in a log review.
  const line = `[engine] screen=${entry.screen} servedBy=${entry.servedBy} reason=${entry.reason} days=${entry.days} mismatches=${entry.mismatches} elapsedMs=${entry.elapsedMs}`;
  if (sink) sink(line);
  else console.info(line);
}

/**
 * Scores a series, through the engine when it is there, through the TypeScript values when it is not.
 *
 * `engine` is injectable so this can be tested without a device: the native call is the default, and every way it can
 * fail - absent, throwing, not JSON, wrong number of rows - ends on the same logged fallback.
 */
export async function scoreSeries(
  fixture: EngineFixture,
  opts: { screen: string; engine?: EngineCall | null; log?: (line: string) => void },
): Promise<ScoreResult> {
  const startedAt = Date.now();
  const elapsedMs = () => Math.max(0, Date.now() - startedAt);
  const days = fixture.days.length;
  const fallback = (reason: string): ScoreResult => {
    const rows = fromExpected(fixture);
    const elapsed = elapsedMs();
    emit({ screen: opts.screen, servedBy: "ts", reason, days, mismatches: 0, elapsedMs: elapsed }, opts.log);
    return { rows, servedBy: "ts", reason, mismatches: 0, elapsedMs: elapsed };
  };

  if (days === 0) return fallback("no_days");
  if (!opts.engine) return fallback("library_not_loaded");

  let json: string;
  try {
    json = await opts.engine(JSON.stringify(fixture));
  } catch (error) {
    return fallback(`engine_threw_${(error as Error).message}`);
  }
  if (!json) return fallback("empty_result");
  const rows = parseRows(json);
  if (!rows) return fallback("unreadable_result");
  if (rows.length !== days) return fallback(`row_count_${rows.length}_of_${days}`);
  for (let i = 0; i < days; i++) rows[i].day = fixture.days[i].day;

  const mismatches = countMismatches(fixture, rows);
  const elapsed = elapsedMs();
  emit({ screen: opts.screen, servedBy: "blood", reason: "ok", days, mismatches, elapsedMs: elapsed }, opts.log);
  return { rows, servedBy: "blood", reason: "ok", mismatches, elapsedMs: elapsed };
}
