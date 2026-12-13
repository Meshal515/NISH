#!/bin/sh
# Runs inside alpine:3.24 arm64, the same Linux the app ships: /stage in, /out/nish-engine.tar.gz out.
set -eu
apk add --no-cache nodejs nodejs-dev npm python3 make g++ linux-headers patch >/dev/null
node --version
cd /stage
export npm_config_nodedir=/usr ONNXRUNTIME_NODE_INSTALL=skip
npm install --omit=dev --no-audit --no-fund

# node-pty ships prebuilt binaries for other C libraries; build ours.
rm -rf node_modules/node-pty/prebuilds
(cd node_modules/node-pty && npx --yes node-gyp rebuild >/dev/null)

patch -s -p1 -d node_modules/@ff-labs/fff-node <patches/@ff-labs__fff-node@0.11.0.patch
patch -s -p1 -d node_modules/@cursor/sdk <patches/@cursor__sdk@1.5.5.patch
rm -rf patches package-lock.json

# Dictation cleanup ships no musl build, and source maps only help debugging: both only take space.
rm -rf node_modules/onnxruntime-node/bin
find dist node_modules -name '*.map' -delete

# The phone has no hard links (node-gyp leaves one for pty.node): make every file its own copy.
find . -type f -links +1 -exec sh -c 'for f; do cp -p "$f" "$f.copy" && mv "$f.copy" "$f"; done' sh {} +

du -sh . node_modules dist dist/*
du -sh node_modules/* node_modules/@*/* | sort -rh | head -15
tar -czf /out/nish-engine.tar.gz .
ls -lh /out/nish-engine.tar.gz
