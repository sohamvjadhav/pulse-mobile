# The Blood engine in the app

The ported engine, callable from the app, with the TypeScript pipeline kept as the fallback.

## The seam

| File | What it does |
|---|---|
| `engine.ts` | The native boundary: `requireNativeModule("PulseEngine")`, `constant()` as the loaded check, `scoreJson(fixture)` as the call |
| `fixture.ts` | Builds the engine's input from what the app has stored (sessions, segments, exercises, metrics, heart rate, HRV, steps) |
| `score.ts` | `scoreSeries`: engine first, TypeScript values when it cannot serve, one log line per call |
| `index.ts` | `scoreStoredDays(store, profile, {from, to, scoringVersion, screen})` |

`fixture.ts` is the same layout the parity runs used, so a day scored in the app is a day the tests covered.

## What the log says

Every call logs one line:

```
[engine] screen=home servedBy=blood reason=ok days=180 mismatches=0
[engine] screen=home servedBy=ts reason=library_not_loaded days=180 mismatches=0
```

`servedBy=ts` with a reason is the fallback: the library is absent (an x86_64 emulator, a JS-only run), a call threw,
the result was not JSON, or the row count did not match the days asked for. `mismatches` counts the fields where the
engine disagreed with the app's own stored values, so a ported build that is quietly wrong shows up as a number, not
as a screen that looks fine.

The person never sees any of this. A fallback is silent on screen and visible in the log, so a mixed build cannot be
mistaken for a fully ported one.

## Where it is wired

`runPipeline` (src/pipeline/index.ts) consults the engine after stage 2, on every run, through `consultEngine`. When
the engine serves and agrees with every field, its rows are written into the stored rows the screens read. When it
disagrees, the TypeScript rows stay and `lastEngine.mismatches` records how many fields disagreed, so a port that is
quietly wrong cannot move a screen. `runPipeline` returns `engine: { servedBy, reason, mismatches, patched }`, and
`lastEngine` holds the same for the last run.

## Replacing a row at a time

`scoreSeries` returns rows keyed by day, with the seven values the engine owns (sleep, need, bank, debt, consistency,
recovery, strain). A caller can take a row from the engine and keep the TypeScript row for anything the engine does
not yet cover, which is how the port moves block by block instead of in one leap.

## Not verified

Nothing here has been built into the app or run on a device. `score.ts` is checked by `score.test.ts` with a fake
engine (all seven failure paths, plus the mismatch count); `fixture.ts` and `engine.ts` have not been executed at all.
The first device run should read the log line for a screen before anything is claimed about it.
