#!/usr/bin/env bash
# Local isolated checks. Not an Android device or APK run.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
src="$repo/engine/apps/web/src/components"
node "$here/download-regression.mjs" "$src/files/useFileDownload.ts"
node "$here/preview-regression.mjs" "$src/files/FilePreviewPanel.tsx"
node "$here/media-regression.mjs" "$src/media/MediaActions.tsx"
node "$here/svg-download-regression.mjs" "$src/media/MediaActions.tsx" "$src/media/mediaContent.ts"
node "$here/download-bridge-bytes.mjs" "$repo"
PYTHONDONTWRITEBYTECODE=1 python3 "$here/test_android_product_download.py"
