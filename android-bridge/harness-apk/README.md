# Harness APK

A minimal Android app that carries libhcv.so and calls it, so an install and a read are one step once a device is
available. It is not the Pulse app: it shows, on screen, the two JNI probes, the Health Connect SDK status, todays
steps read through the Kotlin call site, and the same numbers handed to the Blood bridge and back.

Built on the InstaBox VM (SDK 35, NDK 29, gradle 8.7, AGP 8.5.2, Kotlin 1.9.24):

    printf "sdk.dir=/data/android-sdk\n" > local.properties
    printf "android.useAndroidX=true\n" > gradle.properties
    gradle assembleDebug

The APK carries lib/arm64-v8a/libhcv.so (verified in the archive). It has NOT been run on a device: the read against
real Health Connect is unverified until one is reachable. connect-client is pinned to 1.1.0-alpha11 here because
1.1.0 requires compileSdk 36, which this AGP does not support.
