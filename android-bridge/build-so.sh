#!/bin/sh
# Builds libhcv.so for Android and drops it where both the app module and the harness APK expect it.
#
# Run from anywhere; it works from its own directory. Needs the Blood toolchain (`blood` on PATH) and the Android NDK
# (pass NDK_HOME, or let it find one under /data/android-sdk/ndk).
#
# The library is the Blood workspace at the repo root: android-bridge (the JNI vtable bridge) depends on blood-engine
# (the ported engine), so both must be present. The C symbols it must export are listed in package.blood's ffi block;
# this script fails if the built library is missing any of them.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/.." && pwd)

NDK=${NDK_HOME:-}
if [ -z "$NDK" ]; then
  for candidate in /data/android-sdk/ndk/*; do
    [ -d "$candidate" ] && NDK=$candidate
  done
fi
if [ -z "$NDK" ] || [ ! -d "$NDK" ]; then
  echo "no NDK found; set NDK_HOME to one (looked under /data/android-sdk/ndk)" >&2
  exit 1
fi

host=linux-x86_64
clang="$NDK/toolchains/llvm/prebuilt/$host/bin/clang"
[ -x "$clang" ] || { echo "no clang at $clang" >&2; exit 1; }
readelf="$NDK/toolchains/llvm/prebuilt/$host/bin/llvm-readelf"
[ -x "$readelf" ] || { echo "no llvm-readelf at $readelf" >&2; exit 1; }

# API 24 matches the harness's minSdk 28 floor comfortably; nothing in the bridge needs a newer NDK API.
wrapper=$(mktemp)
trap 'rm -f "$wrapper"' EXIT
printf '#!/bin/sh\nexec %s --target=aarch64-linux-android24 --sysroot=%s/sysroot "$@"\n' "$clang" "$NDK" > "$wrapper"
chmod +x "$wrapper"

out=$(mktemp -d)
echo "blood: $(command -v blood)   ndk: $NDK"

# Blood drives its own link step through $BLOOD_CC; there is no CMake here, so this is the whole build.
( cd "$root" && BLOOD_CC="$wrapper" blood build --release --emit cdylib --target aarch64-linux-android \
    -o "$out/libhcv.so" android-bridge )

for symbol in \
  Java_app_pulse_hc_HealthBridge_probe \
  Java_app_pulse_hc_HealthBridge_probeHc \
  Java_app_pulse_hc_HealthBridge_ingest \
  Java_app_pulse_hc_HealthBridge_constant \
  Java_app_pulse_hc_HealthBridge_dayJson \
  Java_app_pulse_hc_HealthBridge_scoreJson
do
  if ! "$readelf" --dyn-syms "$out/libhcv.so" | grep -q " $symbol\$"; then
    echo "missing export: $symbol" >&2
    "$readelf" --dyn-syms "$out/libhcv.so" | grep Java_app_pulse >&2 || true
    exit 1
  fi
done

for dest in "$root/modules/pulse-engine/android/src/main/jniLibs/arm64-v8a" "$root/android-bridge/harness-apk/src/main/jniLibs/arm64-v8a"; do
  mkdir -p "$dest"
  cp "$out/libhcv.so" "$dest/libhcv.so"
  echo "wrote $dest/libhcv.so ($(wc -c < "$dest/libhcv.so") bytes)"
done

"$readelf" --file-header "$out/libhcv.so" | grep -E "Class|Machine|OS/ABI" || true
rm -rf "$out"
