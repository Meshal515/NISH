#!/usr/bin/env bash
# Runs the engine's checks the same way on NISH as it is and on a candidate, and keeps every result as a file:
#   upstream/bin/run-tests.sh <engine dir> <out dir>
# A step that fails still leaves its report: the comparison, not this script, decides what counts.
set -u
engine=$(cd "$1" && pwd); out=$(mkdir -p "$2" && cd "$2" && pwd)
json() { node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({exit:Number(process.argv[2]),output:fs.readFileSync(process.argv[3],"utf8").slice(-200000)}))' "$@"; }

(cd "$engine/apps/server" && vp test run --reporter=default --reporter=json --outputFile.json="$out/server.json") > "$out/server.log" 2>&1
echo "server tests: exit $?"
(cd "$engine/apps/web" && vp test run --passWithNoTests --project unit --reporter=default --reporter=json --outputFile.json="$out/web.json") > "$out/web.log" 2>&1
echo "web tests: exit $?"
(cd "$engine" && node scripts/i18n-check.ts) > "$out/i18n.log" 2>&1; code=$?
json "$out/i18n.json" "$code" "$out/i18n.log"
echo "i18n: exit $code"
ls -la "$out"
