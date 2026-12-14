#!/bin/bash
# Every update case that matters, one after the other on the running emulator (see nish-upgrade-check.yml).
#   upgrade-matrix.sh <apk-dir> <out-dir>
# Each line: old → new, and what Android must say. A summary table goes to <out-dir>/summary.md.
set -uo pipefail
a=$1 out=$2
mkdir -p "$out"
here=$(dirname "$0")
fails=0
echo "| from | to | expected | package manager said | result |" > "$out/summary.md"
echo "|---|---|---|---|---|" >> "$out/summary.md"
case_() {
  local name=$1 old=$2 new=$3 expect=$4
  echo "::group::$name"
  NISH_UPGRADE_DROP_RELEASE=${DROP:-0} bash "$here/test-upgrade.sh" "$a/$old" "$a/$new" "$out/$name" "$expect" 2>&1 | tee "$out/$name.log"
  local rc=${PIPESTATUS[0]}
  local said
  said=$(tr '\n' ' ' < "$out/$name/package-manager.txt" 2>/dev/null | sed 's/Performing Streamed Install //; s/|/\\|/g' | cut -c1-160)
  echo "| $old | $new${DROP:+ (Linux reinstalled)} | $expect | ${said:-?} | $([ "$rc" = 0 ] && echo PASS || echo FAIL) |" >> "$out/summary.md"
  [ "$rc" = 0 ] || fails=$((fails + 1))
  echo "::endgroup::"
}
adb wait-for-device
case_ main-11-to-12       nish-1.0.11.apk          nish-1.0.12.apk           success
case_ branch15-to-12      nish-1.0.15.apk          nish-1.0.12.apk           INSTALL_FAILED_VERSION_DOWNGRADE
case_ beta-24-to-28       beta-1.0.24.apk          beta-1.0.28.apk           success
case_ beta-27-to-28       beta-1.0.27.apk          beta-1.0.28.apk           success
case_ other-key           nish-1.0.12.apk          nish-1.0.12-otherkey.apk  INSTALL_FAILED_UPDATE_INCOMPATIBLE
case_ cut-download        nish-1.0.11.apk          nish-1.0.12-cut.apk       Failure
case_ main-12-to-branch   nish-1.0.12.apk          branch.apk                success
case_ branch15-to-branch  nish-1.0.15.apk          branch.apk                success
DROP=1 case_ main-12-to-branch-relinux nish-1.0.12.apk branch.apk            success
cat "$out/summary.md"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$out/summary.md" >> "$GITHUB_STEP_SUMMARY"
exit $((fails > 0))
