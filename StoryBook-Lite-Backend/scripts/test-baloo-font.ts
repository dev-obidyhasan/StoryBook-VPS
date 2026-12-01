/**
 * test-baloo-font.ts — Verify Baloo Da 2 embeds correctly with pdf-lib.
 *
 * Temporary diagnostic script. Draws Bengali + Latin text using the
 * Baloo Da 2 variable font and saves a small PDF to confirm the font
 * works with @pdf-lib/fontkit (including the subset:true path used by
 * the production compositor).
 *
 * Run: npx tsx scripts/test-baloo-font.ts
 */
import '@babel/runtime/regenerator';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

const FONT_PATH = path.join(__dirname, '..', 'assets', 'fonts', 'BalooDa2-VariableFont.ttf');
const OUT_PATH = path.join(__dirname, '..', 'storage', 'pdfs', 'baloo-test.pdf');

async function main(): Promise<void> {
  if (!fs.existsSync(FONT_PATH)) {
    console.error('Font not found at', FONT_PATH);
    process.exit(1);
  }

  const bytes = fs.readFileSync(FONT_PATH);
  console.log('Font bytes:', bytes.length);

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  // Test 1: embed WITHOUT subsetting (full font)
  let fontFull;
  try {
    fontFull = await doc.embedFont(bytes, { subset: false });
    console.log('OK: embedFont (subset:false) succeeded');
  } catch (err) {
    console.error(
      'FAIL: embedFont (subset:false) threw:',
      err instanceof Error ? err.message : err,
    );
  }

  // Test 2: embed WITH subsetting (production path) using Bengali text
  const bengaliText = 'একটি ছোট ছোট গল্প';
  const latinText = 'A quick brown fox';
  let fontSubset;
  try {
    fontSubset = await doc.embedFont(bytes, { subset: true });
    console.log('OK: embedFont (subset:true) succeeded');
  } catch (err) {
    console.error('FAIL: embedFont (subset:true) threw:', err instanceof Error ? err.message : err);
  }

  const page = doc.addPage([400, 300]);

  if (fontFull) {
    try {
      page.drawText(latinText, { x: 20, y: 250, size: 18, font: fontFull, color: rgb(0, 0, 0) });
      console.log('OK: drawText Latin (full) succeeded');
    } catch (err) {
      console.error('FAIL: drawText Latin (full):', err instanceof Error ? err.message : err);
    }
    try {
      page.drawText(bengaliText, { x: 20, y: 210, size: 18, font: fontFull, color: rgb(0, 0, 0) });
      console.log('OK: drawText Bengali (full) succeeded');
    } catch (err) {
      console.error('FAIL: drawText Bengali (full):', err instanceof Error ? err.message : err);
    }
  }

  if (fontSubset) {
    try {
      page.drawText(latinText, { x: 20, y: 150, size: 18, font: fontSubset, color: rgb(0, 0, 0) });
      console.log('OK: drawText Latin (subset) succeeded');
    } catch (err) {
      console.error('FAIL: drawText Latin (subset):', err instanceof Error ? err.message : err);
    }
    try {
      page.drawText(bengaliText, {
        x: 20,
        y: 110,
        size: 18,
        font: fontSubset,
        color: rgb(0, 0, 0),
      });
      console.log('OK: drawText Bengali (subset) succeeded');
    } catch (err) {
      console.error('FAIL: drawText Bengali (subset):', err instanceof Error ? err.message : err);
    }
  }

  // Also embed a standard font for a control line
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Control: Helvetica', {
    x: 20,
    y: 50,
    size: 12,
    font: helv,
    color: rgb(0.5, 0.5, 0.5),
  });

  // Ensure output dir exists
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });

  const out = await doc.save({ useObjectStreams: false, addDefaultPage: false });
  fs.writeFileSync(OUT_PATH, out);
  console.log('Saved test PDF to', OUT_PATH, '(' + out.length + ' bytes)');
}

main().catch((err) => {
  console.error('Unhandled error:', err);
  process.exit(1);
});
