# pulse-engine

The app's host for the Blood engine. `libhcv.so` (arm64) is the compiled Blood package; this module loads it and
hands it numbers.

## What it is not

It is not a Health Connect client. The app already reads Health Connect through `react-native-health-connect` in
`src/health/connect.ts`, which holds the app's permissions (27 record types, history, background) and the rationale
activity the permission list needs. A second client in this module would add a second permission flow for the same
data. The JNI route into Health Connect's own client was proven separately in the harness APK
(`android-bridge/harness-apk`), which read 3147 steps on the device; the app does not need that path.

## Surface

| Function | Returns |
|---|---|
| `probe()` | 2 when the Blood side found the Health Connect client class and its `getOrCreate` method through JNI |
| `constant()` | 424242 when the library is bound and returning values |
| `ingest(steps, sleepMinutes)` | `steps * 1000 + sleepMinutes`, the crossing check |
| `dayJson(steps, sleepMinutes)` | `{"steps":N,"sleepMinutes":N,"sleepHours":H}` built by the Blood bridge |
| `scoreJson(fixture)` (async) | Per-day JSON rows for the seven Sleep, Recovery and Strain values, from `pulse_score.score_json` |

`index.ts` wraps these with `engine()`, `available()` (true only when `constant()` is 424242), `dayJson()` and
`scoreJson()`. Scoring uses Expo `AsyncFunction`, so the native computation does not block the JS thread. The app's
scoring adapter records end-to-end fixture serialization, native call, parsing and comparison time as `elapsedMs`.

## The library

`android/src/main/jniLibs/arm64-v8a/libhcv.so` is built from `android-bridge/` with the NDK clang. It is arm64 only,
so `available()` is false on an x86_64 emulator. Rebuild it there when `android-bridge/bridge.blood` changes; a stale
library fails as a missing symbol, which shows up as an error from `constant()` rather than a wrong number.

## App integration status

The JNI library contains the `scoreJson` export and the Expo module exposes it to JavaScript. The current pipeline calls
the adapter after its TypeScript stage-2 pass and only takes Blood rows when all seven fields match; this is a shadow /
parity integration, not yet a Blood-first replacement of the TypeScript pipeline. The Blood NativeActivity is a
separate UI library and does not consume these results.

The module and APK can be built and the JNI export checked statically. No attached Android device/emulator is available
to verify a real `scoreJson` call end-to-end; the first device run must confirm the `[engine] ... servedBy=blood`
log before claiming the app used Blood at runtime.
