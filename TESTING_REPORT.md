# Testing report

Date: 2026-12-01

## Repository-level verification

Passed locally: Next.js production build; backend TypeScript production build; Prisma schema validation; SHA-deployment shell syntax; and `docker compose --env-file .env.example -p storybook config --quiet`. Docker image builds were not run because the local Docker Desktop daemon was unavailable (the client and Compose plugin were present). No claim is made that VPS, HTTPS, Neon restore, DNS, real login, uploads, PDF output, persistence, or Banizzo were tested: this environment has no VPS access or production credentials.

## Required production evidence

Record pass/fail, timestamp and operator for: container health; database/migration status and source/target counts; frontend HTTPS; backend readiness HTTPS; login/refresh/logout; authorization; template CRUD; JPEG/PNG upload and rejected invalid file; complete order workflow; Bengali PDF content and retrieval; media after backend recreation; database after PostgreSQL restart; CORS from the real frontend; secure cookie behavior; proxy upload size/timeouts; rollback rehearsal; peak CPU/RAM/disk during PDF generation; and read-only confirmation that every pre-existing Banizzo container remains running with unchanged configuration.

AI generation, background-job retry, and durable job restart cannot be tested because those implementations are absent from this repository.
