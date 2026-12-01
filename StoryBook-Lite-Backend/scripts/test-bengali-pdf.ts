/**
 * Integration test — Bengali story text rendered via canvas → PDF overlay.
 * Run: npx tsx scripts/test-bengali-pdf.ts
 */
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { TemplateCompositor } from '../src/services/pdf/TemplateCompositor';

const OUT_PATH = path.join(__dirname, '..', 'storage', 'pdfs', 'bengali-integration-test.pdf');

const storyText =
  'এক সকালের পাশে ছিল এক রাজকুমারী, তার নাম আরহা। সে রাজসভায় সমুদ্রের ওপর অনেক দেখত। একদিন এক নীল জিনুক তাকে ডাক দিয়ে বলল, "চলো, জাদurrajye যাই!"';

async function main(): Promise<void> {
  const illustration = await sharp({
    create: {
      width: 100,
      height: 100,
      channels: 3,
      background: { r: 200, g: 220, b: 255 },
    },
  })
    .jpeg()
    .toBuffer();

  const pageW = 595;
  const pageH = 842;
  const overlayH = pageH * 0.35;
  const textW = pageW * 0.82;
  const textX = (pageW - textW) / 2;

  const buf = await TemplateCompositor.composeFullPagePage(
    illustration,
    pageW,
    pageH,
    [
      {
        id: 'test',
        x: textX,
        y: pageH - overlayH,
        width: textW,
        height: overlayH,
        content: storyText,
        font: 'Baloo Da 2',
        align: 'center',
        color: '#FFFFFF',
        backgroundColor: '#000000',
        backgroundOpacity: 0.92,
        gradientHeight: Math.round(pageH * 0.8),
        paddingX: Math.round(pageW * 0.04),
        paddingY: Math.round(overlayH * 0.12),
        size: 19,
      },
    ],
    {},
  );

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, buf);
  console.log('OK — wrote', OUT_PATH, `(${buf.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
