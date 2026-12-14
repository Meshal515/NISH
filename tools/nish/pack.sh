#!/bin/sh
# Puts the engine and the design skills into the APK's assets. Usage: tools/nish/pack.sh <engine.tar.gz> <version>
set -eu
engine=$(realpath "$1") version=$2
cd "$(dirname "$0")/../.."
assets=app/src/main/assets
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$engine" "$assets/nish-engine.bin"
echo "$version" > "$assets/nish/engine.version"
mkdir "$tmp/skills"
for d in skills/*/; do cp -R "${d%/}" "$tmp/skills/"; done
cp -R linux/android-app "$tmp/skills/android-app"
# the Android build skill comes from the Buddy base: point it at where NISH's agents work
sed -i -e 's#\$HOME/\.buddy/work/\.claude/skills/android-app#$HOME/.claude/skills/android-app#g' \
  -e 's#~/\.buddy/work/#/root/projects/#g' -e 's#/root/\.buddy/work/#/root/projects/#g' -e 's/Buddy/NISH/g' \
  "$tmp/skills/android-app/SKILL.md"
tar -C "$tmp/skills" -czf "$assets/nish-skills.bin" .
ls -l "$assets/nish-engine.bin" "$assets/nish-skills.bin"
