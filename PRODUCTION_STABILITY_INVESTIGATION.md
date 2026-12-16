# Production Stability Investigation

Investigation branch: `codex/browser-vps-stability-fixes`  
Baseline commit: `ec71510c202ec08bc07822205019b3fc5c510574`

## Executive summary

The current source confirms two browser-side object-URL lifecycle defects and a missing cancellation path for long-running generation requests. These can retain browser-managed image resources and allow obsolete uploads/PDF requests to continue after navigation. The fixes are implemented locally in this branch.

The repository also confirms synchronous, memory-intensive PDF generation, in-memory Multer uploads, base64 PDF transport, and temporary-file cleanup after successful generation. These remain backend/VPS risks, but no production VPS telemetry was available in this workspace, so shared-host contention and OOM cannot be classified as confirmed.

Production was not accessed, changed, restarted, rebuilt, or deployed.

## Confirmed source findings

### F-01 — `PhotoUpload` object URL leak

- File: `StoryBook-Lite/src/components/shared/PhotoUpload.tsx`
- Previous behavior: each accepted replacement created a new URL; clear and unmount did not revoke it.
- Impact: browser/native image memory could grow during repeated photo replacement.
- Fix: retain the active URL in a ref; revoke before replacement, on clear, and on unmount.
- Confidence: Confirmed code defect; runtime impact remains unmeasured.

### F-02 — render-time object URL creation

- File: `StoryBook-Lite/src/components/module/Orders/PrintEnhancementPanel.tsx`
- Previous behavior: `URL.createObjectURL(previewFile)` ran in JSX render without revocation.
- Impact: repeated enhancement-panel renders could create unreleased blob URLs.
- Fix: create one URL in an effect keyed by `previewFile`, revoke it in the effect cleanup, and render the stable URL.
- Confidence: Confirmed code defect; runtime impact remains unmeasured.

### F-03 — obsolete generation requests were not cancellable

- Files: `xhr-fetch.ts`, `orders.service.ts`, `templates.service.ts`, `OrderImagesPage.tsx`, `TemplateDetailPage.tsx`
- Previous behavior: XHR and PDF fetch calls had no `AbortSignal`; navigation could leave uploads or PDF requests running.
- Fix: add `AbortSignal` support to the XHR adapter and generation services; abort active generation work during component unmount; suppress expected abort errors.
- Impact: reduces client-side network activity and prevents obsolete browser requests from continuing unnecessarily.
- Limitation: aborting the browser request does not guarantee that already-started server-side PDF work stops. Server cancellation requires a separate backend design and production approval.

## Remaining strong risks

### F-04 — PDF memory amplification

`StoryBook-Lite-Backend/src/app/modules/pdf/pdf.service.ts` retains page buffers, image buffers, composed PDFs, and the final PDF in memory. The controllers then serialize the final PDF as base64 JSON. The frontend decodes that base64 into a second binary representation and Blob.

This is a credible backend and browser memory spike risk. No production RSS, container memory, request concurrency, or PDF-size measurements were available.

### F-05 — in-memory multipart uploads

`StoryBook-Lite-Backend/src/app/modules/orders/orders.routes.ts` uses Multer memory storage with 20 MB per image and up to 200 files for the legacy generation route. Concurrent requests can multiply memory use. This must be measured before changing limits or storage behavior.

### F-06 — temporary image cleanup is not an orphan sweeper

Stored order images are cleaned after successful PDF generation through fire-and-forget cleanup. Failures, abandoned workflows, process termination, and request timeouts can leave temporary files. No scheduled cleanup implementation was found. Do not add an automatic production deletion job without an explicit retention policy and approval.

### F-07 — no production resource evidence

No VPS credentials, host address, production logs, Docker runtime output, container metrics, kernel logs, PostgreSQL metrics, or disk measurements were available in the workspace. Therefore the following are unverified:

- VPS RAM or swap exhaustion
- kernel OOM events
- container restarts
- StoryBook versus other-application resource usage
- peak PDF CPU/RSS
- media-volume growth
- reverse-proxy timeouts

## Changes implemented

- Added reliable object URL lifecycle management to `PhotoUpload`.
- Moved enhancement-panel original-preview URL creation out of render and added cleanup.
- Added abort support to the XHR fetch adapter.
- Added cancellation propagation to order image uploads and order PDF generation.
- Added cancellation propagation to template PDF generation.
- Added unmount cancellation for both generation pages.
- Ignored expected `AbortError` results in generation UI.

No backend behavior, database schema, deployment configuration, environment variable, production file, or production service was changed.

## Verification performed

- `git diff --check`: passed.
- Frontend `npm run build`: passed, including TypeScript checking and Next.js production compilation.
- Backend `npm run build`: passed.
- Frontend `npm run lint`: could not run because the installed ESLint 9 requires an `eslint.config.*` file, which the existing frontend project does not contain.
- Backend `npm run lint`: failed on a pre-existing `prefer-const` error in `src/app/middlewares/globalErrorHandler.ts`; the changed files did not introduce that error.
- No production workload, stress test, deployment, restart, or infrastructure mutation was performed.

No automated test framework was present for these components, so browser-level URL and unmount behavior still needs manual verification in a non-production environment.

## Recommended next verification

In a staging/local environment, repeat photo replacement and enhancement-slider workflows while recording Chrome Performance Monitor, heap snapshots, tab memory, and Network requests. Start a PDF generation and navigate away to verify the request is aborted client-side. Separately measure backend RSS and container memory for representative page counts and image sizes under controlled, non-production concurrency.

## Production approval required

The following actions require explicit approval and must not be performed automatically:

1. Read-only SSH/VPS inspection using an approved host and credential path.
2. Production deployment of this branch.
3. Any reverse-proxy, Docker, memory-limit, storage-cleanup, database, or environment-variable change.
4. Any production cleanup of orphaned temporary files.

## Rollback

The implementation is on branch `codex/browser-vps-stability-fixes`. Reverting the implementation commit restores the prior source behavior. No production deployment occurred, so production rollback is not applicable. The exact implementation commit is reported with the final handoff.
