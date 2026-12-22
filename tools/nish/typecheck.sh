#!/bin/sh
# Phone-safe TypeScript checker for NISH:
# - Preserves 100% of tsconfig.json strictness (never relaxes compiler checks).
# - Runs @effect/tsgo directly with --singleThreaded --incremental to prevent 150-thread proot storms.
# - Wraps every package in tools/nish/heavy.sh (serial lock, OOM/swap/thermal guard, orphan-free signal trap).
# - Supports scoped checking of changed files (plus ambient .d.ts) for huge packages (apps/server, apps/web)
#   whose full test-suite graph exceeds a 12 GB phone's free RAM (~4.7 GB for full apps/server).
#
# Usage:
#   tools/nish/typecheck.sh --changed            # full check on small changed packages, scoped check on apps/server & apps/web
#   tools/nish/typecheck.sh --scoped apps/server # scoped check on changed .ts/.tsx files in apps/server
#   tools/nish/typecheck.sh --full packages/contracts
#   tools/nish/typecheck.sh packages/contracts packages/shared
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="$ROOT/engine"
CACHE_DIR="${TMPDIR:-/tmp}/nish-tsbuildinfo"
mkdir -p "$CACHE_DIR"
TMP_CFG=""
trap '[ -n "$TMP_CFG" ] && rm -f "$TMP_CFG"' INT TERM HUP EXIT

TSGO=$(ls "$ENGINE"/node_modules/.pnpm/@effect+tsgo-linux-*/node_modules/@effect/tsgo-linux-*/lib/tsc 2>/dev/null | head -n 1 || true)
if [ -z "$TSGO" ] || [ ! -x "$TSGO" ]; then
  TSGO="$ENGINE/node_modules/.bin/effect-tsgo"
  TSGO_PREFIX="tsc"
else
  TSGO_PREFIX=""
fi

MODE="auto"
if [ "$#" -gt 0 ]; then
  case "$1" in
    --changed) MODE="changed"; shift ;;
    --scoped)  MODE="scoped"; shift ;;
    --full)    MODE="full"; shift ;;
  esac
fi

changed_files() {
  git -C "$ROOT" status --porcelain 2>/dev/null | awk '{print $NF}'
}

run_full() {
  pkg=$1
  dir="$ENGINE/$pkg"
  [ -f "$dir/tsconfig.json" ] || { echo "typecheck: skipping $pkg (no tsconfig.json)" >&2; return 0; }
  slug=$(printf '%s' "$pkg" | tr '/.' '__')
  info="$CACHE_DIR/$slug.tsbuildinfo"
  echo "typecheck: $pkg (full, --singleThreaded --incremental)"
  GOMAXPROCS=1 GOGC=${GOGC:-75} "$ROOT/tools/nish/heavy.sh" sh -c '
    cd "$1" && shift
    exec "$@"
  ' _ "$dir" "$TSGO" $TSGO_PREFIX --noEmit --singleThreaded --incremental --tsBuildInfoFile "$info" -p tsconfig.json
}

run_scoped() {
  pkg=$1
  dir="$ENGINE/$pkg"
  [ -f "$dir/tsconfig.json" ] || { echo "typecheck: skipping $pkg (no tsconfig.json)" >&2; return 0; }
  tmp_cfg="$dir/.tsgo-scoped.tmp.json"
  TMP_CFG="$tmp_cfg"
  python3 - "$ROOT" "$pkg" "$dir" "$tmp_cfg" <<'PY'
import json, os, subprocess, sys
root, pkg, pkg_dir, out_path = sys.argv[1:5]
prefix = f"engine/{pkg}/"
raw = subprocess.check_output(["git", "-C", root, "status", "--porcelain"], text=True)
# TYPECHECK_SINCE=<commit>: also what was saved since then, for a check just before publishing.
since = os.environ.get("TYPECHECK_SINCE")
if since:
    done = subprocess.check_output(["git", "-C", root, "diff", "--name-only", since, "HEAD"], text=True)
    raw += "".join(f"M  {name}\n" for name in done.splitlines())
files = []
for line in raw.splitlines():
    if not line.strip(): continue
    path = line[3:].strip().split(" -> ")[-1]
    if not path.startswith(prefix): continue
    rel = path[len(prefix):]
    if not rel.endswith((".ts", ".tsx", ".mts", ".cts")): continue
    if rel.startswith("nish-lab/"): continue
    if os.path.isfile(os.path.join(pkg_dir, rel)):
        files.append("./" + rel)
# Always include ambient .d.ts files under src/ so Vite / asset types match full tsconfig.
src_dir = os.path.join(pkg_dir, "src")
if os.path.isdir(src_dir):
    for dp, _, fns in os.walk(src_dir):
        for fn in fns:
            if fn.endswith(".d.ts"):
                rel = os.path.relpath(os.path.join(dp, fn), pkg_dir)
                files.append("./" + rel)
files = sorted(set(files))
if not files:
    sys.exit(2)
cfg = {
    "extends": "./tsconfig.json",
    "include": [],
    "files": files,
}
with open(out_path, "w") as f:
    json.dump(cfg, f, indent=2)
print(f"typecheck: {pkg} (scoped {len(files)} changed+ambient files, full strictness)")
PY
  rc=$?
  if [ "$rc" -eq 2 ]; then
    echo "typecheck: $pkg (no changed TS files)"
    return 0
  elif [ "$rc" -ne 0 ]; then
    rm -f "$tmp_cfg"
    return "$rc"
  fi
  slug=$(printf '%s' "$pkg" | tr '/.' '__')
  info="$CACHE_DIR/${slug}_scoped.tsbuildinfo"
  GOMAXPROCS=1 GOGC=${GOGC:-75} "$ROOT/tools/nish/heavy.sh" sh -c '
    cd "$1" && shift
    exec "$@"
  ' _ "$dir" "$TSGO" $TSGO_PREFIX --noEmit --singleThreaded --incremental --tsBuildInfoFile "$info" -p "$tmp_cfg"
  code=$?
  rm -f "$tmp_cfg"
  return "$code"
}

if [ "$MODE" = "changed" ] || [ "$#" -eq 0 ]; then
  files=$(changed_files)
  for pkg in packages/contracts packages/shared packages/client-runtime apps/server apps/web; do
    if printf '%s\n' "$files" | grep -q "^engine/$pkg/src/.*\.tsx\?$"; then
      case "$pkg" in
        apps/server|apps/web) run_scoped "$pkg" ;;
        *) run_full "$pkg" ;;
      esac
    fi
  done
  exit 0
fi

for pkg in "$@"; do
  if [ "$MODE" = "scoped" ]; then
    run_scoped "$pkg"
  else
    run_full "$pkg"
  fi
done
