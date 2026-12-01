# Architecture audit and migration plan

Audit date: 2026-12-01. The source originally arrived as two repositories; production deployment is now designed as one monorepo containing both application directories. No VPS or Banizzo service was accessed.

## Current implementation

- Frontend: Next.js 16.1.6 App Router, React 19.2.3, TypeScript 5 and Tailwind 3. It builds with `next build` and runs with `next start`. Browser and server components call `NEXT_PUBLIC_API_URL`; the access token is held in memory and in an HTTP-only frontend cookie.
- Backend: Express 4.19.2 on Node/TypeScript, compiled by `tsc` and started with `node dist/server.js`. It exposes `/api/health` and `/api/v1/*`.
- Database: PostgreSQL through Prisma 6. The multi-file schema lives in `StoryBook-Lite-Backend/prisma/schema`; four migrations create users, templates/pages, orders, presets, settings and audit logs.
- Authentication: bcrypt credentials, short-lived JWT access tokens, refresh JWT in a Secure HTTP-only cookie, CORS credentials enabled. Production cookies currently use `SameSite=None` for the separate frontend/API hosts.
- Files: local or optional Cloudinary adapter. Local persistent paths contain uploads/generated assets/PDFs; order page images use a local temp tree and are removed after PDF generation. Signed local URLs were hard-coded to localhost; `PUBLIC_API_URL` now fixes this.
- PDF: synchronous in the API request using pdf-lib, native canvas, Sharp and committed Bengali fonts. The response contains a base64 PDF. There is no durable PDF record in the database.
- AI/queues: no AI SDK, provider endpoint, model/API-key configuration, Redis, BullMQ, queue processor, or worker source exists in this checkout. Comments mention AI and Redis, but no runtime implementation does. The old Dockerfile's nonexistent `workers` copy was invalid.
- CI/CD: no workflow was present. The workspace itself is not Git; frontend and backend are separate Git repositories on `main`.
- Existing Dockerfiles used Node 18 (unsupported by Next 16), the frontend copied a non-standalone build, backend referenced missing worker directories, and backend omitted required assets during build.

## Production design

`compose.yaml` creates only StoryBook-owned resources: frontend, backend, PostgreSQL and a one-shot Prisma migration container; `storybook_edge` and internal `storybook_database` networks; and named database/media volumes. Only frontend/backend bind to loopback. PostgreSQL is never published. Explicit `-p storybook` usage prevents accidental Compose project selection.

The reverse proxy remains host-owned and routes to `127.0.0.1:3100` and `127.0.0.1:5100`. This avoids joining any Banizzo network. Do not add Redis or a worker until the application contains a real queued job contract. Before adding one, define idempotency, persisted job state, retries, timeouts and frontend polling.

Resource limits cannot be selected honestly without the VPS audit. As a starting capacity rule, retain at least 1 GiB RAM and 20% CPU headroom above Banizzo's observed peak plus free disk for two database copies during migration. PostgreSQL should generally receive 512 MiB or more and the backend 1 GiB or more because native image/PDF processing can spike; these are planning floors, not limits applied by this change. Run one backend replica, measure a worst-case PDF with `docker stats`, then set Compose memory/CPU limits below the measured safe host headroom. Do not enable swap-heavy concurrency or multiple PDF workers on an unmeasured shared VPS.

## Migration sequence

1. Audit VPS resources and reverse proxy read-only; confirm ports 3100/5100 are free.
2. Clone the single StoryBook monorepo directly into `/opt/storybook` and create `.env`.
3. Back up Neon with a direct connection string and verify the archive.
4. Start only `postgres`, restore into the empty database, compare schema and row counts, then run `prisma migrate deploy`.
5. Build/start StoryBook and test through loopback before adding proxy routes.
6. Add new, isolated proxy site blocks and certificates; keep Vercel and Neon unchanged.
7. Run functional acceptance tests and observe logs/resources. Switch DNS only after acceptance.
8. Retain Neon and the prior Vercel deployment for rollback.

## Known production gap

Long PDF operations still occupy an HTTP request because that is the current product architecture. A reverse-proxy timeout can interrupt the client experience. This migration does not invent a queue or rewrite business logic; queued processing is a separate application change.
