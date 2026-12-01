/**
 * FontRegistry — Unicode font embedding for pdf-lib.
 *
 * PROBLEM:
 *   pdf-lib's StandardFonts (Helvetica, Times, Courier) only support the
 *   WinAnsi encoding (Latin-1). They CANNOT encode non-Latin scripts such
 *   as Bengali (Bangla). Attempting to draw Bengali text with a standard
 *   font throws: `WinAnsi cannot encode "এ" (0x098f)`.
 *
 * SOLUTION:
 *   Use @pdf-lib/fontkit to embed a custom TrueType font that ships the
 *   Bengali glyph set (Noto Sans Bengali). The font is loaded once and
 *   cached; each PDFDocument must register fontkit before embedding.
 *
 *   A small detection helper (`containsBengali`) lets callers decide
 *   whether to use the Unicode font (Bengali present) or fall back to a
 *   standard font (Latin-only, smaller file).
 */
// @pdf-lib/fontkit ships a UMD bundle that references a global
// `regeneratorRuntime` (see fontkit.umd.js). Modern Node does not define this
// global, which throws "regeneratorRuntime is not defined" the moment fontkit
// is imported. Require @babel/runtime's regenerator FIRST so the global is
// installed before fontkit's module body executes.
import '@babel/runtime/regenerator';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFFont, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import { createLogger } from '../../utils/logger';

const logger = createLogger('font-registry');

// ─── Font file locations ──────────────────────────────────────────
// Resolved relative to the backend project root (where package.json lives).
// Both compiled (dist/) and ts-node-dev (src/) runs resolve to the same
// assets directory because we walk up from __dirname to find package.json.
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

const FONTS_DIR = path.join(PROJECT_ROOT, 'assets', 'fonts');

const BENGALI_REGULAR_PATH = path.join(FONTS_DIR, 'NotoSansBengali-Regular.ttf');
const BENGALI_BOLD_PATH = path.join(FONTS_DIR, 'NotoSansBengali-Bold.ttf');

// Baloo Da 2 — a rounded, playful Google Font that ships BOTH Bengali and
// Latin glyph coverage in a single variable font (weight axis 400–800).
// Used for the bottom story-text overlay on PDF pages so the children's
// book copy has a friendly, rounded look while still rendering Bangla.
// Distributed by Google Fonts as a single variable TTF: BalooDa2[wght].ttf.
const BALOO_DA2_PATH = path.join(FONTS_DIR, 'BalooDa2-VariableFont.ttf');

// Li Ador Noirrit SemiBold — a popular Bengali (Bangla) display font that
// also covers the Latin block. Used for the bottom story-text overlay on
// PDF pages when a template requests it. Distributed as a single static
// TTF (SemiBold weight). Falls back gracefully to Noto Sans Bengali /
// Helvetica when the font file is missing.
const LI_ADOR_NOIRRIT_PATH = path.join(FONTS_DIR, 'Li Ador Noirrit SemiBold.ttf');

// ─── Bengali Unicode block ────────────────────────────────────────
// Bengali: U+0980 – U+09FF
const BENGALI_RANGE = /[\u0980-\u09FF]/;

/**
 * Returns true if the given string contains at least one Bengali character.
 * Used to decide whether a Unicode (Bengali-capable) font is required.
 */
export const containsBengali = (text: string): boolean => BENGALI_RANGE.test(text);

/**
 * Normalize text to Unicode NFC (composed) form.
 *
 * DEFENSE-IN-DEPTH for the @pdf-lib/fontkit GPOS mark-positioning crash
 * (`Cannot read properties of null (reading 'xCoordinate')`).
 *
 * Bengali (and other Indic) text produced by AI generation can arrive in
 * NFD (decomposed) form — i.e. a base consonant followed by separate
 * combining mark code points (e.g. া, ি, ী, ে, ো) instead of a single
 * precomposed cluster. Decomposed sequences force the font shaper to run
 * more mark-to-mark GPOS lookups, which is exactly the code path where
 * fontkit 1.1.1 returns a null anchor and crashes.
 *
 * NFC composes those sequences into the fewest possible code points,
 * reducing the number of mark glyphs the shaper must position and therefore
 * the probability of hitting the null-anchor edge case. The fontkit patch
 * (see scripts/patch-fontkit.ts) is the primary fix; this normalization is
 * a secondary safeguard that also yields cleaner glyph output.
 */
export const normalizeText = (text: string): string => {
  if (!text) return text;
  // NFC composes combining sequences into precomposed characters where the
  // font supports them. Falls back to the original string if normalization
  // is unavailable (it is always available in Node ≥ 10).
  try {
    return text.normalize('NFC');
  } catch {
    return text;
  }
};

// ─── Font byte cache (read once, reused across documents) ─────────
let bengaliRegularBytes: Buffer | null = null;
let bengaliBoldBytes: Buffer | null = null;
let balooDa2Bytes: Buffer | null = null;
let liAdorNoirritBytes: Buffer | null = null;
let fontFilesAvailable: boolean | null = null;

/**
 * Lazily read the Bengali + Baloo Da 2 font files from disk and cache the
 * raw bytes. Returns true if at least the Bengali regular font file is
 * available (Baloo Da 2 is optional — callers fall back gracefully).
 */
const ensureFontBytesLoaded = (): boolean => {
  if (fontFilesAvailable !== null) return fontFilesAvailable;

  try {
    if (fs.existsSync(BENGALI_REGULAR_PATH)) {
      bengaliRegularBytes = fs.readFileSync(BENGALI_REGULAR_PATH);
      logger.info('Loaded Bengali regular font.', {
        event: 'FONT_LOADED',
        path: BENGALI_REGULAR_PATH,
        sizeBytes: bengaliRegularBytes.length,
      });
    }
    if (fs.existsSync(BENGALI_BOLD_PATH)) {
      bengaliBoldBytes = fs.readFileSync(BENGALI_BOLD_PATH);
      logger.info('Loaded Bengali bold font.', {
        event: 'FONT_LOADED',
        path: BENGALI_BOLD_PATH,
        sizeBytes: bengaliBoldBytes.length,
      });
    }
    if (fs.existsSync(BALOO_DA2_PATH)) {
      balooDa2Bytes = fs.readFileSync(BALOO_DA2_PATH);
      logger.info('Loaded Baloo Da 2 font.', {
        event: 'FONT_LOADED',
        path: BALOO_DA2_PATH,
        sizeBytes: balooDa2Bytes.length,
      });
    } else {
      logger.warn(
        'Baloo Da 2 font file not found. Bottom story text will fall back ' +
          `to Noto Sans Bengali / Helvetica. Expected at: ${BALOO_DA2_PATH}`,
        { event: 'BALOO_FONT_MISSING' },
      );
    }

    if (fs.existsSync(LI_ADOR_NOIRRIT_PATH)) {
      liAdorNoirritBytes = fs.readFileSync(LI_ADOR_NOIRRIT_PATH);
      logger.info('Loaded Li Ador Noirrit SemiBold font.', {
        event: 'FONT_LOADED',
        path: LI_ADOR_NOIRRIT_PATH,
        sizeBytes: liAdorNoirritBytes.length,
      });
    } else {
      logger.warn(
        'Li Ador Noirrit SemiBold font file not found. Bottom story text ' +
          `will fall back to Noto Sans Bengali / Helvetica. Expected at: ${LI_ADOR_NOIRRIT_PATH}`,
        { event: 'LI_ADOR_FONT_MISSING' },
      );
    }

    fontFilesAvailable = bengaliRegularBytes !== null;
    if (!fontFilesAvailable) {
      logger.warn(
        'Bengali font files not found. Bangla text will fail to render. ' +
          `Expected at: ${BENGALI_REGULAR_PATH}`,
        { event: 'FONT_FILES_MISSING' },
      );
    }
  } catch (err) {
    fontFilesAvailable = false;
    logger.error('Failed to load Bengali font files.', {
      event: 'FONT_LOAD_FAILED',
      error: err instanceof Error ? err.message : err,
    });
  }

  return fontFilesAvailable;
};

/**
 * Register fontkit on a PDFDocument so custom TrueType fonts can be embedded.
 * Safe to call multiple times; pdf-lib ignores duplicate registration.
 */
export const registerFontkit = async (doc: PDFDocument): Promise<void> => {
  doc.registerFontkit(fontkit);
};

export type FontVariant = 'regular' | 'bold';

/**
 * Returns true if the zone `font` hint requests the Baloo Da 2 family.
 * Matches "baloo" (case-insensitive) so callers can pass "Baloo Da 2",
 * "baloo-da-2", "balooda2", etc.
 */
export const wantsBalooDa2 = (zoneFont?: string): boolean => {
  if (!zoneFont) return false;
  return zoneFont.toLowerCase().includes('baloo');
};

/**
 * Returns true if the zone `font` hint requests the Li Ador Noirrit family.
 * Matches "ador noirrit" (case-insensitive) so callers can pass
 * "Li Ador Noirrit SemiBold", "ador-noirrit", "liador", etc.
 */
export const wantsLiAdorNoirrit = (zoneFont?: string): boolean => {
  if (!zoneFont) return false;
  return zoneFont.toLowerCase().includes('ador noirrit');
};

/**
 * Embed the Bengali (Unicode) font into a document.
 * Falls back to the regular variant if the bold file is missing.
 */
export const embedBengaliFont = async (
  doc: PDFDocument,
  variant: FontVariant = 'regular',
): Promise<PDFFont> => {
  ensureFontBytesLoaded();

  // Prefer the requested variant; fall back to regular if bold is missing.
  let bytes = variant === 'bold' ? bengaliBoldBytes : bengaliRegularBytes;
  if (!bytes && variant === 'bold') {
    bytes = bengaliRegularBytes;
  }

  if (!bytes) {
    // Last resort: this will throw on Bengali text, but keeps Latin working.
    logger.warn('No Bengali font bytes available — falling back to Helvetica.', {
      event: 'FONT_FALLBACK_HELVETICA',
    });
    return doc.embedFont(StandardFonts.Helvetica);
  }

  // Subsetting strips lookup glyphs required for Indic script shaping
  // (conjuncts, matras, mark positioning). Embed the full font so Bangla
  // clusters render correctly.
  return doc.embedFont(bytes, { subset: false });
};

/**
 * Embed the Baloo Da 2 font into a document.
 *
 * Baloo Da 2 is a single variable TrueType font that covers BOTH the Bengali
 * and Latin Unicode blocks, so it is used for the bottom story-text overlay
 * regardless of script. It is distributed as one variable-weight TTF; pdf-lib
 * embeds it at the default instance (Regular, wght 400). A bold look is achieved
 * by requesting the bold variant of the Bengali fallback when Baloo is missing.
 *
 * Fallback chain when Baloo Da 2 is unavailable:
 *   - Bengali text → Noto Sans Bengali (bold if requested)
 *   - Latin text   → Helvetica (bold if requested)
 */
export const embedBalooDa2Font = async (
  doc: PDFDocument,
  text: string,
  variant: FontVariant = 'regular',
): Promise<PDFFont> => {
  ensureFontBytesLoaded();

  if (balooDa2Bytes) {
    // Full embed — subsetting breaks Bengali conjunct shaping in fontkit.
    return doc.embedFont(balooDa2Bytes, { subset: false });
  }

  // Graceful fallback: pick a script-appropriate font.
  if (containsBengali(text)) {
    return embedBengaliFont(doc, variant);
  }
  return embedStandardFont(doc, variant === 'bold' ? 'bold' : undefined);
};

/**
 * Embed the Li Ador Noirrit SemiBold font into a document.
 *
 * Li Ador Noirrit is a popular Bengali (Bangla) display font that also covers
 * the Latin Unicode block, so it is used for the bottom story-text overlay
 * regardless of script. It is distributed as a single static TTF (SemiBold
 * weight); pdf-lib embeds it as-is.
 *
 * Fallback chain when Li Ador Noirrit is unavailable:
 *   - Bengali text → Noto Sans Bengali (bold if requested)
 *   - Latin text   → Helvetica (bold if requested)
 */
export const embedLiAdorNoirritFont = async (
  doc: PDFDocument,
  text: string,
  variant: FontVariant = 'regular',
): Promise<PDFFont> => {
  ensureFontBytesLoaded();

  if (liAdorNoirritBytes) {
    // Full embed — subsetting breaks Bengali conjunct shaping in fontkit.
    return doc.embedFont(liAdorNoirritBytes, { subset: false });
  }

  // Graceful fallback: pick a script-appropriate font.
  if (containsBengali(text)) {
    return embedBengaliFont(doc, variant);
  }
  return embedStandardFont(doc, variant === 'bold' ? 'bold' : undefined);
};

/**
 * Embed a standard (WinAnsi) font, mapping a friendly name to pdf-lib's
 * StandardFonts enum. Used for Latin-only text (smaller PDF output).
 */
export const embedStandardFont = async (doc: PDFDocument, fontName?: string): Promise<PDFFont> => {
  const standard = resolveStandardFontEnum(fontName);
  try {
    return await doc.embedFont(standard);
  } catch {
    return doc.embedFont(StandardFonts.Helvetica);
  }
};

/**
 * Resolve a template zone `font` string to a pdf-lib StandardFonts value.
 * Kept here so the compositor can stay focused on layout.
 */
export const resolveStandardFontEnum = (fontName?: string): StandardFonts => {
  if (!fontName) return StandardFonts.Helvetica;
  const lower = fontName.toLowerCase();
  if (lower.includes('bold')) return StandardFonts.HelveticaBold;
  if (lower.includes('italic') || lower.includes('oblique')) return StandardFonts.HelveticaOblique;
  if (lower.includes('courier') || lower.includes('mono')) return StandardFonts.Courier;
  if (lower.includes('times') || lower.includes('serif')) return StandardFonts.TimesRoman;
  return StandardFonts.Helvetica;
};

/**
 * Decide which font to embed for a given piece of text + zone font hint.
 *
 * Priority order:
 *  1. If the zone requests the Li Ador Noirrit family → embed Li Ador
 *     Noirrit. This single font covers BOTH Bengali and Latin, so it is used
 *     for the bottom story-text overlay regardless of script. Falls back to
 *     the script-appropriate font if the Li Ador file is missing.
 *  2. If the zone requests the Baloo Da 2 family → embed Baloo Da 2. This
 *     single variable font covers BOTH Bengali and Latin, so it is used for
 *     the bottom story-text overlay regardless of script. Falls back to the
 *     script-appropriate font if the Baloo file is missing.
 *  3. If the text contains Bengali characters → embed the Bengali Unicode
 *     font (bold variant if the zone requested a bold font).
 *  4. Otherwise → embed a standard WinAnsi font (smaller, crisp Latin glyphs).
 *
 * Always call `registerFontkit(doc)` before this if Bengali text is possible.
 */
export const embedFontForText = async (
  doc: PDFDocument,
  text: string,
  zoneFont?: string,
): Promise<{ font: PDFFont; isBengali: boolean }> => {
  // Normalize to NFC so decomposed combining-mark sequences are composed
  // before shaping. This reduces GPOS mark-to-mark lookups (defense-in-depth
  // against the fontkit null-anchor crash) and produces cleaner glyph output.
  const normalized = normalizeText(text);
  const isBengali = containsBengali(normalized);

  // 1. Li Ador Noirrit — requested explicitly for the bottom story-text overlay.
  //    It covers both Bengali and Latin, so we use it for either script.
  if (wantsLiAdorNoirrit(zoneFont)) {
    const wantsBold = (zoneFont ?? '').toLowerCase().includes('bold');
    const font = await embedLiAdorNoirritFont(doc, normalized, wantsBold ? 'bold' : 'regular');
    return { font, isBengali };
  }

  // 2. Baloo Da 2 — requested explicitly for the bottom story-text overlay.
  //    It covers both Bengali and Latin, so we use it for either script.
  if (wantsBalooDa2(zoneFont)) {
    const wantsBold = (zoneFont ?? '').toLowerCase().includes('bold');
    const font = await embedBalooDa2Font(doc, normalized, wantsBold ? 'bold' : 'regular');
    return { font, isBengali };
  }

  // 3. Bengali text without a named-family request → Noto Sans Bengali.
  if (isBengali) {
    const wantsBold = (zoneFont ?? '').toLowerCase().includes('bold');
    const font = await embedBengaliFont(doc, wantsBold ? 'bold' : 'regular');
    return { font, isBengali: true };
  }

  // 4. Latin-only text → standard WinAnsi font.
  const font = await embedStandardFont(doc, zoneFont);
  return { font, isBengali: false };
};
