# Handover prompt (paste this to the next agent)

You are continuing a port of Pulse Mobile (an Android health app) to Blood, the language at
anomalyco/blood. Work in this repository, on branch `blood-port`, which is based on upstream
`adityaongit/pulse-mobile` commit `5b4c774` (develop).

Read `blood/HANDOVER.md` first, then `blood/NOTES.md`. Everything you need is in this tree.

The rules, in the user's words, and they are not negotiable:
- Exact same everything as the original: same screens, layout, wording, numbers, states, edge
  behaviour. No improvements, no cleanups, no renames, no modernising. Where Blood forces a
  difference, report it as a difference; never absorb it silently.
- Everything in Blood. The only permitted non-Blood code is Health Connect glue, and it is not
  needed yet: the JNI route in `blood/jni.blood` reaches Android's platform classes from Blood.
  Before conceding that anything cannot be done in Blood, try it and show the attempt and the
  exact failure.
- Keep it buildable at every step.
- Acceptance: a signed APK that installs on the user's phone, cold-launches, reads Health
  Connect, and shows the same screens and numbers as the Kotlin build.

Where the work stands, exactly:
- `blood check` and `blood build pulse.main --emit cdylib --target android-arm64` are green.
  libpulse.so is 1.24 MB, aarch64, exporting ANativeActivity_onCreate and the four
  blood_android_* ABI functions.
- The app state lives in a std.hot box behind the ABI handle; events route into the surface's
  scene and frames present through the C23 host.
- `blood/jni.blood` walks JNI function tables from Blood: `table_entry`, `env(vm)`,
  `has_class(env, name)`. `extern service Jni { @indirect fn ... }` is the mechanism, and a
  needs-free `@export` reaches it with `provide { std.Unsafe, pulse.jni.Jni }` in its body.

Your first task, in order:
1. Get the JavaVM into Blood so `env(vm)` can be called. Two routes, both recorded in
   HANDOVER.md: JNI_OnLoad with a stable `std.hot.box_key<T>()` box, or JNI_GetCreatedJavaVMs
   from libart with `ld_flags: ["-Wl,--unresolved-symbols=ignore-all"]`.
2. From the vm: `FindClass("android/app/ActivityThread")` -> `currentApplication()` -> Context ->
   the Health Connect service. Prove each step with a probe export that returns how far it got.
3. Then APK packaging (manifest, aapt2, zip, signing), because the deliverable is an APK.

Do not touch `main` on the fork. Do not add a CI job without asking. Pin Blood 0.0.30.
