#!/bin/sh
# Runs one heavy job (a browser, a build, a typecheck, a test run) beside a live NISH engine without endangering the phone:
#   tools/nish/heavy.sh <command…>
# Guarantees:
# - One heavy job at a time (lock + duplicate heavy-worker scan so two compilers/tests never pile up).
# - Signal-safe process-group cleanup: cancelling heavy.sh (INT/TERM/HUP) terminates the entire job group (-$JOB)
#   so a cancelled build/typecheck NEVER leaks as an orphan under PID 1.
# - Room before and during the run: MemAvailable (MIN_START/MIN_RUN), ZRAM Swap pressure, CPU thermal zone cap,
#   and Android's 32 child-process limit (MAX_START/MAX_RUN).
# - Low CPU priority (nice 15), first in line for OOM killer (oom_score_adj 950), and sane proot thread caps
#   (UV_THREADPOOL_SIZE=2, GOMAXPROCS=1 unless overridden) to avoid libproot.so ptrace storms.
set -u
LOCK=${TMPDIR:-/tmp}/nish-heavy.lock
MIN_START=${MIN_START:-2200} MIN_RUN=${MIN_RUN:-1400}
MAX_START=${MAX_START:-20} MAX_RUN=${MAX_RUN:-26}
MAX_BATT_START=${MAX_BATT_START:-43000} MAX_BATT_RUN=${MAX_BATT_RUN:-45000}
MAX_CPU_START=${MAX_CPU_START:-88000} MAX_CPU_RUN=${MAX_CPU_RUN:-93000}
ALLOW_PARALLEL=${ALLOW_PARALLEL:-0}
JOB=""

procs() { ls -d /proc/[0-9]* 2>/dev/null | wc -l; }
mem_mb() { awk -v k="$1" '$1 == k ":" { print int($2 / 1024) }' /proc/meminfo 2>/dev/null; }
room() { mem_mb MemAvailable; }
swap_pressure() {
  awk '
    /^MemTotal:/ { mt = $2 }
    /^MemAvailable:/ { ma = $2 }
    /^SwapTotal:/ { st = $2 }
    /^SwapFree:/ { sf = $2 }
    END {
      if (mt > 0 && st > 0 && (st - sf) > mt * 0.68 && ma < 1800 * 1024) print 1;
      else print 0;
    }
  ' /proc/meminfo 2>/dev/null
}
thermal_over() {
  batt_lim=$1
  cpu_lim=$2
  max_batt=0
  max_cpu=0
  for z in /sys/class/thermal/thermal_zone*; do
    [ -r "$z/temp" ] || continue
    t=$(cat "$z/type" 2>/dev/null || echo "")
    v=$(cat "$z/temp" 2>/dev/null || echo 0)
    case "$v" in ''|*[!0-9]*) v=0 ;; esac
    case "$t" in
      battery) [ "$v" -gt "$max_batt" ] && max_batt=$v ;;
      cpu*|cpuss*) [ "$v" -gt "$max_cpu" ] && max_cpu=$v ;;
    esac
  done
  if [ "$max_batt" -ge "$batt_lim" ]; then
    echo "battery=$((max_batt / 1000))C"
    return 0
  fi
  if [ "$max_cpu" -ge "$cpu_lim" ]; then
    echo "cpu=$((max_cpu / 1000))C"
    return 0
  fi
  return 1
}
other_heavy_running() {
  [ "$ALLOW_PARALLEL" = "1" ] && return 1
  for p in /proc/[0-9]*; do
    pid=${p#/proc/}
    [ "$pid" = "$$" ] && continue
    [ -r "$p/status" ] && [ -r "$p/cmdline" ] || continue
    ppid=$(awk '/^PPid:/{print $2}' "$p/status" 2>/dev/null || echo 0)
    [ "$ppid" = "$$" ] && continue
    cmd=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
    case "$cmd" in
      *heavy.sh*|*typecheck.sh*) continue ;;
    esac
    case "$cmd" in
      *tsgo*lib/tsc*|*"tsc --noEmit"*|*"vitest"*|*"vp build"*|*"vp check"*|*"chromium"*|*"headless_shell"*|*"GradleDaemon"*)
        echo "$pid ($cmd)" | cut -c1-100
        return 0
        ;;
    esac
  done
  return 1
}

stop_job() {
  if [ -n "$JOB" ] && kill -0 "$JOB" 2>/dev/null; then
    kill -TERM -"$JOB" 2>/dev/null || kill -TERM "$JOB" 2>/dev/null || true
    i=0
    while [ "$i" -lt 20 ] && kill -0 "$JOB" 2>/dev/null; do
      sleep 0.1
      i=$((i + 1))
    done
    if kill -0 "$JOB" 2>/dev/null; then
      kill -KILL -"$JOB" 2>/dev/null || kill -KILL "$JOB" 2>/dev/null || true
    fi
  fi
}

cleanup_exit() {
  stop_job
  if [ -f "$LOCK/pid" ] && [ "$(cat "$LOCK/pid" 2>/dev/null)" = "$$" ]; then
    rm -f "$LOCK/pid"
    rmdir "$LOCK" 2>/dev/null || true
  fi
}

on_signal() {
  stop_job
  cleanup_exit
  exit 130
}

trap on_signal INT TERM HUP
trap cleanup_exit EXIT

if ! mkdir "$LOCK" 2>/dev/null; then
  holder=$(cat "$LOCK/pid" 2>/dev/null || echo "")
  if [ -n "$holder" ] && kill -0 "$holder" 2>/dev/null; then
    echo "heavy: another job runs (pid $holder)" >&2
    exit 75
  fi
  rm -rf "$LOCK" 2>/dev/null || true
  mkdir "$LOCK" 2>/dev/null || { echo "heavy: lock busy" >&2; exit 75; }
fi
echo $$ > "$LOCK/pid"

existing=$(other_heavy_running) && {
  echo "heavy: another heavy worker is already running: $existing" >&2
  exit 75
}

avail=$(room)
if [ "${avail:-0}" -lt "$MIN_START" ]; then
  echo "heavy: ${avail:-0} MB free, $MIN_START MB needed" >&2
  exit 75
fi
if [ "$(swap_pressure)" = "1" ]; then
  echo "heavy: high ZRAM swap pressure with ${avail:-0} MB free; refusing start" >&2
  exit 75
fi
if hot_why=$(thermal_over "$MAX_BATT_START" "$MAX_CPU_START"); then
  echo "heavy: phone too hot ($hot_why); refusing start" >&2
  exit 75
fi
pcount=$(procs)
if [ "$pcount" -gt "$MAX_START" ]; then
  echo "heavy: $pcount processes run, at most $MAX_START to begin" >&2
  exit 75
fi

# Proot-friendly thread defaults: prevent 100+ thread syscall storms through libproot.so.
export UV_THREADPOOL_SIZE=${UV_THREADPOOL_SIZE:-2}
export GOMAXPROCS=${GOMAXPROCS:-1}

setsid nice -n 15 sh -c 'echo 950 > /proc/self/oom_score_adj 2>/dev/null; exec "$@"' heavy "$@" &
JOB=$!
low=0
hot=0
while kill -0 "$JOB" 2>/dev/null; do
  pcount=$(procs)
  avail=$(room)
  swp=$(swap_pressure)
  if [ "$pcount" -ge "$MAX_RUN" ]; then low=3; fi
  if [ "${avail:-0}" -lt "$MIN_RUN" ] || [ "$swp" = "1" ]; then low=$((low + 1)); else low=0; fi
  if hot_why=$(thermal_over "$MAX_BATT_RUN" "$MAX_CPU_RUN"); then hot=$((hot + 1)); else hot=0; fi
  if [ "$low" -ge 3 ] || [ "$hot" -ge 3 ]; then
    echo "heavy: pressure stop (avail=${avail:-0}MB, swapHigh=$swp, procs=$pcount, hot=${hot_why:-ok})" >&2
    stop_job
    exit 137
  fi
  sleep 1
done
wait "$JOB"
code=$?
JOB=""
exit "$code"
