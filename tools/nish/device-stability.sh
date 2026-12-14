#!/bin/bash
# NISH's stability run on an EMULATOR or a spare test phone, never on the phone you rely on.
#   tools/nish/device-stability.sh -s <adb serial> [cycles]
# Measures NISH's whole footprint (the app and every Linux process of its user) while it is opened and closed,
# sent to the background, told to trim memory, force-stopped and reopened, and collects what Android recorded
# (crashes, exit reasons, frame stats, thermal state). Output: a folder with samples.csv and the dumps.
# It refuses a Galaxy S23 Ultra (SM-S918*) and any real phone unless NISH_TEST_DEVICE=1 says it is a spare.
set -eu
[ "${1:-}" = "-s" ] && [ -n "${2:-}" ] || { echo "usage: $0 -s <serial> [cycles]" >&2; exit 2; }
SERIAL=$2
CYCLES=${3:-20}
PKG=app.nish.hub
ACT=$PKG/app.buddy.assistant.NishActivity
a() { adb -s "$SERIAL" "$@"; }
sh_() { a shell "$@" 2>/dev/null | tr -d '\r'; }

model=$(sh_ getprop ro.product.model)
emu=$(sh_ getprop ro.kernel.qemu)$(sh_ getprop ro.boot.qemu)
case "$model" in SM-S918*) echo "refusing: $model is a Galaxy S23 Ultra (the main phone)" >&2; exit 3 ;; esac
if [ -z "$emu" ] && [ "${NISH_TEST_DEVICE:-}" != 1 ]; then
  echo "refusing: $model is a real phone; set NISH_TEST_DEVICE=1 only for a spare test phone" >&2
  exit 3
fi
sh_ pm path "$PKG" | grep -q package: || { echo "NISH is not installed on $SERIAL" >&2; exit 4; }

OUT=nish-stability-$(date +%Y%m%d-%H%M%S)
mkdir -p "$OUT"
APPUID=$(sh_ "dumpsys package $PKG" | sed -n 's/.*userId=\([0-9]*\).*/\1/p' | head -1)
echo "device $model (emulator: ${emu:-no}), uid $APPUID, $CYCLES cycles → $OUT"
echo "t,phase,app_pss_kb,linux_procs,linux_rss_kb,zombies,mem_available_kb,thermal" > "$OUT/samples.csv"

sample() {
  local pss procs rss z avail thermal
  pss=$(sh_ "dumpsys meminfo $PKG" | awk '/TOTAL PSS:/ {print $3; exit} /^ *TOTAL / {print $2; exit}')
  # every process of NISH's user except the app itself: the engine, agents, terminals, builds, orphans
  read -r procs rss z <<EOF2
$(sh_ "ps -A -o UID,PID,RSS,S,NAME" | awk -v u="$APPUID" -v p="$PKG" '$1==u && $5!=p {n++; r+=$3; if ($4=="Z") z++} END {print n+0, r+0, z+0}')
EOF2
  avail=$(sh_ cat /proc/meminfo | awk '/MemAvailable/ {print $2}')
  thermal=$(sh_ "dumpsys thermalservice" | awk -F': ' '/Thermal Status/ {print $2; exit}')
  echo "$(date +%s),$1,${pss:-0},$procs,$rss,$z,${avail:-0},${thermal:-?}" | tee -a "$OUT/samples.csv"
}

a logcat -c || true
sample baseline
for i in $(seq 1 "$CYCLES"); do
  a shell am start -W -n "$ACT" >/dev/null 2>&1; sleep 8; sample "open-$i"
  a shell input keyevent KEYCODE_HOME; sleep 3; sample "home-$i"
done
# Android asks for memory back: the governor should react (NISH Health's log shows it)
a shell am send-trim-memory "$PKG" RUNNING_CRITICAL >/dev/null 2>&1 || true; sleep 15; sample trim-critical
a shell am send-trim-memory "$PKG" COMPLETE >/dev/null 2>&1 || true; sleep 15; sample trim-complete
# Killed: nothing of NISH may keep running, and nothing may restart by itself
a shell am force-stop "$PKG"; sleep 5; sample force-stopped
sleep 60; sample "force-stopped+60s"
a shell am start -W -n "$ACT" >/dev/null 2>&1; sleep 20; sample reopened
# Offline and back
a shell svc wifi disable >/dev/null 2>&1 || true; a shell svc data disable >/dev/null 2>&1 || true
sleep 30; sample offline
a shell svc wifi enable >/dev/null 2>&1 || true; a shell svc data enable >/dev/null 2>&1 || true
sleep 30; sample online

sh_ "dumpsys activity exit-info $PKG" > "$OUT/exit-info.txt"
sh_ "dumpsys gfxinfo $PKG" > "$OUT/gfxinfo.txt"
sh_ "dumpsys meminfo $PKG" > "$OUT/meminfo.txt"
sh_ "dumpsys thermalservice" > "$OUT/thermal.txt"
sh_ "ps -A -o UID,PID,PPID,RSS,S,NAME,ARGS" | awk -v u="$APPUID" '$1==u' > "$OUT/nish-processes.txt"
a logcat -d -b crash > "$OUT/logcat-crash.txt" 2>/dev/null || true
a logcat -d -b main,system -v threadtime | grep -E "$PKG|NishSafety|lowmemorykiller|lmkd|SurfaceFlinger|Watchdog|FATAL|ANR|chromium" \
  > "$OUT/logcat-filtered.txt" 2>/dev/null || true

left=$(awk -F, '$2=="force-stopped+60s" {print $4}' "$OUT/samples.csv")
z=$(awk -F, 'NR>1 && $6>m {m=$6} END {print m+0}' "$OUT/samples.csv")
echo "after force-stop + 60 s: $left Linux processes of NISH (want 0); most zombies seen: $z"
echo "crashes recorded: $(grep -c "$PKG" "$OUT/logcat-crash.txt" || true). Results in $OUT/"
