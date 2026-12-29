# The Blood engine in the app

The ported engine, callable from the app, with the TypeScript pipeline kept as the fallback.

## The seam

| File | What it does |
|---|---|
| `engine.ts` | The native boundary: `requireNativeModule("PulseEngine")`, `constant()` as the loaded check, async `scoreJson(fixture)` as the call |
| `fixture.ts` | Builds the engine's input from what the app has stored (sessions, segments, exercises, metrics, heart rate, HRV, steps) |
| `score.ts` | `scoreSeries`: engine first, TypeScript values when it cannot serve, one log line per call |
| `index.ts` | `scoreStoredDays(store, profile, {from, to, scoringVersion, screen})` |

`fixture.ts` is the same layout the parity runs used, so a day scored in the app is a day the tests covered.

## What the log says

Every call logs one line:

```
[engine] screen=home servedBy=blood reason=ok days=180 mismatches=0 elapsedMs=37
[engine] screen=home servedBy=ts reason=library_not_loaded days=180 mismatches=0 elapsedMs=0
```

`servedBy=ts` with a reason is the fallback: the library is absent (an x86_64 emulator, a JS-only run), a call threw,
the result was not JSON, or the row count did not match the days asked for. `mismatches` counts the fields where the
engine disagreed with the app's own stored values, so a ported build that is quietly wrong shows up as a number, not
as a screen that looks fine. `elapsedMs` measures fixture serialization, the awaited native call, parsing and parity
comparison. Blood scoring uses Expo `AsyncFunction` so its native work runs off the JS thread.

The person never sees any of this. A fallback is silent on screen and visible in the log, so a mixed build cannot be
mistaken for a fully ported one.

## Where it is wired

`runPipeline` (src/pipeline/index.ts) consults the engine after the TypeScript stage 2 pass, on every run, through
`consultEngine`. When Blood serves and agrees with every field, its rows are written into the stored rows the screens
read. When it disagrees, the TypeScript rows stay and `lastEngine.mismatches` records how many fields disagreed. This
is a guarded shadow/parity pass, not yet a Blood-first replacement of the TypeScript pipeline.

## Replacing a row at a time

`scoreSeries` returns rows keyed by day, with the seven values the engine owns (sleep, need, bank, debt, consistency,
recovery, strain). A caller can take a row from the engine and keep the TypeScript row for anything the engine does
not yet cover, which is how the port moves block by block instead of in one leap.

## Verification status

`score.ts` is checked by `score.test.ts` with a fake engine (all seven failure paths, plus the mismatch count). The
Android Blood library exports `scoreJson`; the Expo module now exposes it through `PulseEngine`. The app build is being
verified, but no Android device/emulator is attached, so a real native call and the `[engine] ... servedBy=blood` log
remain unverified.

## The wiring decision: `scoreJson`, not `dayJson`

The adapter calls `scoreJson(fixture)` on the native module. It does not call `dayJson` and score the result here.

`dayJson(steps, sleepMinutes)` answers `{"steps":N,"sleepMinutes":N,"sleepHours":H}`. It reshapes two numbers and
carries no scoring, so an adapter wired to it would leave all seven values in `score.ts` and make the port a reshape
with a Blood label on it. `scoreJson` crosses once with the whole fixture and comes back with the rows the engine
scored, which is what the port is for. It is also the export the native screen already calls
(`PulseActivity.read` → `HealthBridge.scoreJson`), so the app and this adapter are served by one code path rather
than two that have to be kept in step.

`dayJson` stays on the module surface as a shape check: it proves a crossing carries strings and numbers without
going through the scorer. Nothing in the app reads it, and it is not a scoring path.
