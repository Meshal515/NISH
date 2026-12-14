#!/bin/sh
# backup.sh pack                  a tar.gz of the user's work, on stdout
# backup.sh restore <file.tgz>    puts it back
# Sign-ins stay out: from the accounts only the session histories are taken, never the credential files, and the
# engine's secrets folder is not in the list.
set -eu
ROOT=${NISH_ROOT:-/root}
U=.nish/data/userdata
cd "$ROOT"

# everything under a folder, without installed packages (they can be downloaded again)
under() {
  if [ -d "$1" ] && [ ! -L "$1" ]; then
    find "$1" -name node_modules -prune -o \( -type f -o -type l -o -type d -empty \) -print
  fi
}

list() {
  for p in projects .nish/data/worktrees .nish/data/workflows "$U/attachments" "$U/themes" \
    .claude/projects .codex/sessions .nish/accounts/*/projects .nish/accounts/*/sessions \
    "$U"/providers/antigravity/*/antigravity-acp/conversations "$U"/providers/antigravity/*/antigravity-acp/brain; do
    under "$p"
  done
  for p in "$U"/statev2.sqlite* "$U/settings.json" "$U/keybindings.json" "$U/environment-id" "$U/nish-web.json" \
    .nish/accounts/*/history.jsonl; do
    if [ -f "$p" ] && [ ! -L "$p" ]; then echo "$p"; fi
  done
}

work=$(mktemp)
trap 'rm -f "$work"' EXIT

case ${1:-} in
  pack)
    list > "$work"
    [ -s "$work" ] || { echo "nothing to back up" >&2; exit 3; }
    tar -czf - -T "$work"
    ;;
  restore)
    tar -tzf "$2" > "$work"
    if grep -qE '(^/|(^|/)\.\.(/|$))' "$work"; then echo "bad path in the backup" >&2; exit 2; fi
    if grep -qvE '^(projects/|\.nish/data/(userdata/(statev2\.sqlite|settings\.json|keybindings\.json|environment-id|nish-web\.json|attachments/|themes/|providers/antigravity/[^/]+/antigravity-acp/(conversations|brain)/)|worktrees/|workflows/)|\.nish/accounts/[^/]+/(projects/|sessions/|history\.jsonl)|\.claude/projects/|\.codex/sessions/)' "$work"; then
      echo "unexpected file in the backup" >&2
      exit 2
    fi
    # the database is replaced as one set: a journal left from the old one would corrupt the restored one
    if grep -q "^$U/statev2\.sqlite$" "$work"; then
      rm -rf "$U/before-restore"
      mkdir -p "$U/before-restore"
      for p in "$U"/statev2.sqlite*; do
        if [ -f "$p" ]; then mv "$p" "$U/before-restore/"; fi
      done
    fi
    tar -xzf "$2" -C "$ROOT"
    ;;
  *) echo "usage: backup.sh pack | restore <file>" >&2; exit 64 ;;
esac
