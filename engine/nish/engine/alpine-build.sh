#!/bin/sh
# Runs inside alpine:3.24 arm64, the same Linux the app ships: /stage in, /out/nish-engine.tar.gz out.
# Freedom runs it on the phone itself for a person's build whose packages differ: sh alpine-build.sh <stage> ""
# (an empty out leaves the engine in place, unpacked).
set -eu
stage="${1:-/stage}"
out="${2-/out}"
apk add --no-cache nodejs nodejs-dev npm python3 make g++ linux-headers patch >/dev/null
node --version
cd "$stage"
export npm_config_nodedir=/usr ONNXRUNTIME_NODE_INSTALL=skip
npm install --omit=dev --no-audit --no-fund

# node-pty ships prebuilt binaries for other C libraries; build ours.
rm -rf node_modules/node-pty/prebuilds
(cd node_modules/node-pty && npx --yes node-gyp rebuild >/dev/null)

# Every patch whose package is installed at exactly the patched version, as pnpm applies them
# (patches/<name with / as __ or %2F>@<version>.patch).
for file in patches/*.patch; do
  spec=$(basename "$file" .patch)
  version=${spec##*@}
  name=$(printf %s "${spec%@*}" | sed 's|__|/|; s|%2F|/|')
  [ -f "node_modules/$name/package.json" ] || continue
  [ "$(node -p "require('./node_modules/$name/package.json').version")" = "$version" ] || continue
  patch -s -p1 -d "node_modules/$name" <"$file"
done
rm -rf patches package-lock.json

# Dictation cleanup ships no musl build, and source maps only help debugging: both only take space.
rm -rf node_modules/onnxruntime-node/bin
find dist node_modules -name '*.map' -delete

# The phone has no hard links (node-gyp leaves one for pty.node): make every file its own copy.
find . -type f -links +1 -exec sh -c 'for f; do cp -p "$f" "$f.copy" && mv "$f.copy" "$f"; done' sh {} +

du -sh . node_modules dist dist/*
du -sh node_modules/* node_modules/@*/* | sort -rh | head -15
[ -n "$out" ] || exit 0
tar -czf "$out/nish-engine.tar.gz" .
ls -lh "$out/nish-engine.tar.gz"
