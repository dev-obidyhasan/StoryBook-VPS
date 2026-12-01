#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
: "${NEON_DATABASE_URL:?Set NEON_DATABASE_URL to the Neon direct (not pooled) connection string}"
backup_dir="${1:-/opt/storybook/backups}"
mkdir -p "$backup_dir"
backup_file="$backup_dir/neon-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --dbname="$NEON_DATABASE_URL" --format=custom --no-owner --no-acl --file="$backup_file"
pg_restore --list "$backup_file" >/dev/null
sha256sum "$backup_file" >"$backup_file.sha256"
printf 'Verified backup: %s\n' "$backup_file"
