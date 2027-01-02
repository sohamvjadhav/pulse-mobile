# Handover: where the port stands

## Base and branch
- Upstream: adityaongit/pulse-mobile, base commit `5b4c774` (develop, "chore: merge main (1.1.0) back into develop").
  This is AHEAD of the v1.1.0 release (tag v1.1.0 = `76968bf`, 24 Dec 18:15 UTC); develop carries work after it.
- Fork: sohamvjadhav/pulse-mobile. Branch `blood-port` = base + the port commits. `main` there is the earlier
  attempt and must not be touched.
- Toolchain pinned: Blood 0.0.30, Android NDK r27c, `ANDROID_NDK_HOME` set.

## What works
- `blood check` clean; `blood build pulse.main --emit cdylib --target android-arm64 -o libpulse.so` produces a
  1.24 MB aarch64 cdylib exporting `ANativeActivity_onCreate` and `blood_android_open/close/event/snapshot`.
- `main.blood`: the four ABI exports. State (a `ui.android.Surface<Msg>` + the model) lives in a `std.hot` box
  behind the handle. `blood_android_event` builds a `ui.engine.HostEvent`, routes it with `ui.android.route` into
  the surface's scene (`s.surface.inner.window`), then presents with `ui.android.Surface.frame`.
- `jni.blood`: JNI plumbing in Blood. `table_entry(handle, index)` walks a JNI function table;
  `env(vm)` calls `GetEnv` through the VM's table; `has_class(env, name)` calls `FindClass`. All of it through
  `extern service Jni { @indirect fn ... }`, so no C and no Java.
- A needs-free `@export` may `provide { std.Unsafe, pulse.jni.Jni }` in its body: that is how JNI is reachable
  from an export at all, since an export's `needs` may not name an `@indirect` service.

## Next step, in order
1. Get the JavaVM into Blood. `JNI_OnLoad` is the clean route (Android calls it when a Java host loads the
   library), but an export cannot hold state and Blood has no mutable globals, so the vm has to live in a
   `std.hot` box created once with a stable `std.hot.box_key<T>()` and found again on later calls. Alternative:
   `JNI_GetCreatedJavaVMs` from libart, which needs `ld_flags: ["-Wl,--unresolved-symbols=ignore-all"]` in
   `package.blood` because Blood links cdylibs with --no-undefined. Neither is done yet.
2. From the vm: `FindClass("android/app/ActivityThread")` -> `currentApplication()` -> `Context` ->
   `getSystemService("healthconnect")` -> `HealthConnectManager` (API 34+), or the androidx client if the app
   carries it. Then the read calls.
3. APK packaging: manifest with the activity, aapt2, zip, signing. Blood gives the .so, not the APK.

## Rules in force
- Everything in Blood. The only permitted non-Blood code is Health Connect glue, and it is not yet needed: the
  JNI route above is the attempt to avoid it entirely.
- Exact port: same screens, layout, wording, numbers, states, edge behaviour. Differences are reported, never
  absorbed.
- Acceptance: a signed APK that installs on his phone, cold-launches, reads Health Connect, and matches the
  Kotlin build screen for screen and number for number.
