# Docker and reverse proxy

## Service model

`frontend` and `backend` are reachable only on VPS loopback. `postgres` is reachable only on the internal `storybook_database` network. `migrate` is a one-shot container and uses Prisma's non-destructive production command. Volumes `storybook_postgres_data` and `storybook_media`, and networks `storybook_edge` and `storybook_database`, are explicitly StoryBook-owned.

The Compose file intentionally has no Redis or worker because the source contains neither. Log rotation prevents unbounded Docker JSON logs. Resource limits are intentionally not hard-coded before the VPS audit; on a small shared VPS, begin with one backend replica and observe peak PDF memory before setting limits.

## Nginx example

Create a new file such as `/etc/nginx/conf.d/storybook.conf`; do not edit or replace Banizzo blocks. Replace domains and ports, then run `nginx -t` before reload.

```nginx
server {
  listen 80;
  server_name storybook.banizzo.cloud;
  client_max_body_size 100m;
  proxy_read_timeout 300s;
  proxy_send_timeout 300s;
  location ^~ /api/ {
    proxy_pass http://127.0.0.1:5100;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  location / {
    proxy_pass http://127.0.0.1:3100;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Obtain certificates with the already-installed certificate tooling, then add HTTPS/redirection in the new blocks. Do not install a second proxy. Caddy equivalent:

```caddyfile
storybook.banizzo.cloud {
  request_body { max_size 100MB }
  @api path /api/*
  reverse_proxy @api 127.0.0.1:5100
  reverse_proxy 127.0.0.1:3100
}
```

Append only these sites, run `caddy validate`, and reload Caddy. The application has no WebSocket endpoint. Large synchronous PDFs need the extended HTTP timeout shown above.

## Backups and storage

Back up the database with `pg_dump` and the `storybook_media` volume independently. To inspect its mount without modifying it:

```bash
docker volume inspect storybook_media
docker volume inspect storybook_postgres_data
```

Temporary order images share the media volume so an in-progress operation survives container recreation; successful PDF generation removes them through application logic. Do not apply a broad filesystem cleanup job to the media volume.
