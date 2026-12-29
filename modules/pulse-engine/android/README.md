# The Android side of the engine

`src/main/java/app/pulse/hc/` holds the three Kotlin classes the app runs:

- The generated `MainApplication` keeps its name because Expo asserts it, but the plugin removes the two lines that
  start React Native, so nothing native or JavaScript runs before a frame exists.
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

## When it closes instead of opening

A close with no screen is the hardest failure to read, so the app records its own:

- The first frame is plain Android text, drawn before anything that can fail.
- `CrashGuard` installs an uncaught-exception handler as the first line of `MainApplication.onCreate` and writes the
  exception and stack to `files/crash.log`.
- The native host installs async-signal-safe handlers for `SIGSEGV`, `SIGABRT`, `SIGBUS`, `SIGILL` and `SIGFPE` and
  appends the signal to `files/native_crash.log`. That is the only way to see a fault inside a driver.
- On the next launch, either file is shown on a plain scrollable screen and the app stops there, so the failure is
  readable and can be sent on instead of described.

React Native's new architecture is off in `app.json`: the Blood UI does not use it, and Fabric/TurboModules are one of
the few things that differ between an emulator that runs this build and a phone that does not.
