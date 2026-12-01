# Rollback

## Application release rollback

Every deployment records the release and previous monorepo SHA in `/opt/storybook/.deployed-release`. The normal rollback is:

```bash
cd /opt/storybook
bash scripts/rollback-production.sh
```

Prisma production migrations are forward-only. Never reset or automatically reverse a migration. If a release includes an incompatible database change, restore a pre-deploy database backup into a new StoryBook volume/database and point only StoryBook to it after verification.

## Cutover rollback to Vercel/Neon

Restore the previous DNS or proxy route, keep the VPS containers available for diagnosis, and verify the Vercel frontend/backend against Neon. This is safest before accepting writes on the VPS. If VPS writes occurred, pause writes and make an explicit reconciliation plan; do not overwrite Neon blindly.

Remove only the newly added StoryBook proxy file/lines and reload after successful proxy validation. Do not touch Banizzo configuration or certificates.

## Emergency isolation

To stop only StoryBook while retaining its data:

```bash
cd /opt/storybook
docker compose -p storybook stop frontend backend
```

Avoid `docker compose down -v`, global `docker compose down`, and all prune commands. Named volumes remain the recovery source.
