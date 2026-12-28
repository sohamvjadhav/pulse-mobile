# Rebuilding libhcv.so, and the harness APK

Everything a first run needs, so that when the VM is free this is one command each.

## What the library is

`libhcv.so` is the Blood workspace at the repo root built as a C shared object: `android-bridge` (the JNI vtable
bridge) depending on `blood-engine` (the ported engine). It exports six C symbols, which `android-bridge/package.blood`
declares in its `ffi` block and `bridge.blood` marks with `@export`:

    Java_app_pulse_hc_HealthBridge_probe
    Java_app_pulse_hc_HealthBridge_probeHc
    Java_app_pulse_hc_HealthBridge_ingest
    Java_app_pulse_hc_HealthBridge_constant
    Java_app_pulse_hc_HealthBridge_dayJson
    Java_app_pulse_hc_HealthBridge_scoreJson

The earlier harness run that read 3147 steps on the phone verified the first four. The checked-in app library and the
Dec 28 debug APK were later inspected with NDK `llvm-readelf`; both statically export all six, including `dayJson` and
`scoreJson`. Runtime invocation of `scoreJson` is still unverified. The Kotlin `HealthBridge` and Expo module must both
declare/expose the method for JavaScript to reach that JNI export.

## Build it

    android-bridge/build-so.sh

Needs `blood` on PATH and an NDK. It finds one under `/data/android-sdk/ndk` or takes `NDK_HOME`. It writes the
wrapper, builds, checks all six symbols with the NDK's `llvm-readelf`, and copies the result into both places that
carry it:

    modules/pulse-engine/android/src/main/jniLibs/arm64-v8a/libhcv.so
    android-bridge/harness-apk/src/main/jniLibs/arm64-v8a/libhcv.so

What it runs, if you want to do it by hand:

    ANDROID_NDK_HOME=/data/android-sdk/ndk/29.0.14206865 \
    ANDROID_HOME=/data/android-sdk \
    blood build --release --emit cdylib --target aarch64-linux-android -o libhcv.so android-bridge   # from the repo root

Do not wrap the compiler with `BLOOD_CC`. An earlier build did, and it no longer works: Blood appends its own
`--target=aarch64-unknown-linux-android28` after anything a wrapper puts first, so the link fails with "cannot open
crtbegin_so.o" and "unable to find library -lm -ldl -lc". With `ANDROID_NDK_HOME` set, Blood finds the NDK's clang and
sysroot itself and the build succeeds.

- NDK: 29.0.14206865, clang 21, at `/data/android-sdk/ndk/29.0.14206865`.
- ABI: `arm64-v8a` only, so `jniLibs/arm64-v8a`. There is no armeabi-v7a or x86_64 build; the app is arm64 only and an
  x86_64 emulator will not load it.
- Target triple `aarch64-linux-android`, API 24 in the wrapper (the app's minSdk is 28, so 24 is a safe floor).
- There is no CMake in this build. Blood drives its own compile and link through `$BLOOD_CC`; there is no
  CMakeLists.txt and nothing to point CMake at. If a run reports a missing CMake target, that is a wrong expectation,
  not a missing file.

## What a first run is likely to trip on

1. The compiler. Do not set `BLOOD_CC` to a wrapper: see the note above, the link fails on the Android sysroot
   libraries. Set `ANDROID_NDK_HOME` and let Blood drive the NDK's clang. Off the VM there is no usable clang at all
   (zig refuses `--exclude-libs`, gcc rejects `--target`), so the link cannot be rehearsed anywhere but the NDK.
2. The workspace. `blood build` from inside `android-bridge` alone fails with "dependency 'pulse_score' at
   '../blood-engine' does not resolve to a workspace member". Build from the repo root, where `workspace.blood`
   declares both members, as the command above does.
3. `blood` on PATH. It lives at `~/.blood/bin/blood` on the VM; a fresh shell may not have it.
4. Disk. The previous builds sat in `/data/home/hcv` with 2 to 3 GB free; a release build plus the APK needs about
   1 GB of headroom.

## Then the harness APK

    cd android-bridge/harness-apk
    printf "sdk.dir=/data/android-sdk\n" > local.properties
    /tmp/g/gradle-8.7/bin/gradle assembleDebug      # gradle 8.7; AGP 8.5.2, Kotlin 1.9.24, compileSdk 35

`/tmp` is wiped when the VM restarts, so the gradle distribution has to be fetched again if `/tmp/g` is gone. The
project has no wrapper, so the distribution is not in the repo.

- `connect-client` is pinned to `1.1.0-alpha11`: 1.1.0 needs compileSdk 36, which AGP 8.5.2 does not support.
- The APK is at `build/outputs/apk/debug/hcbridge-debug.apk` (the harness is the root project, so there is no `app/`
  directory). Send that file; he installs it straight from Signal.

## What has been checked on the Mac / in source

- `blood check` over the whole workspace is clean, and the bridge builds for the host as an executable.
- The six symbols are declared in both the `ffi` block and the `@export` list, and the script fails if any is missing
  from a freshly built library.
- The checked-in app library and Dec 28 app APK statically export all six symbols, including `scoreJson`.
- The script's shell syntax, the workspace members, and both `jniLibs/arm64-v8a` directories are as the script expects.

## What has not been checked

The Android JNI call path has not been exercised on a device: in particular, no phone run has proved that JavaScript
can call `PulseEngine.scoreJson` and receive scored rows. A fresh `libhcv.so` build from source through this script
should also be recorded separately from the static inspection of the checked-in library.
