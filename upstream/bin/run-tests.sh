#!/usr/bin/env bash
# Runs the engine's checks the same way on NISH as it is and on a candidate, and keeps every result as a file:
#   upstream/bin/run-tests.sh <engine dir> <out dir> [<simulator dir>]
# The simulator and its scenarios come from the robot's own copy, never from the code being measured.
# A step that fails still leaves its report: the comparison, not this script, decides what counts.
set -u
engine=$(cd "$1" && pwd); out=$(mkdir -p "$2" && cd "$2" && pwd); sim=${3:+$(cd "$3" && pwd)}
json() { node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({exit:Number(process.argv[2]),output:fs.readFileSync(process.argv[3],"utf8").slice(-200000)}))' "$@"; }

(cd "$engine/apps/server" && vp test run --reporter=default --reporter=json --outputFile.json="$out/server.json") > "$out/server.log" 2>&1
echo "server tests: exit $?"
(cd "$engine/apps/web" && vp test run --passWithNoTests --project unit --reporter=default --reporter=json --outputFile.json="$out/web.json") > "$out/web.log" 2>&1
echo "web tests: exit $?"
# The web app's catalogs only (NISH ships no other T3 client), through gt itself rather than T3's wrapper
# script, so the result does not depend on how that script words it.
(cd "$engine/apps/web" && node node_modules/gt/bin/main.js generate --check) > "$out/i18n.log" 2>&1; code=$?
json "$out/i18n.json" "$code" "$out/i18n.log"
echo "i18n: exit $code"
# The web app as it ships: its size, before branding touches anything.
(cd "$engine/apps/web" && vp run build) > "$out/web-build.log" 2>&1
code=$?
node -e '
  const fs = require("fs"), path = require("path"), zlib = require("zlib");
  const [dist, out, code] = process.argv.slice(1);
  const sizes = { exit: Number(code), js: 0, css: 0, jsGzip: 0, files: 0 };
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name); if (e.isDirectory()) walk(p);
    else if (/\.(js|mjs|css)$/.test(e.name)) { const b = fs.readFileSync(p); const k = e.name.endsWith(".css") ? "css" : "js"; sizes[k] += b.length; if (k === "js") sizes.jsGzip += zlib.gzipSync(b).length; sizes.files++; } } };
  walk(dist);
  fs.writeFileSync(out, JSON.stringify(sizes));
' "$engine/apps/web/dist" "$out/bundle.json" "$code"
echo "web build: exit $code"

# Last, because it rewrites the checkout: NISH's naming must still apply to this engine, or the build would fail.
brand_step() { (cd "$engine" && node nish/engine/brand.mjs) > "$out/brand.log" 2>&1; code=$?; json "$out/brand.json" "$code" "$out/brand.log"; echo "brand: exit $code"; }
if [ -n "$sim" ]; then
  (cd "$engine/apps/server" && NISH_AGENT_CONTEXT_OUT="$out/agent-context.json" \
    vp test run src/provider/AgentContextBudget.test.ts -t "consumption simulator") > "$out/context.log" 2>&1
  echo "agent context: exit $?"
  if [ -s "$out/agent-context.json" ]; then
    node "$sim/bin/simulate.mjs" --context "$out/agent-context.json" --repeat 2 --out "$out/sim" --root "${RUNNER_TEMP:-/tmp}/nish-sim" > "$out/sim.log" 2>&1
    echo "simulation: exit $?"
  fi
fi
brand_step
ls -la "$out"
