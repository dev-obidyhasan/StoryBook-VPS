#!/usr/bin/env bash
set -Eeuo pipefail
printf '%s\n' '--- CPU ---'; nproc; lscpu | sed -n '1,15p'
printf '%s\n' '--- MEMORY ---'; free -h
printf '%s\n' '--- DISK ---'; df -h / /var/lib/docker 2>/dev/null || df -h /
printf '%s\n' '--- DOCKER USAGE (read-only) ---'; docker stats --no-stream
printf '%s\n' '--- STORYBOOK PORT AVAILABILITY ---'; ss -ltnp | grep -E ':(3100|5100)[[:space:]]' || true
printf '%s\n' 'No changes were made.'
