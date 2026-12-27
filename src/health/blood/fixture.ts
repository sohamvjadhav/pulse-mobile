import { contextAt, minuteHr, primaryOf, timeline, within } from "@/core/engine/context";
import { dayAggregates } from "@/core/engine/days";
import type { Store } from "@/data/store";
import type { Profile, Session } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { round, touching } from "@/pipeline/data";
import { dayRestingHr } from "@/pipeline/restingHr";

/**
 * The engine's input, built from what the app has stored. This is the same shape the parity runs used, so a day the
 * app scores is a day the tests covered. Nothing here scores anything; it reads the store and lays the numbers out.
 */
export type EngineSeg = { s: number; e: number; stage: number };
export type EngineHrPoint = { ts: number; bpm: number };
export type EngineAgg = { avg: number; sd: number; count: number };

export type EngineDay = {
  day: string;
  epoch_day: number;
  day_start: number;
  day_end: number;
  has_main: boolean;
  main_start: number | null;
  main_end: number | null;
  main_asleep_min: number | null;
  main_processed: boolean;
  main_stages_status: string | null;
  segs: EngineSeg[];
  naps_asleep_min: number;
  hrv_ms: number | null;
  rhr: number | null;
  resp_bpm: number | null;
  temp_delta_c: number | null;
  sleeping_hr: number | null;
  inactive_hr: EngineAgg | null;
  awake_runs: { m0: number; bpms: string }[];
  awake_steps: number;
  workouts: { segs: EngineHrPoint[] }[];
  /** The TypeScript pipeline's own numbers, kept so the caller can compare. Null when the app has not scored the day. */
  expected: {
    sleep: number | null;
    need_min: number | null;
    bank_min: number | null;
    debt_min: number | null;
    consistency: number | null;
    recovery: number | null;
    strain: number | null;
  };
};

export type EngineMeta = {
  max_hr: number;
  goal_hours: number;
  tz_offset_s: number;
  sex_male: boolean;
  age: number;
  scoring_version: number;
};

export type EngineFixture = { meta: EngineMeta; days: EngineDay[] };

const STAGE_IDX: Record<string, number> = { awake: 0, light: 1, deep: 2, rem: 3 };

const epochDay = (day: string) =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse("1970-01-01T00:00:00Z")) / 86_400_000);

/** Tanaka's max HR, which is what the app uses when the profile has none. */
const tanaka = (age: number) => Math.round(208 - 0.7 * age);

const ageOn = (birthDate: string, day: string) => {
  const b = new Date(`${birthDate}T00:00:00Z`);
  const d = new Date(`${day}T00:00:00Z`);
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  const before = d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate());
  if (before) age -= 1;
  return age;
};

const r4 = (a: { avg: number; sd: number; count: number } | null): EngineAgg | null =>
  a ? { avg: round(a.avg, 4), sd: round(a.sd, 4), count: a.count } : null;

/**
 * Builds the fixture for every scored day the store holds. `scoringVersion` comes from the caller, so the engine
 * sees the same version the stored rows were scored under.
 */
export async function buildFixture(
  store: Store,
  profile: Profile,
  opts: { from: string; to: string; scoringVersion: number },
): Promise<EngineFixture> {
  const tz = profile.timeZone;
  const rows = await store.scoresIn({ from: opts.from, to: opts.to });
  const sessions = (await store.allSessions()) as Session[];
  type StoredSeg = Awaited<ReturnType<Store["segmentsFor"]>>[number];
  const segsBySession = new Map<string, StoredSeg[]>();
  for (const g of await store.segmentsFor(sessions.map((s) => s.id))) {
    const list = segsBySession.get(g.sessionId) ?? [];
    list.push(g);
    segsBySession.set(g.sessionId, list);
  }
  const exercises = await store.allExercises();
  const metrics = await store.allMetrics();
  const mByDay = new Map(metrics.map((m) => [m.day, m]));

  const days: EngineDay[] = [];
  for (const row of rows) {
    const day = row.day;
    const start = localMidnight(day, tz);
    const end = localMidnight(addDays(day, 1), tz);
    const daySessions = touching(sessions, start, end) as Session[];
    const daySegs = daySessions.flatMap((s) => segsBySession.get(s.id) ?? []);
    const dayEx = touching(exercises, start, end);
    const tl = timeline({ sessions: daySessions, segments: daySegs, workouts: dayEx });
    const hr = await store.readHr(start, end);
    const hrv = await store.readHrv(start, end);
    const steps = await store.readSteps(start, end);
    const minutes = minuteHr(hr);
    const mains = sessions.filter((s) => s.day === day && s.isMain);
    const main = mains.length ? primaryOf(mains) : null;
    const primary = main ? { startTs: main.startTs, endTs: main.endTs } : null;
    const agg = dayAggregates({ dayStart: start, dayEnd: end, primary, tl, hr: minutes, hrv, respBpm: null, tempDeltaC: null });
    const awake = within(minutes, start, end).filter((m) => contextAt(tl, m.ts) === "awake");
    const awakeSteps = steps.reduce((n, s) => n + (contextAt(tl, s.ts, false) === "awake" ? s.v : 0), 0);
    const mainSegs = main ? (segsBySession.get(main.id) ?? []) : [];
    const dm = mByDay.get(day);
    const tempDelta = dm?.nightlyTempC == null ? null : dm.nightlyTempC - (dm.tempBaselineC ?? 0);

    days.push({
      day,
      epoch_day: epochDay(day),
      day_start: start,
      day_end: end,
      has_main: !!main,
      main_start: main ? main.startTs : null,
      main_end: main ? main.endTs : null,
      main_asleep_min: main?.asleepMin ?? null,
      main_processed: main?.processed ?? false,
      main_stages_status: main?.stagesStatus ?? null,
      segs: mainSegs
        .slice()
        .sort((a, b) => a.startTs - b.startTs || a.endTs - b.endTs)
        .map((g) => ({ s: g.startTs, e: g.endTs, stage: STAGE_IDX[g.stage] ?? 0 })),
      naps_asleep_min: sessions
        .filter((s) => s.day === day && s !== main && !s.isMain)
        .reduce((a, s) => a + (s.asleepMin ?? 0), 0),
      hrv_ms: dm?.hrvMs ?? null,
      rhr: dayRestingHr(dm?.rhrBpm ?? null, row.sessionRhrBpm ?? null),
      resp_bpm: dm?.respBpm ?? null,
      temp_delta_c: tempDelta,
      sleeping_hr: row.strain?.engine?.restingHR?.avg ?? null,
      inactive_hr: r4(agg.inactiveHR),
      awake_runs: (() => {
        const runs: { m0: number; bpms: string }[] = [];
        let cur: number[] = [];
        let curStart = 0;
        let prevOff = -2;
        for (const m of awake) {
          const off = Math.round((m.ts - start) / 60);
          if (off !== prevOff + 1) {
            if (cur.length) runs.push({ m0: curStart, bpms: cur.map((v) => v.toFixed(2)).join(",") });
            cur = [];
            curStart = off;
          }
          cur.push(m.bpm);
          prevOff = off;
        }
        if (cur.length) runs.push({ m0: curStart, bpms: cur.map((v) => v.toFixed(2)).join(",") });
        return runs;
      })(),
      awake_steps: awakeSteps,
      workouts: dayEx.map((e) => ({
        segs: hr.filter((s) => s.ts >= e.startTs && s.ts < e.endTs).map((s) => ({ ts: s.ts, bpm: s.bpm })),
      })),
      expected: {
        sleep: row.sleep?.performance ?? null,
        need_min: row.sleep?.needMin ?? null,
        bank_min: row.sleep?.bankMin ?? null,
        debt_min: row.sleep?.debtMin ?? null,
        consistency: row.sleep?.consistency ?? null,
        recovery: row.recovery?.value ?? null,
        strain: row.strain?.engine?.strain?.value ?? null,
      },
    });
  }

  const last = days.length ? days[days.length - 1].day : opts.to;
  const age = ageOn(profile.birthDate, last);
  // The engine wants the local offset as UTC plus the zone (19800 for Asia/Kolkata), so it is midnight UTC minus
  // local midnight, not the other way round.
  const offset = days.length ? Date.parse(`${last}T00:00:00Z`) / 1000 - localMidnight(last, tz) : 0;
  const meta: EngineMeta = {
    max_hr: profile.maxHr ?? tanaka(age),
    goal_hours: profile.sleepGoal?.hours ?? 7.5,
    tz_offset_s: offset,
    sex_male: profile.sex === "male",
    age,
    scoring_version: opts.scoringVersion,
  };
  return { meta, days };
}
