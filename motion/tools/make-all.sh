#!/bin/sh
# sh tools/make-all.sh : the whole film, in the order each scene needs the one before it
set -e; cd "$(dirname "$0")/.."
node tools/render.mjs films/studio out/studio2.mp4
node tools/render.mjs films/higgsfield out/higgsfield.mp4
node tools/shoot-ten.mjs film; node tools/gather.mjs
node tools/render.mjs films/finale out/finale.mp4
node tools/join.mjs out/FREEDOM.mp4 out/studio2.mp4 out/higgsfield.mp4 out/finale.mp4
