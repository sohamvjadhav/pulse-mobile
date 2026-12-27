# Pulse scoring engine in Blood

A port of the Sleep, Recovery and Strain kernels of [pulse-mobile](https://github.com/adityaongit/pulse-mobile)
from TypeScript to [Blood](https://blood-lang.org), with parity proven against the app's own fixture.

## What is ported

Straight from the app's source, same constants, same order of operations:

| Blood (`score.blood`) | TypeScript |
|---|---|
| `stage_sums`, `trim_awake_edges`, `has_stages`, `continuity_factor`, `sleep_targets`, `sleep_score`, `hr_dip` | `src/core/engine/sleep.ts` |
| `sleep_bank`, `strain_need_s`, `debt_need_s`, `sleep_needed`, `sleep_consistency` | `src/core/engine/sleep.ts` |
| `comp_up`, `comp_down`, `rr_adjust`, `temp_adjust`, `recovery` | `src/core/engine/recovery.ts` |
| `zones_of`, `zone_of`, `weight`, `segments_of`, `units`, `day_strain` | `src/core/engine/strain.ts` |
| `pop_stats`, `daily_pool`, `chan_merge`, `baseline`, `calibrated` | `src/core/engine/baselines.ts`, `math.ts` |
| `score_day`, the fold (baselines, sleep bank, strain history, night spans) | `src/pipeline/engine.ts` (`scoreEngineSleep`, `scoreEngineRecovery`, `foldEngineDay`) |

## What is fed in, not ported

The sample-to-aggregate layer stays in TypeScript: minute heart rate, the timeline that labels each minute
awake / sleep / workout, and workout detection. Each day's fixture record carries what that layer produced
(the awake minute heart-rate runs, awake steps, workout heart rate, the stage segments, nightly HRV, resting
HR, respiratory rate, skin-temperature delta, the inactive-HR aggregate). Everything else in the pipeline
(stress, energy bank, Pulse Age, training load and status, health monitor, reports) and every screen is
untouched.

## The sample layer (block 2)

`sample.blood` ports `src/core/engine/context.ts` and `days.ts`: per-minute mean heart rate, the
timeline of sleep sessions, stage segments and workouts, the awake / other-sleep / rem-and-deep / workout
context of any instant, and the day's aggregates (resting HRV, average HRV, resting HR, inactive HR with
its histogram-free mean, SD and count).

`sample_tests.blood` reads `fixtures/raw.json` - 30 days of the same seed (2026-07-15 to 2026-08-13) with
every raw heart-rate and HRV sample (345,600 heart-rate samples), the sessions with their stage segments and
the workouts - and compares the aggregates Blood computes from those samples against the ones the app's
stage 1 stored: 30 days x 4 aggregates x (mean, SD, count), 0 mismatches.

## Fixture

`fixtures/days.json` is the 180-day demo seed `src/pipeline/pipeline.test.ts` pins (Asia/Kolkata, max HR 183,
2026-04-06 to 2026-10-02), run through the real TypeScript pipeline. Each day carries the inputs above plus
`expected`: the values the app stored for that day. Scoring version at the time of the port: 40.

`fixtures_data.blood` embeds the same JSON so the parity test runs on the VM lane, which has no filesystem.

## Run it

```sh
# parity: 180 days, 1,260 values, no compiler needed
blood test --engine vm score_tests.blood

# a native binary. Blood needs Clang 16+; without one, Zig's bundled clang works:
pip install ziglang
chmod +x tools-clang.sh          # translates the flags zig's driver rejects; point BLOOD_CC at it
BLOOD_CC=$PWD/tools-clang.sh blood build --release -o pulse-score
./pulse-score fixtures/days.json
# -> days=180 values=1260 mismatches=0 load=... score=...
```

## Results

Parity: all 180 days match the app exactly (tolerance 1e-9) on sleep score, sleep need, bank, debt, sleep
consistency, recovery and strain.

Speed and memory, same 1.99 MB fixture, same machine, 10 runs each, whole process:

| | compiled Blood (release) | TypeScript on Node v22.24.0 |
|---|---|---|
| scoring pass | 8.08 ms median (8.06–15.72) | 41.47 ms median (37.12–67.71) |
| read + JSON decode | 5.64 ms median | 24.66 ms median |
| whole process | 14.94 ms median | 142.39 ms median |
| peak RSS | 10.7 MB | 76.3 MB |

`drive.py` is the driver used for those numbers (wall time and peak RSS from `getrusage`).

The sample layer, same raw fixture (30 days, 345,600 heart-rate samples), 10 runs each:

| | compiled Blood (release) | TypeScript on Node v22.24.0 |
|---|---|---|
| aggregates pass | 19.48 ms median | 134.31 ms median |
| read + JSON decode | 27.16 ms median | 116.82 ms median |
| whole process | 49.82 ms median (47.98-52.66) | 406.36 ms median (394.13-416.25) |
| peak RSS | 14.5 MB | 157.2 MB |

Both sides report 0 mismatches on the 360 aggregate numbers.
