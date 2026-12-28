import { describe, expect, it } from "vitest";
import type { EngineFixture } from "./fixture";
import { scoreSeries } from "./score";

const fixture = (): EngineFixture => ({
  meta: { max_hr: 183, goal_hours: 7.5, tz_offset_s: 19800, sex_male: true, age: 36, scoring_version: 3 },
  days: [
    {
      day: "2026-09-30",
      epoch_day: 20726,
      day_start: 1759170600,
      day_end: 1759257000,
      has_main: true,
      main_start: 1759190000,
      main_end: 1759220000,
      main_asleep_min: 430,
      main_processed: true,
      main_stages_status: "SUCCEEDED",
      segs: [],
      naps_asleep_min: 0,
      hrv_ms: 44,
      rhr: 55,
      resp_bpm: null,
      temp_delta_c: null,
      sleeping_hr: null,
      inactive_hr: null,
      awake_runs: [],
      awake_steps: 0,
      workouts: [],
      expected: { sleep: 81, need_min: 480, bank_min: null, debt_min: 12, consistency: 92, recovery: 66, strain: 11.2 },
    },
    {
      day: "2026-10-01",
      epoch_day: 20727,
      day_start: 1759257000,
      day_end: 1759343400,
      has_main: true,
      main_start: 1759270000,
      main_end: 1759300000,
      main_asleep_min: 500,
      main_processed: true,
      main_stages_status: "SUCCEEDED",
      segs: [],
      naps_asleep_min: 0,
      hrv_ms: 47,
      rhr: 54,
      resp_bpm: null,
      temp_delta_c: null,
      sleeping_hr: null,
      inactive_hr: null,
      awake_runs: [],
      awake_steps: 0,
      workouts: [],
      expected: { sleep: 88, need_min: 480, bank_min: 20, debt_min: 0, consistency: 94, recovery: 71, strain: 9.5 },
    },
  ],
});

const rowsJson = (over: Partial<Record<string, number | null>>[] = []) =>
  JSON.stringify(
    fixture().days.map((d, i) => ({
      sleep: over[i]?.sleep === undefined ? d.expected.sleep : over[i].sleep,
      need_min: d.expected.need_min,
      bank_min: d.expected.bank_min,
      debt_min: d.expected.debt_min,
      consistency: over[i]?.consistency === undefined ? d.expected.consistency : over[i].consistency,
      recovery: over[i]?.recovery === undefined ? d.expected.recovery : over[i].recovery,
      strain: over[i]?.strain === undefined ? d.expected.strain : over[i].strain,
    })),
  );

const lines: string[] = [];
const sink = (line: string) => lines.push(line);

describe("scoreSeries", () => {
  it("takes the engine's rows and says so", async () => {
    lines.length = 0;
    const out = await scoreSeries(fixture(), { screen: "home", engine: () => rowsJson(), log: sink });
    expect(out.servedBy).toBe("blood");
    expect(out.reason).toBe("ok");
    expect(out.mismatches).toBe(0);
    expect(out.rows.map((r) => r.day)).toEqual(["2026-09-30", "2026-10-01"]);
    expect(out.rows[0].strain).toBe(11.2);
    expect(out.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(lines[0]).toMatch(/elapsedMs=\d+$/);
    expect(lines[0]).toContain("screen=home servedBy=blood");
  });

  it("awaits an asynchronous native engine call", async () => {
    const out = await scoreSeries(fixture(), { screen: "home", engine: async () => rowsJson(), log: sink });
    expect(out.servedBy).toBe("blood");
    expect(out.mismatches).toBe(0);
  });

  it("falls back to the app's own values when the library is absent", async () => {
    lines.length = 0;
    const out = await scoreSeries(fixture(), { screen: "home", engine: null, log: sink });
    expect(out.servedBy).toBe("ts");
    expect(out.reason).toBe("library_not_loaded");
    expect(out.rows[0].recovery).toBe(66);
    expect(lines[0]).toContain("servedBy=ts reason=library_not_loaded");
  });

  it("falls back when the call throws, and names the failure", async () => {
    lines.length = 0;
    const out = await scoreSeries(fixture(), {
      screen: "home",
      engine: () => {
        throw new Error("UnsatisfiedLinkError");
      },
      log: sink,
    });
    expect(out.servedBy).toBe("ts");
    expect(out.reason).toBe("engine_threw_UnsatisfiedLinkError");
    expect(out.rows).toHaveLength(2);
    expect(lines[0]).toContain("engine_threw_UnsatisfiedLinkError");
  });

  it("refuses a result it cannot read, and a row count that does not match", async () => {
    lines.length = 0;
    expect((await scoreSeries(fixture(), { screen: "a", engine: () => "not json", log: sink })).reason).toBe("unreadable_result");
    expect((await scoreSeries(fixture(), { screen: "a", engine: () => "{}", log: sink })).reason).toBe("unreadable_result");
    expect((await scoreSeries(fixture(), { screen: "a", engine: () => "[]", log: sink })).reason).toBe("row_count_0_of_2");
    expect((await scoreSeries(fixture(), { screen: "a", engine: () => rowsJson().slice(0, 40), log: sink })).servedBy).toBe("ts");
  });

  it("serves the engine's rows but counts where they disagree with the app", async () => {
    lines.length = 0;
    const out = await scoreSeries(fixture(), {
      screen: "home",
      engine: () => rowsJson([{ strain: 12.0 }]),
      log: sink,
    });
    expect(out.servedBy).toBe("blood");
    expect(out.mismatches).toBe(1);
    expect(lines[0]).toContain("mismatches=1");
  });

  it("says no_days rather than inventing a series", async () => {
    const empty: EngineFixture = { ...fixture(), days: [] };
    expect((await scoreSeries(empty, { screen: "home", engine: () => "[]", log: sink })).reason).toBe("no_days");
  });
});
