# Environment variables

The root `.env` is a VPS secret file (`chmod 600`) and must not be committed. `.env.example` is the canonical key list.

- Database: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`; `DATABASE_URL` uses host `postgres` and must contain a URL-encoded password.
- Public routing: all three values use `https://storybook.banizzo.cloud`; `NEXT_PUBLIC_API_URL` includes `/api/v1`. The reverse proxy sends `/api/*` to the backend and all other paths to the frontend.
- Auth: `JWT_SECRET` and `REFRESH_TOKEN_SECRET` must be different random values of at least 32 characters. Rotating them invalidates sessions. Expiry variables use JWT duration syntax.
- Storage: `STORAGE_ADAPTER=local` is the self-hosted default. Container paths are fixed by Compose. Cloudinary keys are server-only and optional.
- Validation/rate/PDF: upload size, minimum dimensions, rate windows/counts, signed URL expiry and PDF retention use the defaults shown in `.env.example`.
- Host ports: `FRONTEND_HOST_PORT` and `BACKEND_HOST_PORT` bind only to `127.0.0.1`. They are proxy upstreams, not public firewall ports.

The prior frontend `.env` contains `JWT_ACCESS_SECRET`, but no frontend source references it; it is intentionally absent. No AI-provider or Redis variables exist in the current source. Never add server API keys using a `NEXT_PUBLIC_` prefix.

After changing `NEXT_PUBLIC_API_URL`, rebuild the frontend. After other backend variable changes, recreate the backend. Validate interpolation with `docker compose -p storybook config` carefully because it prints resolved secrets; do not paste that output into tickets or logs.
