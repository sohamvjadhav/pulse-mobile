# The Android side of the engine

`src/main/java/app/pulse/hc/` holds the three Kotlin classes the app runs:

- `PulseApplication` is the app's process entry point. It replaces the React Native application class so nothing
  native or JavaScript starts before a frame exists, and it appends one line to `files/pulse_startup.log`.
- `PulseActivity` is the launcher. It is a `NativeActivity`, so the Blood UI in `libpulse_blood.so` draws it, and
  before the surface opens it reads Health Connect, scores the days through `libhcv.so`, and writes
  `files/pulse_rows.json` for the UI to draw.
- `HealthBridge` declares the JNI entry points that `libhcv.so` exports.

## The startup path, and why every step is caught

`NativeActivity.onCreate` is where the native library is loaded, so a missing or unloadable `libpulse_blood.so`
fails there, before any frame exists. `PulseActivity` wraps each step and, when one throws, draws a plain page naming
that step and the exception instead of closing on the icon. It also writes each step to `files/pulse_startup.log`, so
the last line in that file says how far startup got even when the failure is a native fault no Java catch can see.

`src/main/jniLibs/arm64-v8a/libhcv.so` is the built engine library, checked in because the runner has no engine build
step of its own. The Blood UI library is compiled by the `withBloodNativeActivity` config plugin during the Gradle
build, and Blood 0.0.25 emits Android arm64 only, which is why the app is arm64-only.
