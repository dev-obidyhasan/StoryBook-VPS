# StoryBook hosting guide: beginner-friendly A to Z

This guide deploys StoryBook beside Banizzo without sharing its Compose project, containers, networks, volumes, database, ports, configuration, or directory. Every StoryBook command starts in `/opt/storybook` and uses project name `storybook`.

## A. What you need

- One GitHub monorepo containing `StoryBook-Lite`, `StoryBook-Lite-Backend`, Compose, scripts, workflows and documentation.
- A Hostinger VPS with Docker Engine, the Docker Compose plugin, Git, curl and `flock`.
- One DNS name: `storybook.banizzo.cloud`.
- SSH access through a dedicated deployment user.
- Access to the existing Neon database and its direct connection URL.
- The existing reverse proxy identified as Nginx or Caddy. Do not install another proxy.

## B. Create DNS records

At the DNS provider create an `A` record for `storybook.banizzo.cloud` pointing to the VPS IPv4 address. Use a low TTL during migration. DNS does not start the application; it only sends visitors to the VPS.

## C. Inspect the VPS without changing it

```bash
docker ps
docker network ls
docker volume ls
sudo ss -ltnp
docker stats --no-stream
free -h
df -h
```

Confirm loopback ports 3100 and 5100 are unused. These checks do not restart anything. Never run `docker system prune`, a global Compose command, or anything from `/opt/banizzo`.

## D. Create the isolated directory

```bash
sudo mkdir -p /opt/storybook
sudo chown -R "$USER":"$USER" /opt/storybook
cd /opt/storybook
git clone YOUR_STORYBOOK_MONOREPO_URL.git /opt/storybook
```

The clone must contain both application directories plus `compose.yaml`, `.env.example`, `scripts/`, `.github/` and the documentation.

## E. Create production secrets

```bash
cd /opt/storybook
cp .env.example .env
chmod 600 .env
openssl rand -hex 32
openssl rand -hex 32
openssl rand -hex 24
```

Use the first two different values for JWT secrets and the third for PostgreSQL. Edit `.env` with `nano .env`. Set the real domains. If a database password contains URL punctuation, URL-encode it inside `DATABASE_URL`. Never commit `.env` or paste it into GitHub Actions.

Validate without starting containers:

```bash
docker compose --env-file .env -p storybook -f compose.yaml config --quiet
```

## F. Back up and restore Neon

Follow `DATABASE_MIGRATION.md`. In summary: use the direct Neon URL, create a verified custom-format dump, start only StoryBook PostgreSQL, restore into an empty database, run `prisma migrate deploy`, and compare tables, constraints, indexes, migrations and row counts. Keep Neon untouched after cutover until production is proven.

If you are using the supplied JSON files instead of a PostgreSQL dump, securely upload the untracked `data/` directory to `/opt/storybook/data`, run the documented dry run, then execute the one-shot `import-data` Compose service. Do not import `_prisma_migrations.json`.

## G. First application deployment

Choose full 40-character commits already tested by CI:

```bash
cd /opt/storybook
RELEASE_SHA=0123456789abcdef0123456789abcdef01234567
bash scripts/deploy-production.sh "$RELEASE_SHA"
```

The script refuses a dirty repository or invalid SHA, fetches the monorepo, checks out the detached commit, updates only StoryBook image tags, validates Compose, builds StoryBook, runs forward-only migrations, starts StoryBook, health-checks it, and writes `.deployed-release`.

## H. Configure the existing reverse proxy and HTTPS

First identify the proxy with `docker ps`, `systemctl status nginx`, and `systemctl status caddy`. Back up its configuration. Add new StoryBook site blocks using the examples in `DOCKER.md`; do not edit Banizzo blocks. Route frontend to `127.0.0.1:3100` and API to `127.0.0.1:5100`. Validate before reload:

```bash
sudo nginx -t && sudo systemctl reload nginx
# or
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

Use the proxy's existing certificate process. Verify HTTPS redirection, certificate names, CORS and Secure cookies in a browser.

## I. Configure GitHub Actions

The deployment controller is `StoryBookLite-Backend/.github/workflows/deploy-production.yml`. In that repository, create a protected GitHub Environment named `production`, optionally requiring reviewer approval. Add these environment secrets:

- `VPS_HOST`: VPS hostname or IP.
- `VPS_PORT`: SSH port, normally `22`.
- `VPS_USER`: dedicated deployment username.
- `VPS_SSH_PRIVATE_KEY`: private half of its deployment key.
- `VPS_HOST_KEY`: verified complete `known_hosts` line for the VPS.

Put the public deployment key in the VPS user's `~/.ssh/authorized_keys`. That user requires access to `/opt/storybook` and Docker, but should not have write permission to `/opt/banizzo`.

## J. Deploy from GitHub

1. Open the StoryBook monorepo on GitHub.
2. Open **Actions → Deploy StoryBook production → Run workflow**.
3. Paste the full tested monorepo SHA.
4. Start the workflow and approve the protected production job if configured.
5. Watch `Verify exact release` first, then `Deploy to Hostinger VPS`.

The workflow never deploys a moving branch. CI and the VPS both verify the supplied commits.

## K. Routine operations

```bash
cd /opt/storybook
docker compose --env-file .env -p storybook -f compose.yaml ps
docker compose --env-file .env -p storybook -f compose.yaml logs -f --tail=200
docker compose --env-file .env -p storybook -f compose.yaml restart backend
cat .deployed-release
```

Persistent database and media volumes survive container replacement. Do not use `down -v`.

## L. Roll back

```bash
cd /opt/storybook
bash scripts/rollback-production.sh
```

This redeploys the two previously recorded code SHAs. Database migrations are forward-only and are not automatically reversed. Read `ROLLBACK.md` before rolling back a release that changed the schema.

## M. Final production checklist

Verify login/refresh/logout, permissions, templates, uploads, order creation, Bengali PDF generation, file retrieval, container recreation persistence, database restart persistence, HTTPS, CORS, cookies, logs, CPU/RAM/disk and rollback. Finally run read-only checks showing Banizzo's original containers and public application remain healthy. Do not report migration complete until every applicable check has evidence.
