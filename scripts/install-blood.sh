#!/bin/sh
# Installs the Blood toolchain the app's UI library is built with, when it is not already there.
#
# The release workflow shells out to `blood` during prebuild (withBloodNativeActivity compiles libpulse_blood.so), and a
# fresh runner has no toolchain. Doing it from postinstall means the install travels with the repository instead of
# living in a workflow step, so a local build and a CI build get the same compiler version.
set -eu

WANTED="${BLOOD_VERSION:-0.0.25}"
BLOOD_BIN="${BLOOD_BIN:-$HOME/.blood/bin/blood}"

if [ -x "$BLOOD_BIN" ]; then
  echo "blood: $("$BLOOD_BIN" --version 2>/dev/null || echo present) at $BLOOD_BIN"
  exit 0
fi

echo "blood: installing $WANTED"
tmp="$(mktemp)"
curl -fsSL https://blood-lang.org/install.sh -o "$tmp"
sh "$tmp" --version "$WANTED"
rm -f "$tmp"

"$BLOOD_BIN" --version
