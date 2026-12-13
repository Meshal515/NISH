#!/bin/sh
# A clean alpine:3.24 with only the packages the app installs on the phone.
set -eu
# icu-data-full: the server decodes charsets (gb18030) that Alpine's small ICU set lacks.
apk add --no-cache nodejs icu-data-full git curl >/dev/null
mkdir -p /root/nish-engine
tar -xzf /out/nish-engine.tar.gz -C /root/nish-engine
cd /root

node /root/nish-engine/dist/bin.mjs serve --host 127.0.0.1 --port 3773 >/tmp/serve.log 2>&1 &
server=$!
i=0
until grep -q "Pairing URL" /tmp/serve.log; do
  i=$((i + 1))
  if [ "$i" -gt 90 ] || ! kill -0 "$server" 2>/dev/null; then
    cat /tmp/serve.log
    echo "FAIL: engine did not start"
    exit 1
  fi
  sleep 2
done
grep -vE "Token|token" /tmp/serve.log | tail -30

curl -fsS http://127.0.0.1:3773/ | grep -q 'id="root"'
echo "OK: web screen served"

node -e '
const pty = require("/root/nish-engine/node_modules/node-pty");
const term = pty.spawn("/bin/sh", ["-c", "echo nish-terminal"], {});
let out = "";
term.onData((data) => (out += data));
term.onExit(() => {
  if (!out.includes("nish-terminal")) process.exit(1);
  console.log("OK: terminal works");
  process.exit(0);
});
'

# The app asks a running engine for a fresh pairing link this way.
node /root/nish-engine/dist/bin.mjs pair >/tmp/pair.log 2>&1 || { cat /tmp/pair.log; exit 1; }
grep -q "/pair#token=" /tmp/pair.log
echo "OK: pairing link"
grep -ciE "error" /tmp/serve.log || true
grep -iE "error|warn" /tmp/serve.log | head -20 || true
kill "$server"
