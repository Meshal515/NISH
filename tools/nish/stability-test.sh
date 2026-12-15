#!/bin/sh
# NISH's stability rules (NishPolicy) on a plain JVM: load levels, restart backoff, crash-loop protection, the process
# tree walk and orphan scan on this machine's real /proc, and the phone commands that are never run.
set -eu
here=$(cd "$(dirname "$0")/../.." && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
javac -d "$out" "$here/app/src/main/java/app/buddy/assistant/NishPolicy.java" "$here/tools/nish/StabilityTest.java" \
  "$here/app/src/main/java/app/buddy/assistant/DictatedText.java" "$here/tools/nish/DictatedTextTest.java" \
  "$here/app/src/main/java/app/buddy/assistant/DictationSession.java" "$here/tools/nish/DictationSessionTest.java"
java -cp "$out" app.buddy.assistant.StabilityTest
java -cp "$out" app.buddy.assistant.DictatedTextTest
java -cp "$out" app.buddy.assistant.DictationSessionTest
