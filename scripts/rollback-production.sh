#!/usr/bin/env bash
set -Eeuo pipefail
readonly release_file=/opt/storybook/.deployed-release
[[ -f "$release_file" ]] || { printf 'No release record exists: %s\n' "$release_file" >&2; exit 1; }
# This file is generated exclusively by deploy.sh from validated hexadecimal SHAs.
# shellcheck disable=SC1090
source "$release_file"
[[ "${PREVIOUS_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || exit 1
exec /opt/storybook/scripts/deploy-production.sh "$PREVIOUS_SHA"
