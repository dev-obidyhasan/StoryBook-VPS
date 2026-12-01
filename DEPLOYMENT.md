# StoryBook VPS deployment

These instructions affect only `/opt/storybook` and Compose project `storybook`. Never run them from `/opt/banizzo`, never omit `-p storybook` in automation, and never use Docker-wide prune commands.

## 1. Read-only preflight

On the VPS, record current state before changing anything:

```bash
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Status}}'
docker network ls
docker volume ls
sudo ss -ltnp
sudo nginx -T > /tmp/nginx-before-storybook.txt 2>&1  # if nginx exists
sudo caddy adapt --config /etc/caddy/Caddyfile > /tmp/caddy-before-storybook.json 2>&1  # if Caddy exists
bash /opt/storybook/scripts/vps-audit.sh
```

Do not alter Banizzo based on this inspection. If 3100 or 5100 is occupied, choose unused loopback ports in StoryBook `.env` and use those in the new proxy blocks.

## 2. Directory and configuration

Expected layout:

```text
/opt/storybook/
  compose.yaml
  .env
  scripts/
  StoryBook-Lite/
  StoryBook-Lite-Backend/
  backups/
```

Clone the single StoryBook monorepo directly as `/opt/storybook`. It contains both application directories and the deployment bundle. Then:

```bash
cd /opt/storybook
cp .env.example .env
chmod 600 .env
mkdir -p backups
chmod 700 backups scripts/*.sh
```

Set real domains, unique random secrets and a URL-encoded database password in both `POSTGRES_PASSWORD` and `DATABASE_URL`. Validate without starting anything:

```bash
docker compose -p storybook config --quiet
```

## 3. Database migration and first start

Follow `DATABASE_MIGRATION.md`. After the restored database is verified:

```bash
cd /opt/storybook
docker compose -p storybook up -d --build
docker compose -p storybook ps
curl -fsS http://127.0.0.1:5100/api/health/ready
curl -fsS http://127.0.0.1:3100/login >/dev/null
```

Then add the isolated reverse-proxy configuration from `DOCKER.md`, validate/reload only that proxy, and test HTTPS before changing DNS or retiring Vercel.

## 4. Operations

```bash
cd /opt/storybook
docker compose -p storybook ps
docker compose -p storybook logs -f --tail=200
docker compose -p storybook logs -f backend
docker compose -p storybook restart backend
docker compose -p storybook restart frontend
docker compose -p storybook run --rm migrate
docker compose -p storybook up -d --build frontend backend
```

Do not run `down -v`; it deletes data volumes. For a release, supply the full tested monorepo SHA: `bash scripts/deploy-production.sh RELEASE_SHA`.

## 5. Acceptance and cutover

Test login/refresh/logout, template CRUD and image upload, order creation, all-page upload, Bengali PDF generation/download, invalid-file rejection, and access controls. Recreate the backend (`docker compose -p storybook up -d --force-recreate backend`) and confirm media still exists. Confirm database row counts after a PostgreSQL restart. Inspect container health and `docker stats --no-stream` during a large PDF.

Finally verify Banizzo only through read-only checks (`docker ps` and its public health URL). A successful local build is not proof of VPS deployment; record actual HTTPS test results during cutover.

## 6. GitHub Actions

The monorepo contains CI and the manual deployment controller under `.github/workflows`. Configure its protected `production` environment with `VPS_HOST`, `VPS_PORT`, `VPS_USER`, `VPS_SSH_PRIVATE_KEY`, and a pinned `VPS_HOST_KEY` from `ssh-keyscan` verified out of band. The restricted deploy user needs access only to `/opt/storybook` and Docker; it must not have write access to `/opt/banizzo`.

Manual dispatch accepts one tested 40-character monorepo SHA. CI checks out and builds that exact revision before the protected deployment job connects to the VPS. The VPS acquires `/var/lock/storybook-deploy.lock`, checks out the detached commit, builds only SHA-tagged StoryBook images, runs safe Prisma migrations, updates only project `storybook`, and tests loopback health. Dirty repositories, invalid commits, failed CI, or concurrent deployments fail closed.
