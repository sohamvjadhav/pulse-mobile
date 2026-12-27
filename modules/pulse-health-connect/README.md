# pulse-health-connect

The app-side piece of the Health Connect bridge. Kotlin does two things only: hand a Context in, and await the
suspend reads. Every number leaves as a plain Long into libhcv.so, which shapes the day and returns the JSON the
engine consumes. No scoring happens in Kotlin.

## What it exposes to JS

| Function | Returns |
|---|---|
| `probe()` | 2 when the Blood side found the Health Connect client class and its `getOrCreate` method through JNI |
| `constant()` | 424242 when the Blood library is bound and returning values |
| `sdkStatus()` | 3 available, 2 update required, 1 not supported |
| `grantedPermissions()` | the Health Connect read permissions this app holds |
| `missingPermissions()` | what is still missing; empty means reads will work |
| `stepsOn(day)` | steps for a yyyy-mm-dd day, or -1 when the read failed |
| `sleepMinutesOn(day)` | asleep minutes for a day, or -1 |
| `readDay(day)` | `{"steps":N,"sleepMinutes":N,"sleepHours":H}` from the Blood bridge, or "" when either read failed |

`index.ts` also exports `readDay(day)` as a parsed `HealthConnectDay | null`, so callers never see the JSON or the
empty-string failure.

## Permissions

`android/src/main/AndroidManifest.xml` merges the two Health Connect read permissions and a
`PermissionsRationaleActivity` carrying the `androidx.health.connect.action.HEALTH_PERMISSIONS` and
`VIEW_PERMISSION_USAGE` filters. Those filters are why the app appears in Health Connect app permissions list; without
them it is absent and every read throws. The module cannot open the permission screen itself - only an Activity can -
so a screen registers `HealthConnectBridge.permissionContract` with `registerForActivityResult` and launches it with
`HealthConnectBridge.requiredReads`.

## The library

`android/src/main/jniLibs/arm64-v8a/libhcv.so` is built from `android-bridge/` with the NDK clang; see that README
for the build line and for what is verified. It is arm64 only, so an x86_64 emulator will not load it.

## Not verified

The module has not been built into the app or run. On a device, `readDay` returning a steps figure has been seen only
through the harness APK, not through this module.
