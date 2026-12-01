/**
 * LogoStamper — places a brand logo on a PDF page (pdf-lib).
 *
 * Purpose:
 *   Stamp the storybook brand logo onto a given PDF page, anchored to the
 *   bottom-right corner with a configurable margin. The logo's aspect ratio
 *   is always preserved (no distortion), and the rendered size is capped to
 *   a fraction of the page width so it never dominates the page.
 *
 * Design notes:
 *   - The logo bytes are read once from disk and cached for the lifetime of
 *     the process (same caching strategy as FontRegistry for fonts).
 *   - The logo is embedded per-document because pdf-lib image objects are
 *     bound to a specific PDFDocument instance.
 *   - The stamp is resilient: if the logo file is missing or unreadable, the
 *     caller's PDF generation still succeeds — we only log a warning. A
 *     missing brand asset must never break storybook generation.
 *   - The logo path is resolved relative to the backend project root (where
 *     package.json lives), so it works identically for `src` (ts-node-dev) and
 *     `dist` (compiled) runs.
 */
import { PDFDocument, PDFPage, PDFImage } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import { createLogger } from '../../utils/logger';

const logger = createLogger('logo-stamper');

// ─── Logo file location ───────────────────────────────────────────
// Resolved relative to the backend project root (where package.json lives),
// mirroring the resolution strategy used by FontRegistry for font files.
const PROJECT_ROOT = ((): string => {
  // __dirname at runtime:
  //   - src run:  .../storybook-backend/src/services/pdf
  //   - dist run: .../storybook-backend/dist/services/pdf
  // Walk up until we find package.json.
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  // Fallback: assume cwd is the project root.
  return process.cwd();
})();

const LOGO_PATH = path.join(PROJECT_ROOT, 'assets', 'logo', 'logo.png');

// ─── Layout defaults ──────────────────────────────────────────────
/**
 * Margin (in PDF points) between the logo and the right / bottom page edges.
 * 1 inch = 72 points, so 24pt ≈ 0.33 inch — a comfortable print-safe margin.
 *
 * IMPORTANT: This single value is intentionally reused for BOTH the right
 * inset and the bottom inset so the logo's right padding and bottom padding
 * are exactly equal, giving consistent spacing from both edges. Do not split
 * this into separate right/bottom constants without keeping them equal.
 */
const DEFAULT_LOGO_MARGIN_PT = 35;
/**
 * Maximum logo width as a fraction of the page width. Keeps the logo from
 * visually dominating the last page regardless of page dimensions.
 *
 * Reduced slightly (from 0.18 → 0.15) to make the last-page logo a touch
 * smaller. Both width and height fractions are scaled by the same factor
 * (~0.833) so the binding dimension is unchanged and the logo's aspect
 * ratio is preserved exactly.
 */
const DEFAULT_LOGO_MAX_WIDTH_FRACTION = 0.15;
/**
 * Maximum logo height as a fraction of the page height. Prevents the logo
 * from colliding with the text overlay band on short/wide pages.
 *
 * Reduced slightly (from 0.12 → 0.10) in step with the width fraction so the
 * logo shrinks uniformly and its aspect ratio stays intact.
 */
const DEFAULT_LOGO_MAX_HEIGHT_FRACTION = 0.1;

// ─── Logo byte cache (read once, reused across documents) ────────
let logoBytes: Buffer | null = null;
let logoBytesLoaded = false;

/**
 * Lazily read the logo file from disk and cache the raw bytes.
 * Returns null if the file is missing or unreadable (resilient fallback).
 */
const ensureLogoBytesLoaded = (): Buffer | null => {
  if (logoBytesLoaded) return logoBytes;
  logoBytesLoaded = true;

  try {
    if (fs.existsSync(LOGO_PATH)) {
      logoBytes = fs.readFileSync(LOGO_PATH);
      logger.info('Loaded brand logo.', {
        event: 'LOGO_LOADED',
        path: LOGO_PATH,
        sizeBytes: logoBytes.length,
      });
    } else {
      logger.warn(
        'Brand logo file not found. Last-page logo will be skipped. ' + `Expected at: ${LOGO_PATH}`,
        { event: 'LOGO_FILE_MISSING' },
      );
    }
  } catch (err) {
    logoBytes = null;
    logger.error('Failed to load brand logo file.', {
      event: 'LOGO_LOAD_FAILED',
      error: err instanceof Error ? err.message : err,
    });
  }

  return logoBytes;
};

export interface StampLogoOptions {
  /** Margin (PDF points) from the right and bottom page edges. */
  marginPt?: number;
  /** Max logo width as a fraction of page width (0–1). */
  maxWidthFraction?: number;
  /** Max logo height as a fraction of page height (0–1). */
  maxHeightFraction?: number;
}

export class LogoStamper {
  /**
   * Stamp the brand logo onto the bottom-right corner of a PDF page.
   *
   * The logo's aspect ratio is always preserved. The rendered size is the
   * largest that fits within (maxWidthFraction * pageWidth) by
   * (maxHeightFraction * pageHeight), then offset inward by `marginPt`.
   *
   * This is a no-op (with a warning log) if the logo file is unavailable,
   * so PDF generation never fails because of a missing brand asset.
   *
   * @param doc  - The PDFDocument the page belongs to (image is embedded here).
   * @param page - The PDFPage to stamp (typically the last page of the book).
   * @param options - Optional layout overrides.
   */
  static async stampLogo(
    doc: PDFDocument,
    page: PDFPage,
    options: StampLogoOptions = {},
  ): Promise<void> {
    const bytes = ensureLogoBytesLoaded();
    if (!bytes) {
      // Resilient: missing logo must not break PDF generation.
      return;
    }

    try {
      const logoImage = await LogoStamper.embedLogo(doc, bytes);

      const { width: pageWidth, height: pageHeight } = page.getSize();

      const margin = options.marginPt ?? DEFAULT_LOGO_MARGIN_PT;
      const maxWidthFraction = options.maxWidthFraction ?? DEFAULT_LOGO_MAX_WIDTH_FRACTION;
      const maxHeightFraction = options.maxHeightFraction ?? DEFAULT_LOGO_MAX_HEIGHT_FRACTION;

      // Intrinsic (unscaled) logo dimensions in PDF points.
      const intrinsicW = logoImage.width;
      const intrinsicH = logoImage.height;
      const aspect = intrinsicW / Math.max(intrinsicH, 1);

      // Available area for the logo, inset by the margin on the right/bottom.
      const maxW = Math.max(pageWidth * maxWidthFraction, 1);
      const maxH = Math.max(pageHeight * maxHeightFraction, 1);

      // Scale to fit within the available area while preserving aspect ratio.
      const scaleByWidth = maxW / intrinsicW;
      const scaleByHeight = maxH / intrinsicH;
      const scale = Math.min(scaleByWidth, scaleByHeight, 1);

      const drawW = intrinsicW * scale;
      const drawH = intrinsicH * scale;

      // Anchor to bottom-right, with 20 additional points of right inset.
      // Keep the configured bottom margin unchanged.
      const x = pageWidth - drawW - margin - 20;
      const y = margin;

      page.drawImage(logoImage, {
        x,
        y,
        width: drawW,
        height: drawH,
      });

      logger.debug('Brand logo stamped on page.', {
        event: 'LOGO_STAMPED',
        pageWidth,
        pageHeight,
        drawW,
        drawH,
        x,
        y,
        margin,
        aspect,
      });
    } catch (err) {
      // Resilient: a stamping failure must not abort PDF generation.
      logger.warn('Failed to stamp brand logo — continuing without logo.', {
        event: 'LOGO_STAMP_FAILED',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Embed the cached logo bytes into a PDFDocument.
   * Detects format from the magic bytes (PNG / JPEG) so the same helper works
   * regardless of the on-disk logo format.
   */
  private static async embedLogo(doc: PDFDocument, bytes: Buffer): Promise<PDFImage> {
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    const isPng =
      bytes.length > 7 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    // JPEG magic bytes: FF D8 FF
    const isJpeg = bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

    if (isPng) return doc.embedPng(bytes);
    if (isJpeg) return doc.embedJpg(bytes);

    // Default assumption for the bundled asset (logo.png).
    return doc.embedPng(bytes);
  }
}
