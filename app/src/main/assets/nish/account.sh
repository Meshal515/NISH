#!/bin/sh
# account.sh <claude|codex|antigravity> <id> <display name>
# Installs the agent if needed and writes the account into the engine's settings, which the engine reloads.
set -eu
KIND=$1 ID=$2 NAME=$3
NISH=/root/.nish
HOME_DIR=$NISH/accounts/$ID
SETTINGS=$NISH/data/userdata/settings.json
export PATH=/root/.local/bin:$PATH
mkdir -p "$HOME_DIR" "$NISH/data/userdata"
[ -s "$SETTINGS" ] || echo '{}' > "$SETTINGS"

case $KIND in
  claude)
    [ -x /root/.local/bin/claude ] ||
      { curl -fsSL --connect-timeout 30 https://claude.ai/install.sh -o /tmp/claude-install.sh && bash /tmp/claude-install.sh; } || true
    [ -x /root/.local/bin/claude ] || { echo "Claude Code did not install. Check the connection and try again."; exit 1; }
    ENTRY=$(jq -n --arg name "$NAME" --arg home "$HOME_DIR" \
      '{driver:"claudeAgent", displayName:$name, enabled:true,
        config:{homePath:$home, launchArgs:"--mcp-config /root/.nish/phone.mcp.json --append-system-prompt-file /root/.nish/agent.md"}}') ;;
  codex)
    command -v codex >/dev/null 2>&1 || npm install -g @openai/codex || true
    command -v codex >/dev/null 2>&1 || { echo "Codex did not install. Check the connection and try again."; exit 1; }
    ENTRY=$(jq -n --arg name "$NAME" --arg home "$HOME_DIR" \
      '{driver:"codex", displayName:$name, enabled:true, config:{homePath:$home}}') ;;
  antigravity)
    [ -x /root/.local/bin/agy ] ||
      { curl -fsSL --connect-timeout 30 https://antigravity.google/cli/install.sh -o /tmp/agy-install.sh && bash /tmp/agy-install.sh; } || true
    [ -x /root/.local/bin/agy ] || { echo "Antigravity did not install. Check the connection and try again."; exit 1; }
    ENTRY=$(jq -n --arg name "$NAME" --arg home "$HOME_DIR" \
      '{driver:"antigravity", displayName:$name, enabled:true,
        environment:[{name:"HOME", value:$home, sensitive:false}]}') ;;
  *) echo "unknown agent: $KIND" >&2; exit 1 ;;
esac

jq --arg id "$ID" --argjson entry "$ENTRY" '.providerInstances[$id] = $entry' "$SETTINGS" > "$SETTINGS.new"
mv "$SETTINGS.new" "$SETTINGS"
sh "$NISH/bin/phone.sh"
echo NISH_ACCOUNT_OK
