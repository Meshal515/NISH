#!/bin/bash
# Installs the APK on a running emulator, walks NISH's screens and drives the phone tools the agents use.
# Usage: test-emulator.sh <apk> <out-dir>. The emulator is x86_64, so the arm64 Linux itself can't run here;
# that part is test-linux.sh. This checks the Android side.
set -euo pipefail
apk=$1 out=$2 pkg=app.nish.hub port=8765
case ${apk##*/} in NISH-Beta-*) pkg=app.nish.hub.beta port=8865 ;; esac # make-beta.py
mkdir -p "$out"
# a picture, and the words on the screen in the log
shot() {
  adb exec-out screencap -p > "$out/$1.png"
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
  echo "SCREEN $1: $(adb shell cat /sdcard/ui.xml 2>/dev/null | grep -o 'text="[^"]\+"' | cut -d'"' -f2 | head -40 | tr '\n' '|')"
}
crashed() {
  adb logcat -d > "$out/logcat.txt"
  if grep -A20 'FATAL EXCEPTION' "$out/logcat.txt" | grep -q "$pkg"; then
    grep -A30 'FATAL EXCEPTION' "$out/logcat.txt"; exit 1
  fi
}
adb wait-for-device
# A slow runner makes the emulator's own launcher stop responding: its dialog would cover NISH.
adb shell settings put global hide_error_dialogs 1
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null || true
adb install -r "$apk"
adb logcat -c
adb shell pm grant $pkg android.permission.POST_NOTIFICATIONS
adb shell am start -W -n $pkg/app.buddy.assistant.NishActivity
sleep 25
shot 1-start
crashed
adb root > /dev/null && sleep 3 && adb wait-for-device
adb shell am start -W -n $pkg/app.buddy.assistant.NishHubActivity
sleep 4
shot 2-hub
crashed
# the phone tools: switch the accessibility service on, then call them the way an agent does
adb shell settings put secure enabled_accessibility_services $pkg/app.buddy.assistant.BuddyService
adb shell settings put secure accessibility_enabled 1
sleep 6
crashed
token=$(adb shell cat /data/data/$pkg/shared_prefs/buddy.xml | sed -n 's/.*name="token">\([0-9a-f]*\)<.*/\1/p')
test -n "$token"
adb forward tcp:8765 tcp:$port
call() {
  curl -fsS -m 90 http://127.0.0.1:8765/mcp -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' -d "$1"
}
call '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}' > "$out/mcp-init.json"
call '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' > "$out/mcp-tools.json"
for tool in read_screen screenshot install_apk open_app tap; do grep -q "\"$tool\"" "$out/mcp-tools.json" || { echo "missing tool $tool"; exit 1; }; done
adb shell am start -W -n $pkg/app.buddy.assistant.NishHubActivity
sleep 2
call '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"read_screen","arguments":{}}}' > "$out/mcp-read.json"
head -c 1500 "$out/mcp-read.json"; echo
grep -q 'NISH' "$out/mcp-read.json"
shot 3-tools
crashed
echo "PASS emulator"
