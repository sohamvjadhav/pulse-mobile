import { describe, expect, it } from "vitest";
import type { Store } from "@/data/store";
import type { Profile } from "@/data/types";
import { buildFixture } from "./fixture";
import { scoreSeries } from "./score";

/**
 * The path a mixed build takes, end to end: build the engine's input from a store, then score it with the library
 * absent and with a library that agrees. The store is a stub, so this runs without a device and without SQLite.
 */
const DAY = 86_400;
const T0 = Date.parse("2026-09-30T00:00:00+05:30") / 1000;

const profile: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: "Asia/Kolkata" };

const sessions = [
  { id: "s1", day: "2026-09-30", startTs: T0 - 7200, endTs: T0 + 25200, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 430, awakeMin: 20, deepMin: 90, lightMin: 260, remMin: 80 },
  { id: "s2", day: "2026-10-01", startTs: T0 + DAY - 7200, endTs: T0 + DAY + 25200, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 500, awakeMin: 10, deepMin: 100, lightMin: 280, remMin: 110 },
];

const segments = [
  { sessionId: "s1", startTs: T0 - 7200, endTs: T0, stage: "light" as const },
  { sessionId: "s1", startTs: T0, endTs: T0 + 25200, stage: "deep" as const },
  { sessionId: "s2", startTs: T0 + DAY - 7200, endTs: T0 + DAY, stage: "light" as const },
  { sessionId: "s2", startTs: T0 + DAY, endTs: T0 + DAY + 25200, stage: "rem" as const },
];

const scoreRow = (i: number) => ({
  day: i === 0 ? "2026-09-30" : "2026-10-01",
  scoringVersion: 40,
  sessionRhrBpm: 55,
  strain: { engine: { restingHR: { avg: 54, sd: 1, count: 10 }, strain: { value: i === 0 ? 11.2 : 9.5 } } },
  recovery: { value: i === 0 ? 66 : 71, reason: null, provisional: false, stale: [], terms: [] },
  sleep: { performance: i === 0 ? 81 : 88, needMin: 480, bankMin: i === 0 ? null : 20, debtMin: i === 0 ? 12 : 0, consistency: i === 0 ? 92 : 94 },
});

const store = {
  scoresIn: async () => [scoreRow(0), scoreRow(1)],
  allSessions: async () => sessions,
  segmentsFor: async () => segments,
  allExercises: async () => [],
  allMetrics: async () => [
    { day: "2026-09-30", hrvMs: 44, rhrBpm: 55, respBpm: null, nightlyTempC: null, tempBaselineC: null },
    { day: "2026-10-01", hrvMs: 47, rhrBpm: 54, respBpm: null, nightlyTempC: null, tempBaselineC: null },
  ],
  readHr: async (lo: number) => Array.from({ length: 600 }, (_, i) => ({ ts: lo + i * 60, bpm: 56 + (i % 7) })),
  readHrv: async () => [],
  readSteps: async () => [],
} as unknown as Store;

describe("the engine's input and the fallback", () => {
  it("builds the fixture from what the store holds", async () => {
    const fixture = await buildFixture(store, profile, { from: "2026-09-30", to: "2026-10-01", scoringVersion: 40 });
    expect(fixture.days).toHaveLength(2);
    expect(fixture.meta.max_hr).toBe(183);
    // The engine wants the local offset as UTC plus the zone, positive east of Greenwich.
    expect(fixture.meta.tz_offset_s).toBe(19800);
    expect(fixture.meta.goal_hours).toBe(7.5);
    expect(fixture.days[0].has_main).toBe(true);
    expect(fixture.days[0].segs).toHaveLength(2);
    expect(fixture.days[0].expected.recovery).toBe(66);
    // Epoch days are whole days since 1970-01-01, so the millisecond difference divides by a day in milliseconds.
    expect(fixture.days[0].epoch_day).toBe(Math.round((Date.parse("2026-09-30T00:00:00Z") - Date.parse("1970-01-01T00:00:00Z")) / 86_400_000));
  });

  it("serves the app's own values when the library is absent", async () => {
    const fixture = await buildFixture(store, profile, { from: "2026-09-30", to: "2026-10-01", scoringVersion: 40 });
    const lines: string[] = [];
    const out = await scoreSeries(fixture, { screen: "home", engine: null, log: (l) => lines.push(l) });
    expect(out.servedBy).toBe("ts");
    expect(out.reason).toBe("library_not_loaded");
    expect(out.rows[0].recovery).toBe(66);
    expect(out.rows[0].bank_min).toBeNull();
    expect(lines[0]).toContain("screen=home servedBy=ts reason=library_not_loaded days=2");
  });

  it("serves the engine's rows when it agrees, and counts it", async () => {
    const fixture = await buildFixture(store, profile, { from: "2026-09-30", to: "2026-10-01", scoringVersion: 40 });
    const out = await scoreSeries(fixture, {
      screen: "home",
      engine: () => JSON.stringify(fixture.days.map((d) => d.expected)),
      log: () => {},
    });
    expect(out.servedBy).toBe("blood");
    expect(out.mismatches).toBe(0);
    expect(out.rows[1].strain).toBe(9.5);
  });
});
