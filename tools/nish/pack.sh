#!/bin/sh
# Puts the engine and the design skills into the APK's assets. Usage: tools/nish/pack.sh <engine-release-tag>
set -eu
cd "$(dirname "$0")/../.."
tag=$1
assets=app/src/main/assets
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gh release download "$tag" -R "${NISH_ENGINE_REPO:-Meshal515/t3code.}" -p nish-engine.tar.gz -D "$tmp"
mv "$tmp/nish-engine.tar.gz" "$assets/nish-engine.bin"
echo "$tag" > "$assets/nish/engine.version"
mkdir "$tmp/skills"
for d in skills/*/; do cp -R "${d%/}" "$tmp/skills/"; done
cp -R linux/android-app "$tmp/skills/android-app"
# the Android build skill comes from the Buddy base: point it at where NISH's agents work
sed -i -e 's#\$HOME/\.buddy/work/\.claude/skills/android-app#$HOME/.claude/skills/android-app#g' \
  -e 's#~/\.buddy/work/#/root/projects/#g' -e 's#/root/\.buddy/work/#/root/projects/#g' -e 's/Buddy/NISH/g' \
  "$tmp/skills/android-app/SKILL.md"
tar -C "$tmp/skills" -czf "$assets/nish-skills.bin" .
ls -l "$assets/nish-engine.bin" "$assets/nish-skills.bin"
