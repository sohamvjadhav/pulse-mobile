# The Blood port: what is here and what it is built against

Toolchain, pinned:
- Blood 0.0.30 (`blood --version` -> `blood 0.0.30 (#b47e811c, store vintage #0a10e4f8)`).
- Android NDK r27c, at `$ANDROID_NDK_HOME`. The host compiles with `-std=c23`.
- Build: `blood build pulse.main --emit cdylib --target android-arm64 -o libpulse.so`.

What the package is:
- `package.blood` lists deps `ui`, `ui.android`, `ui.tokens` and the six C23 host sources from
  Blood's own `pkg/ui/android/host`, with `libs: ["android", "log", "m", "dl"]`.
- `main.blood` defines the four exports in `android/AndroidApp.h`: `blood_android_open`,
  `blood_android_close`, `blood_android_event`, `blood_android_snapshot`. The app state
  (a `ui.android.Surface<Msg>` plus the model) lives in a `std.hot` box behind the opaque
  handle; Blood has no mutable globals, and the handle is the ABI's own.
- Events arrive as the wire `HostEvent` (kind, mods, a, b, t_ns) and are routed into the
  surface's scene with `ui.android.route`, then a frame is presented with
  `ui.android.Surface.frame`.

Forced differences from the original, recorded not absorbed:
- minSdk 28 (Blood's Android embedding minimum) against the original's 26.
- Vulkan renderer: on a device with no working Vulkan driver the host falls back to the
  inert headless renderer, so a blank screen is a failure mode the original never had.
- The APK is still Android-side packaging (manifest, aapt2, signing); Blood produces the
  cdylib and the C23 host, not an APK.

The only non-Blood code the port may carry is the Health Connect glue: Android's Health
Connect API is a platform Java API, so a thin Kotlin/Java reader has to exist and be called
over JNI. Everything else - scoring, screens, navigation, formatting - is Blood.
