#!/usr/bin/env bash
# Run from the NISH repository root on a NEW, disposable x86_64 API 34 Google APIs emulator.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
here="$(cd "$(dirname "$0")" && pwd)"
root="$(pwd)"
scratch="$(mktemp -d)"
test -f "$root/gradlew"
test -f "$root/app/src/main/java/app/buddy/assistant/NishSave.java"
python3 "$here/prepare.py" "$root" "$scratch/app-fixture" "${1:-beta}"
bash "$root/gradlew" --no-daemon -p "$scratch/app-fixture" :app:assembleDebug
python3 "$here/run.py" "$scratch/app-fixture/app/build/outputs/apk/debug/app-debug.apk" "${1:-beta}"
