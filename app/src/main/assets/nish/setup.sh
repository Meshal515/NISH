#!/bin/sh
# Prepares NISH inside Alpine. Safe to run again: it starts over until it has finished once.
# Usage: setup.sh <version>. Expects engine.tar.gz and skills.tar.gz beside itself's parent.
set -u
VERSION=$1
NISH=/root/.nish
step() { echo "STEP $1"; }
fail() { echo "NISH_FAIL $1"; exit 1; }

step packages
apk update -q || fail packages
apk add -q nodejs npm icu-data-full git curl bash jq libgcc libstdc++ ripgrep ca-certificates \
  procps coreutils findutils util-linux-misc || fail packages

step engine
# Unpacked in place: Android has no hard links, proot fakes them with links that break if the folder moves.
# Nothing marks NISH installed until the end, so a half unpacked engine is simply unpacked again.
rm -rf /root/nish-engine
mkdir -p /root/nish-engine
tar -xzf "$NISH/engine.tar.gz" -C /root/nish-engine || fail engine

step skills
mkdir -p /root/.claude/skills /root/.agents /root/.gemini/config
tar -xzf "$NISH/skills.tar.gz" -C /root/.claude/skills || fail skills
[ -e /root/.agents/skills ] || ln -s /root/.claude/skills /root/.agents/skills
[ -e /root/.gemini/config/skills ] || ln -s /root/.claude/skills /root/.gemini/config/skills

step project
mkdir -p /root/projects/nish "$NISH/accounts" "$NISH/data/userdata"
[ -d /root/projects/nish/.git ] || git -C /root/projects/nish init -q || fail project

step settings
# The default Claude account also gets the phone tools and NISH's instructions.
[ -s "$NISH/data/userdata/settings.json" ] || jq -n \
  '{providerInstances:{claudeAgent:{driver:"claudeAgent", enabled:true,
     config:{launchArgs:"--mcp-config /root/.nish/phone.mcp.json --append-system-prompt-file /root/.nish/agent.md"}}}}' \
  > "$NISH/data/userdata/settings.json" || fail settings

step claude
if [ ! -x /root/.local/bin/claude ]; then
  curl -fsSL https://claude.ai/install.sh -o /tmp/claude-install.sh && bash /tmp/claude-install.sh || true
  [ -x /root/.local/bin/claude ] || echo "NISH_WARN claude"
fi

rm -f "$NISH/engine.tar.gz" "$NISH/skills.tar.gz"
echo "$VERSION" > "$NISH/installed"
echo NISH_SETUP_OK
