#!/usr/bin/env bash
set -Eeuo pipefail
readonly APP_DIR=/opt/storybook
readonly ENV_FILE="$APP_DIR/.env"
readonly RELEASE_FILE="$APP_DIR/.deployed-release"
usage() { printf 'Usage: %s <full-40-character-commit-sha>\n' "$0" >&2; exit 2; }
[[ $# -eq 1 ]] || usage
sha="${1,,}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { printf 'Invalid release SHA.\n' >&2; exit 2; }

exec 9>/var/lock/storybook-deploy.lock
flock -n 9 || { printf 'Another StoryBook deployment is active.\n' >&2; exit 1; }
cd "$APP_DIR"
[[ -d .git ]] || { printf '%s must be the StoryBook monorepo.\n' "$APP_DIR" >&2; exit 1; }
[[ -f "$ENV_FILE" ]] || { printf '%s is missing.\n' "$ENV_FILE" >&2; exit 1; }
if [[ -n "$(git status --porcelain)" ]]; then
  printf 'StoryBook repository has uncommitted changes; deployment stopped.\n' >&2
  git status --short >&2
  exit 1
fi

previous_sha="$(git rev-parse HEAD)"
rollback_sha="$previous_sha"
# A no-op redeploy of the current SHA must not erase the last useful rollback.
if [[ "$previous_sha" == "$sha" && -f "$RELEASE_FILE" ]]; then
  recorded_previous="$(sed -n 's/^PREVIOUS_SHA=\([0-9a-f]\{40\}\)$/\1/p' "$RELEASE_FILE" | tail -n 1)"
  if [[ "$recorded_previous" =~ ^[0-9a-f]{40}$ && "$recorded_previous" != "$sha" ]]; then
    rollback_sha="$recorded_previous"
  fi
fi
git fetch --all --tags --prune
git cat-file -e "${sha}^{commit}" 2>/dev/null || { printf 'Commit not found: %s\n' "$sha" >&2; exit 1; }
git checkout --detach "$sha"
[[ "$(git rev-parse HEAD)" == "$sha" ]] || exit 1

cp "$ENV_FILE" "$ENV_FILE.pre-deploy"
chmod 600 "$ENV_FILE.pre-deploy"
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$sha/" "$ENV_FILE"
grep -q '^IMAGE_TAG=' "$ENV_FILE" || printf 'IMAGE_TAG=%s\n' "$sha" >>"$ENV_FILE"
frontend_port="$(sed -n 's/^FRONTEND_HOST_PORT=\([0-9][0-9]*\).*$/\1/p' "$ENV_FILE" | tail -n 1)"
backend_port="$(sed -n 's/^BACKEND_HOST_PORT=\([0-9][0-9]*\).*$/\1/p' "$ENV_FILE" | tail -n 1)"
frontend_port="${frontend_port:-3100}"; backend_port="${backend_port:-5100}"

docker compose --env-file "$ENV_FILE" -p storybook -f compose.yaml config --quiet
docker compose --env-file "$ENV_FILE" -p storybook -f compose.yaml build --pull frontend backend migrate
docker compose --env-file "$ENV_FILE" -p storybook -f compose.yaml up -d --remove-orphans
wait_for_http() {
  local url="$1" label="$2"
  for attempt in $(seq 1 18); do
    if curl --fail --silent "$url" >/dev/null 2>&1; then
      printf '%s health check passed.\n' "$label"
      return 0
    fi
    printf 'Waiting for %s (%s/18)...\n' "$label" "$attempt"
    sleep 5
  done
  printf '%s health check failed: %s\n' "$label" "$url" >&2
  return 1
}
wait_for_http "http://127.0.0.1:${backend_port}/api/health/ready" Backend
wait_for_http "http://127.0.0.1:${frontend_port}/login" Frontend

cat >"$RELEASE_FILE" <<EOF
DEPLOYED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
RELEASE_SHA=$sha
PREVIOUS_SHA=$rollback_sha
EOF
chmod 600 "$RELEASE_FILE"
docker compose --env-file "$ENV_FILE" -p storybook -f compose.yaml ps
printf 'StoryBook deployment healthy: %s\n' "$sha"
printf 'Rollback: cd %s && bash scripts/deploy-production.sh %s\n' "$APP_DIR" "$rollback_sha"
