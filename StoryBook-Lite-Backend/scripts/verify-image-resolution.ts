/**
 * Verifies that fitImageToPageCover preserves native pixel resolution
 * (center-crop only, no downscaling).
 */
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { TemplateCompositor } from '../src/services/pdf/TemplateCompositor';

const SRC_W = 6000;
const SRC_H = 4000;
const PAGE_W = 8.5 * 72;
const PAGE_H = 11 * 72;
const PAGE_ASPECT = PAGE_W / PAGE_H;
const EXPECTED_CROP_W = Math.round(SRC_H * PAGE_ASPECT);
const EXPECTED_CROP_H = SRC_H;

async function main() {
  const originalBuffer = await sharp({
    create: {
      width: SRC_W,
      height: SRC_H,
      channels: 3,
      background: { r: 80, g: 120, b: 200 },
    },
  })
    .jpeg({ quality: 95 })
    .toBuffer();

  const originalMeta = await sharp(originalBuffer).metadata();

  const fitted = await TemplateCompositor.fitImageToPageCover(
    originalBuffer,
    PAGE_W,
    PAGE_H,
  );
  const fittedMeta = await sharp(fitted).metadata();

  const pageBuffer = await TemplateCompositor.composeFullPagePage(
    originalBuffer,
    PAGE_W,
    PAGE_H,
    [],
    {},
  );

  const doc = await PDFDocument.load(pageBuffer);
  const page = doc.getPage(0);
  const { width: pagePtsW, height: pagePtsH } = page.getSize();

  console.log('=== Image Resolution Verification ===');
  console.log('Original image:');
  console.log(`  ${originalMeta.width} × ${originalMeta.height} px`);
  console.log(`  ${(originalBuffer.length / 1024 / 1024).toFixed(2)} MB`);
  console.log('');
  console.log('After fitImageToPageCover (embedded in PDF):');
  console.log(`  ${fittedMeta.width} × ${fittedMeta.height} px`);
  console.log(`  ${(fitted.length / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  Expected crop: ~${EXPECTED_CROP_W} × ${EXPECTED_CROP_H} px`);
  console.log('');
  console.log('PDF page:');
  console.log(`  ${pagePtsW.toFixed(0)} × ${pagePtsH.toFixed(0)} pt`);
  console.log(`  ${(pageBuffer.length / 1024 / 1024).toFixed(2)} MB`);
  console.log('');

  const widthOk =
    fittedMeta.width !== undefined &&
    Math.abs(fittedMeta.width - EXPECTED_CROP_W) <= 2;
  const heightOk =
    fittedMeta.height !== undefined && fittedMeta.height === EXPECTED_CROP_H;
  const notDownscaled =
    fittedMeta.width !== undefined &&
    fittedMeta.width > 2550 &&
    fittedMeta.height !== undefined &&
    fittedMeta.height > 3300;

  if (widthOk && heightOk && notDownscaled) {
    console.log('PASS: Native resolution preserved (no 300-DPI downscale).');
    process.exit(0);
  }

  console.error('FAIL: Image was downscaled or crop dimensions unexpected.');
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
