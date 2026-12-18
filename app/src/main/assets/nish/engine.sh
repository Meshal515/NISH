#!/bin/sh
# Runs the engine in the foreground; the app's service owns this process.
cd /root/projects/nish 2>/dev/null || cd /root
export T3CODE_TELEMETRY_ENABLED=false T3CODE_NO_BROWSER=true T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD=true
# Headless Chromium inside Android proot/Alpine runs as root without userns; use system musl Chromium without sandbox.
export T3CODE_SERVER_BROWSER_SANDBOX=0
# proot's root and Alpine's musl: Claude Code needs both of these.
export IS_SANDBOX=1 USE_BUILTIN_RIPGREP=0 DISABLE_AUTOUPDATER=1
# The app trusts only an engine that can prove it was started with this.
export NISH_READINESS_SECRET="$(cat /root/.nish/ready.key 2>/dev/null)"
# Claude's install can fail the first time (no network): keep trying while the engine runs.
if [ ! -x /root/.local/bin/claude ]; then
  (
    for i in 1 2 3 4 5 6; do
      curl -fsSL --connect-timeout 30 https://claude.ai/install.sh -o /tmp/claude-install.sh && timeout 900 bash /tmp/claude-install.sh
      [ -x /root/.local/bin/claude ] && break
      sleep 600
    done
  ) > /root/.nish/claude-install.log 2>&1 &
fi
sh /root/.nish/bin/phone.sh || true
export NISH_PHONE_TOKEN="$(cat /root/.nish/phone.token 2>/dev/null)"
# The app ends an engine left by an earlier process of its own by this pid (exec keeps it).
echo $$ > /root/.nish/engine.pid
# A ceiling for the engine's own JavaScript heap, from the phone's RAM (an eighth, 512 MB to 2 GB): a leak ends the
# engine, which the app restarts a few times with pauses, instead of growing until Android runs out of memory.
# Only the engine gets it: the agents it starts are not limited by it.
HEAP=$(awk '/MemTotal/ { m = int($2 / 1024 / 8); if (m < 512) m = 512; if (m > 2048) m = 2048; print m }' /proc/meminfo 2>/dev/null)
# This phone only, unless the user opened NISH to their own computers: the app then keeps the addresses that may be
# reached in this file (NishShare). --lan also refuses anything from outside a private network.
if [ -f /root/.nish/share ]; then
  export NISH_SHARE_FILE=/root/.nish/share
  set -- --lan
else
  set -- --host 127.0.0.1
fi
# Freedom: the person's own engine build when they applied one, else the official one (freedom.sh).
ENGINE="$(sh /root/.nish/bin/freedom.sh pick 2>/dev/null)"
[ -f "$ENGINE" ] || ENGINE=/root/nish-engine/dist/bin.mjs
exec node ${HEAP:+--max-old-space-size=$HEAP} "$ENGINE" serve "$@" --port 3773 --base-dir /root/.nish/data
