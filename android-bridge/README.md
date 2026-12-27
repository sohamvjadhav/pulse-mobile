# Android bridge

The Blood side of Health Connect, plus the one Kotlin call site it cannot avoid.

## What is here

- `bridge.blood`, `package.blood` — a Blood package that reads the JNIEnv function table itself and calls the slots
  it needs (GetVersion 4, FindClass 6, GetMethodID 33, GetStaticMethodID 113, Call*MethodA 36/116, string access
  167-170, ExceptionClear 17, ExceptionCheck 228). It does not use the `jni` package: under Blood 0.0.25 that package
  declares `needs { std.Unsafe }` inside an external dependency, which the compiler refuses ("an external dependency
  may never hold std.Unsafe"), and an `@export` function may not need the indirect service either. Doing the vtable
  reads in this package, which carries its own `ffi: Ffi { symbols: ["@indirect", ...] }` grant, sidesteps both rules.
- `HealthBridge.kt` — the call site: it hands the Blood library a Context and runs the one suspend read, then passes
  plain numbers back. Health Connect's read API is `suspend`, so this much Kotlin is required by the API shape.

## Verified so far

- Builds for Android: `blood build --release --emit cdylib --target aarch64-linux-android` with the NDK's clang
  (NDK 29.0.14206865, clang 21) produces an ELF aarch64 shared object for Android 28 with both JNI entry points
  exported. Zig's clang cannot do it (`Cannot select: intrinsic %llvm.aarch64.isb`), so use the NDK's.
- Works against a real JVM: loaded from `System.load`, `probe` returns 2 (found `java/lang/String` through the
  JNIEnv vtable) and, with `connect-client-1.1.0` and `android-35/android.jar` on the classpath, `probeHc` returns 2
  (found `androidx.health.connect.client.HealthConnectClient` and its `getOrCreate(Context)` method id). Without the
  client on the classpath `probeHc` returns 3 and clears the pending exception instead of throwing.
- `HealthBridge.kt` compiles against `connect-client-1.1.0`, `android-35/android.jar` and
  `kotlinx-coroutines-core-jvm 1.9.0` with kotlinc 2.1.0.

## Not verified

No record has been read from Health Connect. That needs a real device or an emulator with the Health Connect provider,
and the machine used for the build has neither: no `/dev/kvm`, no `vmx` in `/proc/cpuinfo`, no emulator binary, no
system images, and 3.0 GB free disk. The read path (`getOrCreate` with a Context, then `readRecords`) is written and
compiles, but it has not run.

## Building

```sh
# the Android library
NDK=/path/to/ndk; printf '#!/bin/sh\nexec %s/toolchains/llvm/prebuilt/linux-x86_64/bin/clang --target=aarch64-linux-android24 --sysroot=%s/sysroot "$@"\n' "$NDK" "$NDK" > /tmp/andclang && chmod +x /tmp/andclang
BLOOD_CC=/tmp/andclang blood build --release --emit cdylib --emit-header p.h --target aarch64-linux-android -o libhcv.so
```
