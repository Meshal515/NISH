#!/bin/sh
# Brings newer T3 Code into engine/, keeping NISH's own changes there.
# Usage: tools/nish/update-engine.sh [upstream branch, tag or commit]   (on a clean branch, not main)
# A clash shows as an ordinary merge conflict: fix it, commit, and let CI build before merging to main.
set -eu
cd "$(dirname "$0")/../.."
upstream=https://github.com/pingdotgg/t3code
ref=${1:-main}
# the commit engine/ was last taken from: git needs it at hand to work out what changed since
base=$(git log --grep='^git-subtree-dir: engine$' --format=%B -1 | sed -n 's/^git-subtree-split: //p')
test -n "$base"
git fetch --depth=1 "$upstream" "$base"
git fetch --depth=1 "$upstream" "$ref"
git subtree merge --prefix=engine --squash FETCH_HEAD -m "chore(engine): update T3 Code to $(git rev-parse --short FETCH_HEAD)"
