# Harness APK

A minimal Android app that carries libhcv.so and calls it, so an install and a read are one step. It is not the
Pulse app: it shows, on screen, the two JNI probes, the Health Connect SDK status, how many of the two read
permissions are granted, todays steps read through the Kotlin call site, and the same number handed to the Blood
bridge and back.

## Permissions

The manifest declares `android.permission.health.READ_STEPS` and `READ_SLEEP`, and carries a
`PermissionsRationaleActivity` with the `androidx.health.connect.action.HEALTH_PERMISSIONS` intent filter (plus
`VIEW_PERMISSION_USAGE` for older versions). Those filters are why the app appears in Health Connect app
permissions list at all; without them the app is absent from that list and every read throws. The main screen has
an "Allow Health Connect reads" button that launches the androidx
`PermissionController.createRequestPermissionResultContract()` flow, which opens Health Connect own permission
screen for this app.

## Building

On the InstaBox VM (SDK 35, NDK 29, gradle 8.7, AGP 8.5.2, Kotlin 1.9.24):

    printf "sdk.dir=/data/android-sdk\n" > local.properties
    gradle assembleDebug

`connect-client` is pinned to 1.1.0-alpha11 because 1.1.0 requires compileSdk 36, which this AGP does not support.
The APK carries `lib/arm64-v8a/libhcv.so`, verified in the archive along with both permission entries and the
HEALTH_PERMISSIONS intent filter.

## What is verified

Built, and the archive inspected: permissions, intent filter and the Blood library are all present.

## What is not

No Health Connect record has been read on a device. The first install showed the bridge working (JNI probe 2) and
the read failing with -1, because the app never declared or requested the permissions; this build fixes that and is
unverified until someone opens it and grants the reads.
