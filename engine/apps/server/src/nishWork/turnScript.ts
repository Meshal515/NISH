export const TURN_COMMAND = "nish-turn";

/**
 * One heavy job at a time for all agents on the phone: `nish-turn npm test`. It waits, says so, and then the command
 * runs as if it were called directly, with its own output and exit code. It also lets a hot phone cool before it starts.
 */
export const turnScript = `#!/bin/sh
# Written by NISH at every start. Usage: nish-turn <command...>
[ $# -gt 0 ] || { echo "usage: nish-turn <command...>" >&2; exit 64; }
[ -n "$NISH_TURN" ] && exec "$@"
export NISH_TURN=1
exec 9>"\${TMPDIR:-/tmp}/nish-turn.lock"
flock -n 9 || { echo "nish-turn: another agent's job runs; waiting for its end" >&2; flock 9; }
zone=""
for z in \${NISH_TURN_ZONES:-/sys/class/thermal/thermal_zone*}; do
  [ "$(cat "$z/type" 2>/dev/null)" = battery ] && zone=$z/temp && break
done
i=0
while [ -n "$zone" ] && [ "$(cat "$zone" 2>/dev/null || echo 0)" -ge 41500 ] && [ $i -lt \${NISH_TURN_TRIES:-90} ]; do
  [ $i -eq 0 ] && echo "nish-turn: the phone is hot; starting when it has cooled" >&2
  sleep 10
  i=$((i + 1))
done
# The lock stays with this shell: what the job leaves behind must not hold it.
"$@" 9>&-
`;
