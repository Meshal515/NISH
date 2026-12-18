#!/bin/sh
# Runs freedom-trial.mjs in Alpine 3.24, the phone's Linux: tools/nish/freedom-trial.sh <commit on the official repo>
set -e
here="$(cd "$(dirname "$0")/../.." && pwd)"
commit="${1:?a commit the official repository has}"
proxy=""
[ -n "$HTTPS_PROXY" ] && proxy="-e HTTPS_PROXY=$HTTPS_PROXY -e HTTP_PROXY=$HTTPS_PROXY"
ca=""
[ -n "$NISH_TRIAL_CA" ] && ca="-v $NISH_TRIAL_CA:/etc/ssl/certs/ca-certificates.crt:ro -e NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt"
# shellcheck disable=SC2086
docker run --rm --network host $proxy $ca -v "$here:/checkout:ro" alpine:3.24 sh -c \
  "apk add -q nodejs npm git >/dev/null && node /checkout/tools/nish/freedom-trial.mjs /checkout $commit"
