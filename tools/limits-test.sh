#!/usr/bin/env bash
# Auto (issue #32) on a computer: the limit recogniser against the helper's fixtures (limit_* are limits, error_* are
# not), and the switch against two stub services (429, then "ok") so no agent's quota is spent.
#   tools/limits-test.sh     needs a JDK (javac and java, 8 or newer, with jdk.httpserver)
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
src=app/src/main/java/app/buddy/assistant
javac -encoding UTF-8 -d "$out" "$src/Limits.java" "$src/AutoPlan.java" tools/LimitsTest.java "$src/WordsLook.java" tools/AutoSwitchTest.java "app/src/main/java/app/buddy/assistant/Quick.java" tools/WordsLookTest.java tools/QuickTest.java
java -cp "$out" app.buddy.assistant.LimitsTest linux/test/fixtures
java -cp "$out" app.buddy.assistant.AutoSwitchTest
java -cp "$out" app.buddy.assistant.WordsLookTest
java -cp "$out" app.buddy.assistant.QuickTest
