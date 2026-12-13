#!/bin/sh
# Prints a one-time pairing link for the running engine.
node /root/nish-engine/dist/bin.mjs pair --base-dir /root/.nish/data 2>/dev/null |
  grep -o 'http://[^ ]*/pair#token=[^ ]*' | head -n 1
