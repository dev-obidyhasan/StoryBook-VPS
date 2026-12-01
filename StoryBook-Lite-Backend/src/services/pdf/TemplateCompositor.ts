/**
 * TemplateCompositor
 * Full-bleed storybook page composition (PDF-LIB).
 * SRD Section 21.2 — PDF Template Page Structure
 * SRD Section 21.3 — Print Specifications
 *
 * CRITICAL: All PDF pages must be true full-bleed with ZERO margins.
 * This requires explicitly setting CropBox, BleedBox, TrimBox, and MediaBox
 * to identical values. Without this, PDF viewers may add display margins.
 */
import { PDFDocument, PDFPage, PDFFont, rgb, PDFImage, BlendMode } from 'pdf-lib';
import sharp from 'sharp';
import { ImageZone, TextZone } from '../../app/types';

import { createLogger } from '../../utils/logger';
import {
  registerFontkit,
  embedFontForText,
  normalizeText,
  containsBengali,
  wantsBalooDa2,
  wantsLiAdorNoirrit,
} from './FontRegistry';
import { rasterizeText } from './TextRasterizer';

const logger = createLogger('template-compositor');

const DEFAULT_TEXT_PADDING_X = 40;
const DEFAULT_TEXT_PADDING_Y = 16;
/** JPEG quality for embedded page backgrounds — maximum quality for print. */
const PDF_IMAGE_JPEG_QUALITY = 100;

/**
 * Cover-crop illustration at its native pixel resolution (CSS object-fit: cover).
 *
 * RESOLUTION PRESERVATION:
 *   Previous logic resized images to a fixed 300-DPI pixel target (e.g. 2550×3300
 *   for letter). That downscaled high-resolution uploads (e.g. 6000×4000) and
 *   discarded pixels permanently — changing DPI metadata does not restore them.
 *
 *   This implementation only center-crops to the page aspect ratio at the
 *   source image's native resolution. No downscaling is applied. Images larger
 *   than the page retain their full pixel count; smaller images are never upscaled.
 *
 *   Example — 6000×4000 source on 8.5×11 portrait page (aspect ≈ 0.773):
 *     crop → ~3091×4000 px (center strip), embedded at full page size in PDF.
 *
 * IMAGE QUALITY PRESERVATION:
 *   Output codec matches input codec. PNG stays lossless; JPEG re-encodes at
 *   quality 100 only when EXIF rotation or cropping is required.
 */

// ─── Color helper: "#RRGGBB" → {r, g, b} normalized 0-1 ──────────
const hexToRgb = (hex: string): { r: number; g: number; b: number } => {
  const clean = hex.replace('#', '');
  const bigint = parseInt(clean, 16);
  return {
    r: ((bigint >> 16) & 255) / 255,
    g: ((bigint >> 8) & 255) / 255,
    b: (bigint & 255) / 255,
  };
};

/** Template zones use top-left origin; PDF-LIB uses bottom-left origin. */
const toPageY = (pageHeight: number, y: number, height: number): number => {
  return pageHeight - y - height;
};

const isFullBleedZone = (zone: ImageZone, pageWidth: number, pageHeight: number): boolean => {
  return zone.x <= 0 && zone.y <= 0 && zone.width >= pageWidth && zone.height >= pageHeight;
};

/**
 * Detect the image format of a buffer from its magic (signature) bytes.
 * Used to preserve the source codec during PDF embedding so illustrations
 * are not unnecessarily re-encoded (which would reduce print quality).
 *
 *   PNG  → 89 50 4E 47 0D 0A 1A 0A
 *   JPEG → FF D8 FF
 */
const detectImageFormat = (buf: Buffer): 'png' | 'jpeg' | 'unknown' => {
  if (buf.length > 7 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'png';
  }
  if (buf.length > 2 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  return 'unknown';
};

/**
 * Set all PDF page boxes (MediaBox, CropBox, BleedBox, TrimBox) to identical values.
 * This ensures ZERO margins in all PDF viewers and print workflows.
 * Without explicit CropBox/BleedBox/TrimBox, viewers may add display margins.
 */
const setZeroMarginBoxes = (page: PDFPage, width: number, height: number): void => {
  // MediaBox defines the overall page boundaries (already set by addPage)
  page.setMediaBox(0, 0, width, height);
  // CropBox defines the visible area — must match MediaBox for zero margins
  page.setCropBox(0, 0, width, height);
  // BleedBox defines the bleed area for print — must match for full-bleed
  page.setBleedBox(0, 0, width, height);
  // TrimBox defines the final trimmed size — must match for no trimming
  page.setTrimBox(0, 0, width, height);
};

export class TemplateCompositor {
  /**
   * Center-crop illustration to page aspect ratio at native pixel resolution.
   * Applies EXIF auto-rotation only — never downscales high-resolution sources.
   */
  static async fitImageToPageCover(
    imageBuffer: Buffer,
    pageWidth: number,
    pageHeight: number,
  ): Promise<Buffer> {
    const pageAspect = pageWidth / pageHeight;

    const metadata = await sharp(imageBuffer).rotate().metadata();
    const srcW = metadata.width ?? 0;
    const srcH = metadata.height ?? 0;

    if (srcW === 0 || srcH === 0) {
      throw new Error('Invalid image dimensions');
    }

    const srcAspect = srcW / srcH;

    let extractWidth = srcW;
    let extractHeight = srcH;
    let left = 0;
    let top = 0;

    if (srcAspect > pageAspect) {
      // Source is wider than the page — crop horizontal margins (cover fit).
      extractWidth = Math.round(srcH * pageAspect);
      left = Math.floor((srcW - extractWidth) / 2);
    } else if (srcAspect < pageAspect) {
      // Source is taller than the page — crop vertical margins (cover fit).
      extractHeight = Math.round(srcW / pageAspect);
      top = Math.floor((srcH - extractHeight) / 2);
    }

    logger.debug('Cover-cropping image at native resolution.', {
      event: 'FIT_IMAGE_CROP',
      pageWidthPts: pageWidth,
      pageHeightPts: pageHeight,
      sourceWidthPx: srcW,
      sourceHeightPx: srcH,
      extractWidthPx: extractWidth,
      extractHeightPx: extractHeight,
      extractLeft: left,
      extractTop: top,
    });

    // IMPORTANT — preserve ICC color profile from the source image.
    // Sharp strips all metadata (including ICC profiles) by default. For images
    // captured with Display P3 (iPhones) or Adobe RGB cameras, stripping the ICC
    // profile causes the PDF viewer to render under incorrect color assumptions,
    // producing a darker/duller appearance. .withMetadata() writes the ICC profile
    // into the JPEG APP2 markers; pdf-lib embeds JPEG as raw bytes (DCTDecode),
    // so the profile is physically present in the PDF stream and respected by
    // compliant viewers (Chrome, Firefox, Adobe Reader).
    const pipeline = sharp(imageBuffer)
      .rotate()
      .extract({ left, top, width: extractWidth, height: extractHeight })
      .withMetadata(); // Preserve ICC color profile — prevents brightness/color shift in PDF

    const format = detectImageFormat(imageBuffer);
    if (format === 'png') {
      return pipeline.png({ compressionLevel: 6 }).toBuffer();
    }

    return pipeline.jpeg({ quality: PDF_IMAGE_JPEG_QUALITY, mozjpeg: true }).toBuffer();
  }

  static async loadLayoutFile(layoutBuffer: Buffer, mimeType: string): Promise<PDFDocument> {
    if (mimeType === 'image/png' || mimeType === 'image/jpeg') {
      const doc = await PDFDocument.create();
      // Register fontkit so custom Unicode (Bengali) fonts can be embedded
      // when text is later injected into this document.
      await registerFontkit(doc);
      let image: PDFImage;
      if (mimeType === 'image/png') {
        image = await doc.embedPng(layoutBuffer);
      } else {
        image = await doc.embedJpg(layoutBuffer);
      }
      const { width, height } = image.scale(1);
      const page = doc.addPage([width, height]);

      // CRITICAL: Set all page boxes for zero margins
      setZeroMarginBoxes(page, width, height);

      page.drawImage(image, { x: 0, y: 0, width, height });
      return doc;
    }

    // For existing PDFs, ensure all pages have zero-margin boxes
    const doc = await PDFDocument.load(layoutBuffer);
    // Register fontkit for any subsequent text injection (Bengali support).
    await registerFontkit(doc);
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      setZeroMarginBoxes(page, width, height);
    }
    return doc;
  }

  /**
   * Draw illustration as a full-bleed background (zero margin, cover fit).
   */
  static async drawFullBleedBackground(
    doc: PDFDocument,
    page: PDFPage,
    imageBuffer: Buffer,
    pageWidth: number,
    pageHeight: number,
  ): Promise<void> {
    const fitted = await TemplateCompositor.fitImageToPageCover(imageBuffer, pageWidth, pageHeight);

    // Embed using the fitted buffer's actual codec so PNG illustrations stay
    // lossless and JPEG photos stay JPEG. This preserves the original image
    // quality/resolution for printing instead of forcing a lossy re-encode.
    const pdfImage =
      detectImageFormat(fitted) === 'png' ? await doc.embedPng(fitted) : await doc.embedJpg(fitted);

    page.drawImage(pdfImage, {
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
    });

    logger.debug('Full-bleed background drawn.', {
      event: 'FULL_BLEED_DRAWN',
      pageWidth,
      pageHeight,
    });
  }

  /**
   * Embed illustration into a zone. Full-page zones use cover fit; partial zones stretch to zone bounds.
   */
  static async embedImage(
    doc: PDFDocument,
    page: PDFPage,
    imageBuffer: Buffer,
    zone: ImageZone,
    imageMimeType: string = 'image/png',
  ): Promise<void> {
    try {
      const { width: pageWidth, height: pageHeight } = page.getSize();

      if (isFullBleedZone(zone, pageWidth, pageHeight)) {
        await TemplateCompositor.drawFullBleedBackground(
          doc,
          page,
          imageBuffer,
          pageWidth,
          pageHeight,
        );
        return;
      }

      let pdfImage: PDFImage;
      if (imageMimeType === 'image/jpeg' || (imageBuffer[0] === 0xff && imageBuffer[1] === 0xd8)) {
        pdfImage = await doc.embedJpg(imageBuffer);
      } else {
        pdfImage = await doc.embedPng(imageBuffer);
      }

      page.drawImage(pdfImage, {
        x: zone.x,
        y: toPageY(pageHeight, zone.y, zone.height),
        width: zone.width,
        height: zone.height,
      });

      logger.debug('Illustration embedded in PDF zone.', {
        event: 'IMAGE_EMBEDDED',
        zoneId: zone.id,
        x: zone.x,
        y: zone.y,
        width: zone.width,
        height: zone.height,
      });
    } catch (err) {
      logger.error('Failed to embed illustration image.', {
        event: 'IMAGE_EMBED_FAILED',
        zoneId: zone.id,
        error: err instanceof Error ? err.message : err,
      });
      throw err;
    }
  }

  /**
   * Generate a smooth vertical gradient PNG using Sharp raw pixel manipulation.
   * The gradient goes from fully transparent (top) to targetOpacity black (bottom).
   * Using a pre-rendered PNG image produces perfectly smooth gradients with
   * zero banding, unlike the stacked micro-rectangle approach.
   *
   * @param width  - pixel width of the gradient image
   * @param height - pixel height of the gradient image
   * @param targetOpacity - maximum black opacity at the bottom (0–1)
   * @param gradientColorHex - gradient color (defaults to black)
   * @param stopFraction - fraction (0–1) of the height at which the dark
   *   color reaches its full opacity and then holds flat to the bottom.
   *   Defaults to 1 (a smooth ease-in fade across the whole height). Set to
   *   e.g. 0.75 to reproduce a CSS-style
   *   `rgba(0,0,0,0) 0% → rgba(0,0,0,0.95) 75% → rgba(0,0,0,0.95) 100%`
   *   gradient where the dark band holds constant below the stop.
   */
  static async buildGradientOverlayPng(
    width: number,
    height: number,
    targetOpacity: number = 0.8,
    gradientColorHex: string = '#000000',
    stopFraction: number = 1,
  ): Promise<Buffer> {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));

    // Resolve the gradient color into 0–255 RGB channels.
    const { r: cr, g: cg, b: cb } = hexToRgb(gradientColorHex);
    const rByte = Math.round(cr * 255);
    const gByte = Math.round(cg * 255);
    const bByte = Math.round(cb * 255);

    // Clamp the stop fraction to (0, 1]; a value of 1 reproduces the original
    // smooth ease-in fade across the whole height (no hold band).
    const stop = Math.min(Math.max(stopFraction, 0.0001), 1);

    // Build RGBA raw pixel buffer: 4 bytes per pixel (R, G, B, A)
    const rawPixels = Buffer.alloc(w * h * 4);

    for (let row = 0; row < h; row++) {
      // progress=0 at top (transparent), progress=1 at bottom (opaque)
      const progress = row / Math.max(h - 1, 1);

      // Below the stop fraction the opacity holds flat at targetOpacity; above
      // it the opacity eases in smoothly from 0 (transparent) to targetOpacity.
      let t: number;
      if (progress >= stop) {
        t = 1;
      } else {
        // Normalize progress within the [0, stop] fade region, then apply a
        // smooth ease-in-out (smoothstep) curve for a natural fade.
        const local = progress / stop;
        t = local * local * (3 - 2 * local);
      }
      const alpha = Math.round(t * targetOpacity * 255);

      for (let col = 0; col < w; col++) {
        const idx = (row * w + col) * 4;
        rawPixels[idx] = rByte; // R
        rawPixels[idx + 1] = gByte; // G
        rawPixels[idx + 2] = bByte; // B
        rawPixels[idx + 3] = alpha; // A
      }
    }

    return sharp(rawPixels, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toBuffer();
  }

  /**
   * Compose a full-bleed page (supports both landscape and A4 portrait):
   *   Layer 1 — AI illustration (cover, edge-to-edge)
   *   Layer 2 — Gradient overlay PNG (smooth fade, no banding)
   *   Layer 3 — Text overlay in safe zones
   *
   * All page boxes are set to identical values for ZERO margins.
   */
  static async composeFullPagePage(
    illustrationBuffer: Buffer,
    pageWidth: number,
    pageHeight: number,
    textZones: TextZone[],
    variables: Record<string, string | number | undefined>,
  ): Promise<Buffer> {
    const doc = await PDFDocument.create();
    // Register fontkit so custom Unicode (Bengali) fonts can be embedded.
    await registerFontkit(doc);
    const page = doc.addPage([pageWidth, pageHeight]);

    // CRITICAL: Set all page boxes to identical values for zero margins
    setZeroMarginBoxes(page, pageWidth, pageHeight);

    await TemplateCompositor.drawFullBleedBackground(
      doc,
      page,
      illustrationBuffer,
      pageWidth,
      pageHeight,
    );

    // Pre-draw gradient overlays for all text zones before injecting text.
    // Drawing the gradient as a pre-rendered PNG eliminates banding artifacts.
    // The overlay always spans the FULL PAGE WIDTH for a cinema-style edge-to-edge
    // fade effect; only the text column is narrower (controlled by zone.x / zone.width).
    for (const zone of textZones) {
      if (!zone.content?.trim()) continue;
      if (zone.backgroundColor && (zone.backgroundOpacity ?? 0) > 0) {
        try {
          // The gradient height is decoupled from the text-zone height so the
          // dark fade can extend further upward WITHOUT moving the text. When
          // `gradientHeight` is set it overrides `zone.height` for the overlay
          // only; text geometry (zone.y/height/padding) is untouched below.
          const gradientHeight = zone.gradientHeight ?? zone.height;
          const overlayPng = await TemplateCompositor.buildGradientOverlayPng(
            pageWidth, // always full width
            gradientHeight,
            zone.backgroundOpacity ?? 0.75,
            zone.backgroundColor ?? '#000000',
            // When a stop fraction is set, the dark color ramps to full opacity
            // at that fraction and then holds flat to the bottom (CSS-style
            // `0% → stop% → 100%` gradient). Defaults to 1 (smooth full fade).
            zone.gradientStopFraction ?? 1,
          );
          const overlayImage = await doc.embedPng(overlayPng);
          // The gradient is always anchored to the page bottom (PDF y = 0) so
          // the darkest part sits behind the bottom-anchored story text and
          // fades smoothly to transparent toward the top of the gradient.
          page.drawImage(overlayImage, {
            x: 0, // start at left edge
            y: 0, // anchored at page bottom
            width: pageWidth,
            height: gradientHeight,
            opacity: 1, // alpha is baked into the PNG
          });
        } catch (err) {
          logger.warn('Gradient overlay generation failed — continuing without overlay.', {
            event: 'GRADIENT_OVERLAY_FAILED',
            zoneId: zone.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    for (const zone of textZones) {
      if (!zone.content?.trim()) continue;
      const resolved = TemplateCompositor.resolveTextContent(zone.content, variables);
      try {
        await TemplateCompositor.injectText(doc, page, resolved, zone);
      } catch (err) {
        // Resilience: a text-shaping failure on one zone (e.g. a residual
        // fontkit GPOS edge case) must NOT abort the entire page or PDF.
        // Log and continue so the illustration + other zones still render.
        logger.error('Text injection failed for zone — skipping zone.', {
          event: 'TEXT_INJECT_FAILED',
          zoneId: zone.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return Buffer.from(
      await doc.save({
        useObjectStreams: false,
        addDefaultPage: false,
      }),
    );
  }

  static async injectText(
    doc: PDFDocument,
    page: PDFPage,
    resolvedContent: string,
    zone: TextZone,
  ): Promise<void> {
    // Font size: honor the zone's explicit size when provided, otherwise fall
    // back to the default 19pt used historically.
    const fontSize = zone.size ?? 19;
    // Line height: honor the zone's explicit spacing when provided, otherwise
    // fall back to 1.5× the font size (the historical default).
    const lineHeight = zone.lineHeight ?? fontSize * 1.5;

    // Normalize to NFC (composed form) BEFORE font selection and drawing.
    // Bengali text from AI generation can arrive decomposed (base consonant +
    // separate combining marks), which forces extra GPOS mark-to-mark lookups
    // during shaping — the exact code path where fontkit 1.1.1 crashes on a
    // null anchor. NFC composes those sequences, reducing mark glyphs and
    // producing cleaner output. (Primary fix is the fontkit patch; this is
    // defense-in-depth.)
    const content = normalizeText(resolvedContent);

    const isBengali = containsBengali(content);
    const useCanvasText = isBengali || wantsBalooDa2(zone.font) || wantsLiAdorNoirrit(zone.font);

    const colorHex = zone.color ?? '#1E293B';

    const { height: pageHeight } = page.getSize();
    const zonePdfY = toPageY(pageHeight, zone.y, zone.height);

    const padX = zone.paddingX ?? DEFAULT_TEXT_PADDING_X;
    const padY = zone.paddingY ?? DEFAULT_TEXT_PADDING_Y;

    // Bengali + named-family (Baloo Da 2 / Li Ador Noirrit) story text:
    // rasterize via native canvas shaping. pdf-lib/fontkit cannot form Indic
    // conjuncts and produces garbled glyphs.
    if (useCanvasText) {
      try {
        const textPng = rasterizeText({
          text: content,
          width: zone.width,
          height: zone.height,
          fontSize,
          color: colorHex,
          align: zone.align ?? 'center',
          valign: 'bottom',
          paddingX: padX,
          paddingY: padY,
          lineHeight,
          font: zone.font,
        });

        const textImage = await doc.embedPng(textPng);
        page.drawImage(textImage, {
          x: zone.x,
          y: zonePdfY,
          width: zone.width,
          height: zone.height,
        });

        logger.debug('Canvas text overlay injected into PDF zone.', {
          event: 'TEXT_RASTERIZED_INJECTED',
          zoneId: zone.id,
          contentPreview: content.slice(0, 40),
          isBengali,
        });
        return;
      } catch (err) {
        logger.error('Canvas text rasterization failed — falling back to pdf-lib.', {
          event: 'TEXT_RASTERIZE_FAILED',
          zoneId: zone.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const { font } = await embedFontForText(doc, content, zone.font);
    const color = hexToRgb(colorHex);
    const innerX = zone.x + padX;
    const innerWidth = Math.max(zone.width - padX * 2, 1);
    const innerHeight = Math.max(zone.height - padY * 2, 1);
    const innerPdfY = zonePdfY + padY;

    // NOTE: Gradient background is now pre-drawn as a PNG image in
    // composeFullPagePage() BEFORE injectText() is called. The baked-in
    // alpha channel produces a perfectly smooth fade with zero banding.
    // No rectangle drawing is needed here.

    const wrappedLines = TemplateCompositor.wrapText(
      content,
      font,
      fontSize,
      innerWidth,
      isBengali,
    );

    // (lineHeight resolved above — honors zone.lineHeight when provided.)
    const blockHeight = wrappedLines.length * lineHeight;
    const valign: 'top' | 'middle' | 'bottom' = 'bottom'; // Forced to bottom as requested
    const align = zone.align ?? 'center';

    let startY: number;
    if (valign === 'bottom') {
      startY = innerPdfY + blockHeight - lineHeight + fontSize;
    } else {
      startY = innerPdfY + innerHeight - fontSize;
    }

    for (const line of wrappedLines) {
      if (startY < innerPdfY) break;

      const lineWidth = font.widthOfTextAtSize(line, fontSize);
      let x = innerX;
      if (align === 'center') x = innerX + (innerWidth - lineWidth) / 2;
      if (align === 'right') x = innerX + innerWidth - lineWidth;

      page.drawText(line, {
        x: Math.max(innerX, x),
        y: startY,
        size: fontSize,
        font,
        color: rgb(color.r, color.g, color.b),
        maxWidth: innerWidth,
      });
      startY -= lineHeight;
    }

    logger.debug('Text injected into PDF zone.', {
      event: 'TEXT_INJECTED',
      zoneId: zone.id,
      contentPreview: content.slice(0, 40),
      lines: wrappedLines.length,
      align,
      valign,
      isBengali,
    });
  }

  static wrapText(
    text: string,
    font: PDFFont,
    fontSize: number,
    maxWidth: number,
    isBengali = containsBengali(text),
  ): string[] {
    // Bengali uses spaces between words. Never break inside a word — Indic
    // conjuncts (যুক্তাক্ষর) must stay intact or fontkit renders broken glyphs.
    const normalized = text.replace(/\s+/g, ' ').trim();
    const words = normalized.split(' ');

    const lines: string[] = [];
    let currentLine = '';

    const pushLine = () => {
      if (currentLine) lines.push(currentLine);
      currentLine = '';
    };

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const testWidth = font.widthOfTextAtSize(testLine, fontSize);

      if (testWidth <= maxWidth) {
        currentLine = testLine;
      } else {
        // The word doesn't fit on the current line.
        if (currentLine) {
          pushLine();
        }
        // Check if the lone word fits; if not, break it character-by-character.
        const wordWidth = font.widthOfTextAtSize(word, fontSize);
        if (wordWidth <= maxWidth || isBengali) {
          // Keep Bengali words whole so conjunct clusters shape correctly.
          currentLine = word;
        } else {
          // Character-level breaking for over-long Latin tokens only.
          let chunk = '';
          for (const ch of word) {
            const candidate = chunk + ch;
            const candidateWidth = font.widthOfTextAtSize(candidate, fontSize);
            if (candidateWidth <= maxWidth || !chunk) {
              chunk = candidate;
            } else {
              lines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        }
      }
    }

    pushLine();
    return lines;
  }

  static resolveTextContent(
    content: string,
    variables: Record<string, string | number | undefined>,
  ): string {
    let resolved = content;
    for (const [key, value] of Object.entries(variables)) {
      if (value !== undefined) {
        resolved = resolved.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), String(value));
      }
    }
    return resolved;
  }
}
