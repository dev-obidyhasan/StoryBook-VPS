#!/usr/bin/env bash
set -Eeuo pipefail
if [[ $# -ne 1 ]]; then printf 'Usage: %s /absolute/path/backup.dump\n' "$0" >&2; exit 2; fi
backup_file="$1"
[[ -f "$backup_file" ]] || { printf 'Backup not found: %s\n' "$backup_file" >&2; exit 2; }
cd /opt/storybook
docker compose -p storybook exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
# Restore only into a newly created, empty StoryBook database. This does not clean or drop objects.
docker compose -p storybook exec -T postgres sh -c \
  'pg_restore --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --no-owner --no-acl --exit-on-error' <"$backup_file"
