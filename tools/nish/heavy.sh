#!/bin/sh
# Runs one heavy job (a browser, a build) beside a live NISH engine without endangering it:
#   tools/nish/heavy.sh <command…>
# One at a time (lock); only with room (MIN_START MB available, default 2000); first in line for the kernel's
# out-of-memory killer, behind everything else for the CPU; and ended by its own watchdog when the phone gets
# low (MIN_RUN MB, default 1100), long before Android would end NISH.
# It also stays below Android's limit of 32 child processes, where Android ends the oldest one: the engine
# (MAX_START processes to begin, default 20; ended at MAX_RUN, default 26).
# Why: on 2026-12-15 the engine was killed at 06:44, 07:15, 08:06 and 08:31, each time while a test browser ran
# together with a test engine or a build.
LOCK=${TMPDIR:-/tmp}/nish-heavy.lock
MIN_START=${MIN_START:-2000} MIN_RUN=${MIN_RUN:-1100}
MAX_START=${MAX_START:-20} MAX_RUN=${MAX_RUN:-26}
procs() { ls -d /proc/[0-9]* 2>/dev/null | wc -l; }
room() { awk '/MemAvailable/ { print int($2 / 1024) }' /proc/meminfo; }
if ! mkdir "$LOCK" 2>/dev/null; then
  if kill -0 "$(cat "$LOCK/pid" 2>/dev/null)" 2>/dev/null; then echo "heavy: another job runs" >&2; exit 75; fi
fi
echo $$ > "$LOCK/pid"
if [ "$(room)" -lt "$MIN_START" ]; then
  echo "heavy: $(room) MB free, $MIN_START needed" >&2; rm -f "$LOCK/pid"; rmdir "$LOCK"; exit 75
fi
if [ "$(procs)" -gt "$MAX_START" ]; then
  echo "heavy: $(procs) processes run, at most $MAX_START to begin" >&2; rm -f "$LOCK/pid"; rmdir "$LOCK"; exit 75
fi
setsid nice -n 15 sh -c 'echo 950 > /proc/self/oom_score_adj 2>/dev/null; exec "$@"' heavy "$@" &
JOB=$!
low=0
while kill -0 $JOB 2>/dev/null; do
  if [ "$(procs)" -ge "$MAX_RUN" ]; then low=3; fi
  if [ "$(room)" -lt "$MIN_RUN" ] || [ "$(procs)" -ge "$MAX_RUN" ]; then low=$((low + 1)); else low=0; fi
  if [ $low -ge 3 ]; then
    echo "heavy: $(room) MB left, $(procs) processes: ending the job" >&2
    kill -TERM -$JOB 2>/dev/null; sleep 2; kill -KILL -$JOB 2>/dev/null
  fi
  sleep 1
done
wait $JOB; code=$?
rm -f "$LOCK/pid"; rmdir "$LOCK" 2>/dev/null
exit $code
