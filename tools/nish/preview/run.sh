#!/bin/bash
# The real NISH web screen on this machine, branded as the phone gets it, for looking at a change before CI.
#   tools/nish/preview/run.sh            first time: installs, copies, brands, starts (prints the pairing URL)
#   tools/nish/preview/run.sh sync       after editing: copies the web sources again and re-brands (Vite reloads)
# The branding step (engine/nish/engine/brand.mjs) rewrites files in place, so it runs on a copy, never on the
# checkout. State lives in $HOME_DIR, not ~/.t3. Needs: vp (npm i -g vite-plus@1.10.0).
set -e
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
D=${NISH_PREVIEW_DIR:-/tmp/nish-preview}
HOME_DIR=${NISH_PREVIEW_HOME:-/tmp/nish-preview-home}
copy() {
  cd "$ROOT/engine"
  tar --exclude=node_modules --exclude=.git -cf - apps/web/src apps/web/index.html packages/client-runtime/src \
    packages/contracts/src nish | (cd "$D" && tar xf -)
  (cd "$D" && node nish/engine/brand.mjs > /dev/null)
}
if [ "${1:-}" = sync ]; then copy; echo "synced"; exit 0; fi
cd "$ROOT/engine" && vp install --filter=t3... --filter=@t3tools/web... --filter=@t3tools/scripts...
rm -rf "$D" && mkdir -p "$D"
tar --exclude=node_modules --exclude=.git -cf - . | (cd "$D" && tar xf -)
for nm in $(find . -name node_modules -type d -prune); do ln -sfn "$PWD/${nm#./}" "$D/${nm#./}"; done
(cd "$D" && node nish/engine/brand.mjs > /dev/null)
cd "$D" && T3CODE_HOME="$HOME_DIR" T3CODE_DEV_SEED=0 vp run dev
