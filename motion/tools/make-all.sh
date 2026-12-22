#!/bin/sh
# sh tools/make-all.sh : the whole film, in the order each scene needs the one before it
set -e; cd "$(dirname "$0")/.."
[ -f cache/voice/00449.png ] || node tools/shoot-page.mjs voice
[ -f cache/ten/look/22.jpg ] || node tools/shoot-ten.mjs queue study write design repo code desk bots look
[ -f cache/shapes/design/hands-3.json ] || node tools/shoot-shapes.mjs
[ -d cache/clips/slow/7 ] || node tools/slow.mjs
node tools/gather.mjs; node tools/joint.mjs
node tools/render.mjs films/voice out/voice.mp4
node tools/render.mjs films/higgsfield out/higgsfield.mp4
node tools/render.mjs films/shapes out/shapes.mp4
node tools/render.mjs films/finale out/finale.mp4
node tools/join.mjs out/FREEDOM.mp4 out/voice.mp4 out/higgsfield.mp4 out/shapes.mp4 out/finale.mp4
