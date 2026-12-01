/**
 * setup-fonts.ts — Download Bengali + Baloo Da 2 TrueType fonts.
 *
 * pdf-lib's StandardFonts (Helvetica, Times, Courier) only support the
 * WinAnsi encoding and CANNOT render Bengali (Bangla) text. The PDF
 * compositor embeds Noto Sans Bengali (a Unicode TrueType font) via
 * @pdf-lib/fontkit to fix `WinAnsi cannot encode "এ" (0x098f)` errors.
 *
 * Baloo Da 2 is a rounded, playful Google Font that ships BOTH Bengali and
 * Latin glyph coverage in a single variable font. It is used for the bottom
 * story-text overlay on PDF pages so the children's book copy has a friendly,
 * rounded look while still rendering Bangla. Distributed by Google Fonts as
 * one variable-weight TTF: BalooDa2[wght].ttf (URL-encoded %5Bwght%5D).
 *
 * This script downloads the fonts into:
 *   storybook-backend/assets/fonts/
 *
 * Run once after install:
 *   npm run setup:fonts
 *
 * Safe to re-run — overwrites existing files.
 */
import fs from 'fs';
import path from 'path';
import https from 'https';

const FONTS_DIR = path.join(__dirname, '..', 'assets', 'fonts');

const FONTS: Array<{ name: string; url: string }> = [
  {
    name: 'NotoSansBengali-Regular.ttf',
    url: 'https://raw.githubusercontent.com/notofonts/noto-fonts/main/hinted/ttf/NotoSansBengali/NotoSansBengali-Regular.ttf',
  },
  {
    name: 'NotoSansBengali-Bold.ttf',
    url: 'https://raw.githubusercontent.com/notofonts/noto-fonts/main/hinted/ttf/NotoSansBengali/NotoSansBengali-Bold.ttf',
  },
  {
    // Baloo Da 2 variable font (covers Bengali + Latin). The brackets in the
    // filename are URL-encoded as %5B / %5D.
    name: 'BalooDa2-VariableFont.ttf',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/balooda2/BalooDa2%5Bwght%5D.ttf',
  },
];

function download(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const request = https
      .get(url, (response) => {
        // Follow redirects (jsdelivr may redirect).
        if (
          response.statusCode &&
          response.statusCode >= 300 &&
          response.statusCode < 400 &&
          response.headers.location
        ) {
          file.close();
          fs.unlinkSync(dest);
          download(response.headers.location, dest).then(resolve, reject);
          return;
        }

        if (response.statusCode !== 200) {
          file.close();
          fs.unlinkSync(dest);
          reject(new Error(`HTTP ${response.statusCode} for ${url}`));
          return;
        }

        response.pipe(file);
        file.on('finish', () => {
          file.close();
          resolve();
        });
      })
      .on('error', (err) => {
        file.close();
        if (fs.existsSync(dest)) fs.unlinkSync(dest);
        reject(err);
      });

    request.setTimeout(60000, () => {
      request.destroy(new Error(`Request timed out for ${url}`));
    });
  });
}

async function main(): Promise<void> {
  console.log('🔤 Setting up Bengali fonts for PDF generation...\n');

  if (!fs.existsSync(FONTS_DIR)) {
    fs.mkdirSync(FONTS_DIR, { recursive: true });
    console.log(`📁 Created directory: ${FONTS_DIR}`);
  }

  for (const font of FONTS) {
    const dest = path.join(FONTS_DIR, font.name);
    console.log(`⬇️  Downloading ${font.name}...`);
    try {
      await download(font.url, dest);
      const stats = fs.statSync(dest);
      console.log(`   ✅ Saved (${(stats.size / 1024).toFixed(0)} KB) → ${dest}`);
    } catch (err) {
      console.error(`   ❌ Failed: ${err instanceof Error ? err.message : err}`);
      console.error(
        `      Please download manually from:\n      ${font.url}\n      and place at: ${dest}`,
      );
      process.exitCode = 1;
    }
  }

  if (process.exitCode !== 1) {
    console.log('\n✅ Bengali fonts ready. PDF generation now supports Bangla text.');
  }
}

main();
