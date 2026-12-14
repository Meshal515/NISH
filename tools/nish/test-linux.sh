#!/bin/bash
# Runs the very scripts the phone runs, in the same Alpine (arm64) under proot. Needs an arm64 Linux host.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=${1:-/tmp/nish-linux}
root=$work/alpine
rm -rf "$work"
mkdir -p "$root" "$work/shots"
curl -fsSL -o "$work/alpine.tar.gz" https://dl-cdn.alpinelinux.org/alpine/v3.24/releases/aarch64/alpine-minirootfs-3.24.2-aarch64.tar.gz
echo "9bf70a7f18ea44094cbb5f70c58f9af129c8214745743db0e68e5502cc2ce773  $work/alpine.tar.gz" | sha256sum -c
tar -xzf "$work/alpine.tar.gz" -C "$root"
printf 'nameserver 1.1.1.1\nnameserver 8.8.8.8\n' > "$root/etc/resolv.conf"
n=$root/root/.nish
a=app/src/main/assets
mkdir -p "$n/bin"
cp "$a"/nish/*.sh "$n/bin/"
cp "$a/nish/agent.md" "$n/"
cp "$a/nish-engine.bin" "$n/engine.tar.gz"
cp "$a/nish-skills.bin" "$n/skills.tar.gz"
printf test-token > "$n/phone.token"
printf test-ready-secret > "$n/ready.key"

# the same proot (built from the submodule the app ships), switches and environment as Linux.command()
PROOT=${PROOT:-$PWD/third_party/proot/src/proot}
# (no 32-bit loader, as native/build.sh)
[ -x "$PROOT" ] || make -C third_party/proot/src -j4 proot HAS_LOADER_32BIT= > "$work/proot-build.log" 2>&1 \
  || { tail -30 "$work/proot-build.log"; exit 1; }
in_linux() {
  PROOT_NO_SECCOMP=1 "$PROOT" --kill-on-exit --link2symlink -0 -r "$root" -b /dev -b /proc -b /sys -w /root \
    /usr/bin/env -i HOME=/root LANG=C.UTF-8 TERM=xterm-256color \
    PATH=/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin "$@"
}
check() { echo "::group::$1"; }
done_() { echo "::endgroup::"; echo "PASS $1"; }

check setup
in_linux /bin/sh /root/.nish/bin/setup.sh test 2>&1 | tee "$work/setup.log"
grep -q '^NISH_SETUP_OK' "$work/setup.log"
if grep -q '^NISH_WARN' "$work/setup.log"; then echo "setup warned"; exit 1; fi
test -f "$root/root/.claude/skills/android-app/SKILL.md"
test -f "$root/root/.claude/skills/impeccable/SKILL.md"
done_ setup

check update
# an update of the app with the same engine: nothing to download, nothing to unpack
cp "$a/nish-skills.bin" "$n/skills.tar.gz"
in_linux /bin/sh /root/.nish/bin/setup.sh 2-test 2>&1 | tee "$work/update.log"
grep -q '^NISH_SETUP_OK' "$work/update.log"
if grep -qE '^STEP (packages|engine)' "$work/update.log"; then echo "an update reinstalled"; exit 1; fi
done_ update

check claude
in_linux claude --version
done_ claude

check accounts
for spec in "claude claude-1 Claude-work" "codex codex-1 Codex-work"; do
  # shellcheck disable=SC2086
  set -- $spec
  in_linux /bin/sh /root/.nish/bin/account.sh "$1" "$2" "$3" 2>&1 | tee "$work/account-$1.log"
  grep -q NISH_ACCOUNT_OK "$work/account-$1.log"
done
in_linux codex --version
jq -e '.providerInstances | has("claudeAgent") and has("claude-1") and has("codex-1")' "$root/root/.nish/data/userdata/settings.json"
# codex itself must accept the config NISH writes, and see the phone tools in it
in_linux /usr/bin/env CODEX_HOME=/root/.nish/accounts/codex-1 NISH_PHONE_TOKEN=test-token codex mcp list | tee "$work/codex-mcp.log"
grep -q phone "$work/codex-mcp.log"
done_ accounts

check engine
in_linux /bin/sh /root/.nish/bin/engine.sh > "$work/engine.log" 2>&1 &
engine=$!
trap 'kill $engine 2>/dev/null || true' EXIT
for _ in $(seq 90); do curl -fs -o /dev/null http://127.0.0.1:3773/ && break; sleep 2; done
curl -fs -o /dev/null http://127.0.0.1:3773/ || { cat "$work/engine.log"; exit 1; }
done_ engine

check identity
# the app only trusts an engine that answers its challenge with the secret it was started with
got=$(curl -fs 'http://127.0.0.1:3773/.well-known/t3/desktop-readiness?challenge=abc123')
want=$(printf 't3-desktop-readiness:abc123' | openssl dgst -sha256 -hmac test-ready-secret | awk '{print $NF}')
[ "$got" = "$want" ] || { echo "no proof: $got"; exit 1; }
done_ identity

check pairing
link=$(in_linux /bin/sh /root/.nish/bin/pair.sh)
case $link in http://*/pair#token=*) ;; *) echo "no pairing link"; cat "$work/engine.log"; exit 1 ;; esac
link="http://127.0.0.1:3773/pair#${link#*#}"
done_ pairing

check screen
python3 tools/nish/shot.py "$link" "$work/shots"
done_ screen

check antigravity
# reported, not fatal: its installer is Google's and may not run on this Linux
if in_linux /bin/sh /root/.nish/bin/account.sh antigravity antigravity-1 AG > "$work/account-agy.log" 2>&1 \
  && grep -q NISH_ACCOUNT_OK "$work/account-agy.log" && in_linux /root/.local/bin/agy --version; then
  echo "ANTIGRAVITY ok"
else
  echo "ANTIGRAVITY failed"; tail -30 "$work/account-agy.log"; in_linux /root/.local/bin/agy --version 2>&1 | head -5 || true
fi
echo "::endgroup::"
