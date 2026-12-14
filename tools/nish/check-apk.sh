#!/bin/bash
# The gate every NISH APK passes before it is published: will it install, and will it install OVER the one before?
#   check-apk.sh <apk> [--previous <apk>] [--package <id>] [--test-key]
# Checks the archive is whole and aligned, the signature verifies (v2, one signer), the signer is NISH's own key
# (tools/nish/release-cert.sha256; skipped with --test-key), the package id, minSdk, that the native code is arm64
# only and really arm64, and the versionCode is above every NISH ever published. With --previous: same package, same
# signer, a higher versionCode, i.e. exactly what Android's package manager requires to update in place.
# Exit 1 with the reasons when anything would fail. Needs ANDROID_HOME (build-tools), unzip and python3.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
apk=${1:?usage: check-apk.sh <apk> [--previous <apk>] [--package <id>] [--test-key]}
shift
prev="" pkg_want=app.nish.hub test_key=0
while [ $# -gt 0 ]; do
  case "$1" in
    --previous) prev=$2; shift 2 ;;
    --package) pkg_want=$2; shift 2 ;;
    --test-key) test_key=1; shift ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
bt=$(ls -d "${ANDROID_HOME:?ANDROID_HOME}"/build-tools/*/ | sort -V | tail -1)
FLOOR=438028 # the highest versionCode ever published (NISH Beta 1.0.28); see app/build.gradle.kts
fails=0
ok() { echo "PASS $*"; }
bad() { echo "FAIL $*"; fails=$((fails + 1)); }

badging() { "$bt/aapt2" dump badging "$1" 2>/dev/null; }
field() { sed -n "s/^package:.* $2='\([^']*\)'.*/\1/p" | head -1; }
# apksigner names the signer "Signer #1 certificate …" (older) or "V2 Signer: certificate …" / "V3.0 Signer: …" (newer)
cert() { "$bt/apksigner" verify --print-certs "$1" 2>/dev/null \
  | sed -n -E 's/^(Signer #1|V[0-9.]+ Signer:) certificate SHA-256 digest: *([0-9a-f]{64}).*/\2/p' | head -1; }

[ -s "$apk" ] || { echo "FAIL no file at $apk"; exit 1; }
if unzip -tq "$apk" > /dev/null 2>&1; then ok "archive is whole ($(stat -c %s "$apk") bytes)"; else bad "archive is damaged or cut short"; fi
if "$bt/zipalign" -c 4 "$apk" > /dev/null 2>&1; then ok "zip aligned"; else bad "not zip aligned"; fi

v=$("$bt/apksigner" verify --min-sdk-version 30 -v "$apk" 2>&1)
if echo "$v" | grep -q '^Verifies'; then ok "signature verifies"; else bad "signature does not verify: $(echo "$v" | grep -m3 -E 'ERROR|DOES NOT')"; fi
if echo "$v" | grep -q 'v2 scheme (APK Signature Scheme v2): true'; then ok "v2 signature"; else bad "no v2 signature (every NISH so far has one)"; fi
signers=$(echo "$v" | sed -n 's/^Number of signers: //p')
[ "$signers" = 1 ] && ok "one signer" || bad "signers: ${signers:-?} (want 1)"

digest=$(cert "$apk")
want=$(tr -d ' \n' < "$here/release-cert.sha256")
if [ "$test_key" = 1 ]; then
  [ "$digest" != "$want" ] && ok "test key (cannot update a real NISH, as intended)" || ok "signed with NISH's key"
elif [ "$digest" = "$want" ]; then
  ok "signed with NISH's key ${digest:0:16}…"
else
  bad "signed by ${digest:-nothing}, not NISH's key $want: it cannot install over NISH"
fi

b=$(badging "$apk")
pkg=$(echo "$b" | field "$apk" name)
code=$(echo "$b" | field "$apk" versionCode)
name=$(echo "$b" | field "$apk" versionName)
[ "$pkg" = "$pkg_want" ] && ok "package $pkg" || bad "package ${pkg:-?}, want $pkg_want"
if [ -n "$code" ] && [ "$code" -gt "$FLOOR" ] 2>/dev/null; then ok "versionCode $code ($name) above $FLOOR"; else bad "versionCode ${code:-?} not above $FLOOR"; fi
min=$(echo "$b" | sed -n "s/^minSdkVersion:'\([0-9]*\)'.*/\1/p")
[ "$min" = 30 ] && ok "minSdk 30" || bad "minSdk ${min:-?} (want 30)"
abis=$(echo "$b" | sed -n "s/^native-code: //p" | tr -d "'")
[ "$abis" = "arm64-v8a" ] && ok "native code: arm64-v8a only" || bad "native code: '${abis}' (want arm64-v8a only)"
# every .so really is 64-bit ARM (ELF machine 183), not a library of another processor under the arm64 folder
elf=$(python3 - "$apk" <<'EOF'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
libs = [n for n in z.namelist() if n.startswith("lib/") and n.endswith(".so")]
wrong = [n for n in libs if not n.startswith("lib/arm64-v8a/")
         or (lambda h: h[:4] != b"\x7fELF" or h[4] != 2 or int.from_bytes(h[18:20], "little") != 183)(z.open(n).read(20))]
print(len(libs), " ".join(wrong))
EOF
)
set -- $elf
if [ "${1:-0}" -gt 0 ] && [ $# -eq 1 ]; then ok "$1 native libraries, all 64-bit ARM"; else bad "native libraries: ${elf:-none}"; fi

if [ -n "$prev" ]; then
  pb=$(badging "$prev")
  ppkg=$(echo "$pb" | field "$prev" name)
  pcode=$(echo "$pb" | field "$prev" versionCode)
  pname=$(echo "$pb" | field "$prev" versionName)
  [ "$ppkg" = "$pkg" ] && ok "same package as $pname" || bad "package $pkg, previous $ppkg"
  pdigest=$(cert "$prev")
  if [ -n "$digest" ] && [ "$pdigest" = "$digest" ]; then ok "same signer as $pname"
  else bad "signer ${digest:-unreadable} differs from $pname's ${pdigest:-unreadable}: Android would refuse the update"; fi
  if [ "$code" -gt "$pcode" ] 2>/dev/null; then ok "versionCode $code > $pcode ($pname)"; else
    bad "versionCode $code is not above $pcode ($pname): Android would refuse it as a downgrade"; fi
fi

if [ "$fails" -gt 0 ]; then echo "check-apk: $fails problem(s) in $apk"; exit 1; fi
echo "check-apk: $apk can be published"
