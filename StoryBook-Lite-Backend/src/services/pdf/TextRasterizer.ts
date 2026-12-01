/**
 * TextRasterizer — render story text to PNG via @napi-rs/canvas.
 *
 * pdf-lib + @pdf-lib/fontkit cannot shape Bengali conjuncts (যুক্তাক্ষর) or
 * position matras correctly, which produces garbled / Latin-fallback glyphs in
 * the PDF. Native platform text layout (DirectWrite on Windows, Core Text on
 * macOS, FreeType on Linux) handles complex Indic scripts correctly, so we
 * rasterize the text block and embed it as a transparent PNG overlay.
 */
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'fs';
import path from 'path';
import { createLogger } from '../../utils/logger';
import { containsBengali, normalizeText } from './FontRegistry';

const logger = createLogger('text-rasterizer');

const PROJECT_ROOT = ((): string => {
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
})();

const FONTS_DIR = path.join(PROJECT_ROOT, 'assets', 'fonts');
const BALOO_DA2_PATH = path.join(FONTS_DIR, 'BalooDa2-VariableFont.ttf');
const NOTO_BENGALI_PATH = path.join(FONTS_DIR, 'NotoSansBengali-Regular.ttf');
const LI_ADOR_NOIRRIT_PATH = path.join(FONTS_DIR, 'Li Ador Noirrit SemiBold.ttf');

/** Higher scale = sharper text when the PNG is placed at PDF point dimensions. */
const RENDER_SCALE = 3;

// Canvas font families registered on demand. Each family is registered once
// and cached so repeated rasterization calls do not re-register the font.
const registeredFamilies = new Set<string>();

/**
 * Register a single font family for canvas rendering (idempotent).
 * Returns the family name to use in `ctx.font`, or null if the file is missing.
 */
const registerCanvasFamily = (fontPath: string, family: string): string | null => {
  if (registeredFamilies.has(family)) return family;
  if (!fs.existsSync(fontPath)) return null;
  GlobalFonts.registerFromPath(fontPath, family);
  registeredFamilies.add(family);
  logger.info('Registered canvas font family.', {
    event: 'CANVAS_FONT_REGISTERED',
    family,
    path: fontPath,
  });
  return family;
};

/**
 * Resolve the canvas font family to use for a given zone font hint.
 *
 * Priority:
 *  1. Li Ador Noirrit (when the zone requests it) — covers Bengali + Latin.
 *  2. Baloo Da 2 (when the zone requests it) — covers Bengali + Latin.
 *  3. Noto Sans Bengali (default Bengali-capable fallback).
 *
 * Throws if no Bengali-capable font is available.
 */
const ensureCanvasFont = (zoneFont?: string): string => {
  const hint = (zoneFont ?? '').toLowerCase();

  if (hint.includes('ador noirrit')) {
    const family = registerCanvasFamily(LI_ADOR_NOIRRIT_PATH, 'LiAdorNoirrit');
    if (family) return family;
    logger.warn('Li Ador Noirrit missing — falling back for canvas rendering.', {
      event: 'CANVAS_FONT_FALLBACK',
    });
  }

  if (hint.includes('baloo')) {
    const family = registerCanvasFamily(BALOO_DA2_PATH, 'BalooDa2');
    if (family) return family;
    logger.warn('Baloo Da 2 missing — falling back for canvas rendering.', {
      event: 'CANVAS_FONT_FALLBACK',
    });
  }

  // Default Bengali-capable fallback chain.
  const baloo = registerCanvasFamily(BALOO_DA2_PATH, 'BalooDa2');
  if (baloo) return baloo;

  const noto = registerCanvasFamily(NOTO_BENGALI_PATH, 'NotoSansBengali');
  if (noto) {
    logger.warn('Using Noto Sans Bengali for canvas rendering.', {
      event: 'CANVAS_FONT_FALLBACK',
      path: NOTO_BENGALI_PATH,
    });
    return noto;
  }

  throw new Error(
    'No Bengali-capable font found for canvas rendering. Expected Baloo Da 2 at: ' +
      `${BALOO_DA2_PATH}`,
  );
};

export type TextAlign = 'left' | 'center' | 'right';
export type TextValign = 'top' | 'middle' | 'bottom';

export interface RasterizeTextOptions {
  text: string;
  /** Zone width in PDF points */
  width: number;
  /** Zone height in PDF points */
  height: number;
  fontSize: number;
  color: string;
  align?: TextAlign;
  valign?: TextValign;
  paddingX?: number;
  paddingY?: number;
  lineHeight?: number;
  /** Optional zone font hint used to pick the canvas font family. */
  font?: string;
}

const hexToCss = (hex: string): string => {
  const clean = hex.replace('#', '');
  if (clean.length === 6) return `#${clean}`;
  return hex;
};

const wrapLines = (
  ctx: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  text: string,
  maxWidth: number,
  isBengali: boolean,
): string[] => {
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
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
      continue;
    }

    if (currentLine) pushLine();

    if (ctx.measureText(word).width <= maxWidth || isBengali) {
      currentLine = word;
    } else {
      // Latin-only overflow: keep word whole (canvas shaping handles it).
      currentLine = word;
    }
  }

  pushLine();
  return lines;
};

/**
 * Render text into a transparent PNG buffer sized for the given PDF zone.
 * Dimensions are in PDF points; internal canvas uses RENDER_SCALE for quality.
 */
export const rasterizeText = (options: RasterizeTextOptions): Buffer => {
  const fontFamily = ensureCanvasFont(options.font);
  const content = normalizeText(options.text);
  const isBengali = containsBengali(content);

  const scale = RENDER_SCALE;
  const widthPx = Math.max(Math.ceil(options.width * scale), 1);
  const heightPx = Math.max(Math.ceil(options.height * scale), 1);
  const fontSizePx = options.fontSize * scale;
  const padXPx = (options.paddingX ?? 0) * scale;
  const padYPx = (options.paddingY ?? 0) * scale;
  const lineHeightPx = (options.lineHeight ?? options.fontSize * 1.5) * scale;
  const align = options.align ?? 'center';
  const valign = options.valign ?? 'bottom';
  const color = hexToCss(options.color);

  const canvas = createCanvas(widthPx, heightPx);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, widthPx, heightPx);
  ctx.font = `${fontSizePx}px "${fontFamily}"`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';

  const innerWidth = Math.max(widthPx - padXPx * 2, 1);
  const innerHeight = Math.max(heightPx - padYPx * 2, 1);
  const lines = wrapLines(ctx, content, innerWidth, isBengali);
  const blockHeight = lines.length * lineHeightPx;

  let startY: number;
  if (valign === 'bottom') {
    startY = padYPx + innerHeight - blockHeight + fontSizePx;
  } else if (valign === 'middle') {
    startY = padYPx + (innerHeight - blockHeight) / 2 + fontSizePx;
  } else {
    startY = padYPx + fontSizePx;
  }

  for (const line of lines) {
    if (startY > padYPx + innerHeight + fontSizePx) break;

    const lineWidth = ctx.measureText(line).width;
    let x = padXPx;
    if (align === 'center') x = padXPx + (innerWidth - lineWidth) / 2;
    if (align === 'right') x = padXPx + innerWidth - lineWidth;

    ctx.fillText(line, Math.max(padXPx, x), startY);
    startY += lineHeightPx;
  }

  logger.debug('Rasterized text block for PDF overlay.', {
    event: 'TEXT_RASTERIZED',
    lines: lines.length,
    widthPx,
    heightPx,
    isBengali,
    fontFamily,
  });

  return canvas.toBuffer('image/png');
};
