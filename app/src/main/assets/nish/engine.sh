#!/bin/sh
# Runs the engine in the foreground; the app's service owns this process.
cd /root/projects/nish 2>/dev/null || cd /root
export T3CODE_TELEMETRY_ENABLED=false T3CODE_NO_BROWSER=true T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD=true
# proot's root and Alpine's musl: Claude Code needs both of these.
export IS_SANDBOX=1 USE_BUILTIN_RIPGREP=0 DISABLE_AUTOUPDATER=1
sh /root/.nish/bin/phone.sh || true
export NISH_PHONE_TOKEN="$(cat /root/.nish/phone.token 2>/dev/null)"
exec node /root/nish-engine/dist/bin.mjs serve --host 127.0.0.1 --port 3773 --base-dir /root/.nish/data
