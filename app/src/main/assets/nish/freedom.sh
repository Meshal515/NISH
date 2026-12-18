#!/bin/sh
# Freedom: which engine runs. The official one, unless the person applied their own build (docs/nish/FREEDOM.md).
# A build that does not become healthy within three starts is set aside and the official engine runs again, so a
# broken build can never lock anyone out of NISH. The engine itself resets the count once it is healthy.
#   sh freedom.sh pick   -> prints the engine file to run
FREEDOM_DIR="${NISH_FREEDOM_DIR:-/root/.nish/freedom}"
OFFICIAL="${NISH_OFFICIAL_ENGINE:-/root/nish-engine/dist/bin.mjs}"
MAX_TRIES="${NISH_FREEDOM_MAX_TRIES:-3}"

pick() {
  active="$FREEDOM_DIR/active"
  if [ ! -f "$active" ]; then
    echo "$OFFICIAL"
    return
  fi
  candidate="$(cat "$active" 2>/dev/null)"
  tries="$(cat "$FREEDOM_DIR/tries" 2>/dev/null || echo 0)"
  case "$tries" in '' | *[!0-9]*) tries=0 ;; esac
  if [ -n "$candidate" ] && [ -f "$candidate" ] && [ "$tries" -lt "$MAX_TRIES" ]; then
    echo $((tries + 1)) > "$FREEDOM_DIR/tries"
    echo "$candidate"
    return
  fi
  # Set aside, never deleted: the person's build stays to be fixed, and they are told why it stopped.
  if [ -f "$candidate" ]; then reason="did not become healthy in $MAX_TRIES starts"; else reason="its engine file is missing"; fi
  printf '%s\n%s\n%s\n' "$candidate" "$reason" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$FREEDOM_DIR/set-aside"
  rm -f "$active" "$FREEDOM_DIR/tries"
  echo "$OFFICIAL"
}

case "$1" in
  pick) pick ;;
  *) echo "usage: freedom.sh pick" >&2; exit 2 ;;
esac
