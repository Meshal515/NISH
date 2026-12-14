#!/bin/sh
# Points every agent at the phone tools and gives it NISH's instructions. The app writes phone.token;
# this runs before the engine starts and after an account is added.
set -eu
NISH=/root/.nish
TOKEN=$(cat "$NISH/phone.token" 2>/dev/null || true)
URL=http://127.0.0.1:8765/mcp
umask 077

jq -n --arg url "$URL" --arg auth "Bearer $TOKEN" \
  '{mcpServers:{phone:{type:"http", url:$url, headers:{Authorization:$auth}, timeout:600000}}}' \
  > "$NISH/phone.mcp.json"

codex_home() {
  mkdir -p "$1"
  cp "$NISH/agent.md" "$1/AGENTS.md"
  touch "$1/config.toml"
  grep -q '^\[mcp_servers\.phone\]' "$1/config.toml" || cat >> "$1/config.toml" <<TOML

[mcp_servers.phone]
url = "$URL"
bearer_token_env_var = "NISH_PHONE_TOKEN"
default_tools_approval_mode = "approve"
tool_timeout_sec = 600
TOML
}

agy_home() {
  mkdir -p "$1/.gemini/config"
  cp "$NISH/agent.md" "$1/.gemini/GEMINI.md"
  jq -n --arg url "$URL" --arg auth "Bearer $TOKEN" \
    '{mcpServers:{phone:{url:$url, headers:{Authorization:$auth}, timeoutSeconds:600}}}' \
    > "$1/.gemini/config/mcp_config.json"
  [ -e "$1/.gemini/config/skills" ] || ln -s /root/.claude/skills "$1/.gemini/config/skills"
}

# A second Claude account has its own folder, so it needs the bundled skills linked in.
for dir in "$NISH"/accounts/claude-*; do
  [ -d "$dir" ] && [ ! -e "$dir/skills" ] && ln -s /root/.claude/skills "$dir/skills"
done

codex_home /root/.codex
agy_home /root
for dir in "$NISH"/accounts/codex-*; do [ -d "$dir" ] && codex_home "$dir"; done
for dir in "$NISH"/accounts/antigravity-*; do [ -d "$dir" ] && agy_home "$dir"; done
exit 0
