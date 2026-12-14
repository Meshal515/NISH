#!/bin/bash
# Installs one NISH, gives it user data, updates it in place with another (adb install -r, as a phone's installer
# does) and checks: what the package manager said, that it was an update and not a reinstall, and that every byte of
# the user's data is still there; then opens the new version and looks for crashes.
#   test-upgrade.sh <old.apk> <new.apk> <out-dir> [expect]
# NISH_UPGRADE_DROP_RELEASE=1: also takes Linux's etc/alpine-release away before the update, so the new version
# installs Linux again on its first start: the user's home must come through that too.
# expect: "success" (default), or the package manager's failure code the update should meet (e.g.
# INSTALL_FAILED_VERSION_DOWNGRADE): then only that is checked. Needs a running emulator with adb root (google_apis).
# Emulators and test phones only: it uninstalls the package first.
set -uo pipefail
old=$1 new=$2 out=$3 expect=${4:-success}
mkdir -p "$out"
bt=$(ls -d "${ANDROID_HOME:?}"/build-tools/*/ | sort -V | tail -1)
pkg=$("$bt/aapt2" dump badging "$old" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")
code() { "$bt/aapt2" dump badging "$1" | sed -n "s/^package:.* versionCode='\([^']*\)'.*/\1/p"; }
say() { echo "[upgrade] $*"; }
fail() { echo "FAIL upgrade: $*"; exit 1; }

[ -n "$(adb shell getprop ro.kernel.qemu)$(adb shell getprop ro.boot.qemu)" ] || [ "${NISH_TEST_DEVICE:-}" = 1 ] \
  || fail "not an emulator: refusing (set NISH_TEST_DEVICE=1 only for a spare test phone)"
adb root > /dev/null 2>&1; sleep 2; adb wait-for-device
adb shell settings put global hide_error_dialogs 1 > /dev/null 2>&1 || true
adb uninstall "$pkg" > /dev/null 2>&1 || true
say "old: $(basename "$old") ($(code "$old")), new: $(basename "$new") ($(code "$new")), package $pkg"
r=$(adb install "$old" 2>&1); echo "$r" | grep -q Success || fail "the old APK did not install: $r"

# the old version runs once, as on a phone (it makes its preferences and folders)
adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell am start -W -n "$pkg/app.buddy.assistant.NishActivity" > /dev/null 2>&1
sleep 15
adb shell am force-stop "$pkg"

# the user's data, one piece of each kind NISH keeps, where NISH keeps it
d=/data/data/$pkg l=/data/data/$pkg/files/linux/alpine
adb shell "mkdir -p $l/etc $l/root/.nish/data/userdata $l/root/.nish/accounts/claude-work $l/root/projects/demo/.git \
  $l/root/.claude/skills/my-skill $l/root/.codex $d/shared_prefs $d/databases"
adb shell "[ -e $l/etc/alpine-release ] || echo 3.24.2 > $l/etc/alpine-release"
adb shell "head -c 300000 /dev/urandom > $l/root/.nish/data/userdata/state.sqlite; head -c 8000 /dev/urandom > $l/root/.nish/data/userdata/state.sqlite-wal"
adb shell "echo '{\"providerInstances\":{\"claudeAgent\":{\"enabled\":true}}}' > $l/root/.nish/data/userdata/settings.json"
adb shell "echo secret-for-test > $l/root/.nish/accounts/claude-work/.credentials.json"
adb shell "echo '# demo' > $l/root/projects/demo/README.md; echo ref: refs/heads/main > $l/root/projects/demo/.git/HEAD"
adb shell "echo '---\nname: my-skill\n---' > $l/root/.claude/skills/my-skill/SKILL.md"
adb shell "printf '[mcp_servers.mine]\nurl = \"http://127.0.0.1:9\"\n' > $l/root/.codex/config.toml"
adb shell "printf '<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<map><string name=\"marker\">kept</string></map>\n' > $d/shared_prefs/upgrade_marker.xml"
adb shell "head -c 4096 /dev/urandom > $d/databases/upgrade-marker.db"
owner=$(adb shell stat -c %U "$d" | tr -d '\r')
adb shell "chown -R $owner:$owner $d/files $d/shared_prefs $d/databases; restorecon -R $d" > /dev/null 2>&1
drop=${NISH_UPGRADE_DROP_RELEASE:-0}
list="$l/root/.nish/data/userdata/state.sqlite $l/root/.nish/data/userdata/state.sqlite-wal \
$l/root/.nish/data/userdata/settings.json $l/root/.nish/accounts/claude-work/.credentials.json \
$l/root/projects/demo/README.md $l/root/projects/demo/.git/HEAD $l/root/.claude/skills/my-skill/SKILL.md \
$l/root/.codex/config.toml $d/shared_prefs/upgrade_marker.xml $d/databases/upgrade-marker.db"
adb shell "md5sum $list" | tr -d '\r' | sort > "$out/before.md5"
adb shell "cd $d && find . -path ./cache -prune -o -path ./code_cache -prune -o -type f -print | sort" | tr -d '\r' > "$out/before-files.txt"
# (the app's Linux uid is "userId=" up to Android 10 and "appId=" from 11; the owner of its data folder says it too)
info() {
  adb shell dumpsys package "$pkg" | tr -d '\r' | grep -E "^ +(userId|appId|firstInstallTime|lastUpdateTime|versionCode)=" \
    | sed 's/^ *//' | sed 's/ minSdk.*//' | sed 's/^userId=/appId=/'
  echo "dataOwner=$(adb shell stat -c %u "$d" | tr -d '\r')"
}
uid_of() { grep -oE "^appId=[0-9]+" "$1" | head -1; }
info > "$out/before-package.txt"

# the update, as the phone's installer does it: replace, keep the data
r=$(adb install -r "$new" 2>&1)
echo "$r" > "$out/package-manager.txt"
say "package manager said: $(echo "$r" | tr '\n' ' ')"
if [ "$expect" != success ]; then
  echo "$r" | grep -q "$expect" || fail "expected $expect, got: $r"
  # a refused update must leave the installed app and its data as they were
  adb shell "md5sum $list" | tr -d '\r' | sort | diff -q "$out/before.md5" - > /dev/null || fail "a refused update changed the data"
  echo "PASS refused as expected ($expect); the installed app and its data are untouched"
  exit 0
fi
echo "$r" | grep -q Success || fail "the update did not install: $r"

info > "$out/after-package.txt"
grep firstInstallTime "$out/before-package.txt" | diff -q - <(grep firstInstallTime "$out/after-package.txt") > /dev/null \
  || fail "firstInstallTime changed: it was installed anew, not updated"
[ -n "$(uid_of "$out/before-package.txt")" ] || fail "could not read the app's uid before the update"
[ "$(uid_of "$out/before-package.txt")" = "$(uid_of "$out/after-package.txt")" ] \
  || fail "the app's Linux user changed: its files would not be its own"
grep dataOwner "$out/before-package.txt" | diff -q - <(grep dataOwner "$out/after-package.txt") > /dev/null \
  || fail "the data folder's owner changed: its files would not be its own"
grep -q "versionCode=$(code "$new")" "$out/after-package.txt" || fail "the new versionCode is not the installed one"
adb shell "md5sum $list" | tr -d '\r' | sort > "$out/after-update.md5"
diff "$out/before.md5" "$out/after-update.md5" || fail "user data changed by the update itself"

# the new version opens on that data (its own start-up checks run: Linux, settings, migrations)
[ "$drop" = 1 ] && adb shell "rm -f $l/etc/alpine-release $l/bin/busybox" && say "alpine-release removed: the new version reinstalls Linux"
adb logcat -c
adb shell am start -W -n "$pkg/app.buddy.assistant.NishActivity" > /dev/null 2>&1
sleep 25
if [ "$drop" = 1 ]; then
  for i in $(seq 1 30); do adb shell "[ -e $l/etc/alpine-release ]" && break; sleep 5; done
  adb shell "[ -e $l/etc/alpine-release ]" || fail "Linux was not installed again (no network in the emulator?)"
  sleep 5
  say "Linux installed again; kept folders left: $(adb shell ls $d/files/linux | tr -d '\r' | tr '\n' ' ')"
fi
adb logcat -d > "$out/logcat.txt"
if grep -A20 'FATAL EXCEPTION' "$out/logcat.txt" | grep -q "$pkg"; then grep -A30 'FATAL EXCEPTION' "$out/logcat.txt"; fail "the new version crashed"; fi
adb shell am force-stop "$pkg"
adb shell "md5sum $list" | tr -d '\r' | sort > "$out/after-start.md5"
# only the engine's own database may change once it runs; nothing here runs it (x86 emulator), so nothing may
diff "$out/before.md5" "$out/after-start.md5" || fail "user data changed when the new version started"
adb shell "cd $d && find . -path ./cache -prune -o -path ./code_cache -prune -o -type f -print | sort" | tr -d '\r' > "$out/after-files.txt"
gone=$(comm -23 "$out/before-files.txt" "$out/after-files.txt")
[ -z "$gone" ] || fail "files gone after the update: $gone"
echo "PASS updated in place: $(grep versionCode "$out/before-package.txt") → $(grep versionCode "$out/after-package.txt"), same install, all user data kept"
