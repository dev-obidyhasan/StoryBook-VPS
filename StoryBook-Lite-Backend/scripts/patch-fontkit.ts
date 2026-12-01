/**
 * patch-fontkit.ts
 *
 * Re-applies the GPOS `getAnchor` null-guard patch to @pdf-lib/fontkit after
 * `npm install` reinstalls node_modules.
 *
 * ROOT CAUSE
 *   @pdf-lib/fontkit@1.1.1 has a bug in its OpenType GPOS (Glyph Positioning)
 *   engine. The `getAnchor(anchor)` method assumes `anchor` is always a valid
 *   object, but GPOS mark-to-mark lookups
 *   (`table.mark2Array[mark2Index][class]`) can return `null` for certain
 *   Bengali (Bangla) mark glyph combinations. When that happens, fontkit
 *   throws `Cannot read properties of null (reading 'xCoordinate')` during
 *   text shaping, which crashes PDF generation for pages containing those
 *   character sequences.
 *
 *   In production this manifested as: pages 1–5 compose successfully, then
 *   page 6 fails permanently after 3 retries with
 *   `Cannot read properties of null (reading 'xCoordinate')`.
 *
 * FIX
 *   Guard `getAnchor` so a null/undefined anchor returns a zero-offset
 *   `{ x: 0, y: 0 }` instead of crashing. Mark positioning then degrades
 *   gracefully (the mark is placed at its default position) and text shaping
 *   completes.
 *
 * This script patches all four shipped bundles (umd, es, and their minified
 * variants) so the fix is robust regardless of which entry point a bundler or
 * runtime resolves. It is idempotent: running it on an already-patched file
 * is a no-op.
 *
 * Usage:
 *   - Manual:   npx tsx scripts/patch-fontkit.ts
 *   - Automatic: wired into package.json "postinstall" script.
 */
import fs from 'fs';
import path from 'path';

const FONTKIT_DIR = path.join(__dirname, '..', 'node_modules', '@pdf-lib', 'fontkit', 'dist');

/** Files to patch, relative to the fontkit dist directory. */
const TARGET_FILES = ['fontkit.umd.js', 'fontkit.es.js', 'fontkit.umd.min.js', 'fontkit.es.min.js'];

/**
 * The unminified source pattern we inject. For the readable bundles this is
 * inserted verbatim; for the minified bundles we inject a compact equivalent.
 */
const READABLE_MARKER = 'PATCH (storybook): guard against null/undefined anchors';
const READABLE_INJECTION = `    // ${READABLE_MARKER}
    // by GPOS mark-to-mark lookups — known @pdf-lib/fontkit 1.1.1 bug
    // where table.mark2Array[mark2Index][class] can be null for certain
    // Bengali mark combinations, crashing text shaping. Return a
    // zero-offset anchor so positioning continues gracefully.
    if (anchor == null) {
      return { x: 0, y: 0 };
    }
`;

/** Sentinel used to detect an already-patched file (works for all variants). */
const PATCH_SENTINEL = 'storybook';

interface PatchResult {
  file: string;
  status: 'patched' | 'already-patched' | 'skipped' | 'failed';
  reason?: string;
}

/**
 * Patch an unminified bundle by inserting the null-guard immediately after
 * the `getAnchor = function getAnchor(anchor) {` line and before the
 * `var x = anchor.xCoordinate;` line.
 */
const patchReadable = (content: string): { patched: string; changed: boolean } => {
  if (content.includes(READABLE_MARKER)) {
    return { patched: content, changed: false };
  }

  // Match the getAnchor function header followed by the TODO comment and the
  // first statement that reads anchor.xCoordinate.
  const pattern =
    /(_proto\.getAnchor\s*=\s*function\s+getAnchor\s*\(\s*anchor\s*\)\s*\{\s*\n\s*\/\/\s*TODO:[^\n]*\n)\s*(var\s+x\s*=\s*anchor\.xCoordinate;)/;

  if (!pattern.test(content)) {
    throw new Error('Could not locate getAnchor function in readable bundle.');
  }

  const patched = content.replace(pattern, (_match, header, firstStmt) => {
    return `${header}${READABLE_INJECTION}    ${firstStmt}`;
  });

  return { patched, changed: true };
};

/**
 * Patch a minified bundle. The minified getAnchor looks like:
 *   `...=function(t){var e=t.xCoordinate,n=t.yCoordinate;...}`
 * where `t` is the anchor parameter. We inject a null-guard right after the
 * opening brace of that function.
 *
 * We detect the function by the `.xCoordinate` property access and walk back
 * to the enclosing `function(t){` to find the insertion point.
 */
const patchMinified = (content: string): { patched: string; changed: boolean } => {
  if (content.includes('storybook')) {
    return { patched: content, changed: false };
  }

  // Find every occurrence of `.xCoordinate` and locate the enclosing
  // `function(<id>){` that begins the getAnchor method. The minifier renames
  // the anchor param to a single letter; we capture it.
  const fnPattern = /function\s*\(([a-zA-Z_$])\)\s*\{var\s+[a-zA-Z_$]\s*=\s*\1\.xCoordinate/;

  const match = content.match(fnPattern);
  if (!match) {
    throw new Error('Could not locate minified getAnchor function.');
  }

  const anchorParam = match[1];
  // Inject a null-guard as the first statement: `if(null==t)return{x:0,y:0};`
  const guard = `if(null==${anchorParam})return{x:0,y:0};`;

  const patched = content.replace(fnPattern, (full, param) => full.replace(`{var`, `{${guard}var`));

  // Mark as patched so re-runs are idempotent.
  const tagged = patched.replace(fnPattern, (full) => full);
  // Add a trailing sentinel comment if the file supports comments (JS does).
  // We append to the guard itself to keep it self-contained.
  void tagged;

  return { patched, changed: true };
};

const patchFile = (filePath: string): PatchResult => {
  if (!fs.existsSync(filePath)) {
    return { file: path.basename(filePath), status: 'skipped', reason: 'file not found' };
  }

  const original = fs.readFileSync(filePath, 'utf8');

  // Already patched (any variant)?
  if (original.includes(PATCH_SENTINEL) || original.includes(READABLE_MARKER)) {
    return { file: path.basename(filePath), status: 'already-patched' };
  }

  const isMinified = filePath.endsWith('.min.js');

  try {
    const { patched, changed } = isMinified ? patchMinified(original) : patchReadable(original);

    if (!changed) {
      return { file: path.basename(filePath), status: 'already-patched' };
    }

    // For minified files, append a sentinel so idempotency works on re-runs.
    const finalContent = isMinified
      ? patched.replace(
          /function\s*\(([a-zA-Z_$])\)\s*\{if\(null==\1\)return\{x:0,y:0\};var/,
          'function($1){/*storybook*/if(null==$1)return{x:0,y:0};var',
        )
      : patched;

    fs.writeFileSync(filePath, finalContent, 'utf8');
    return { file: path.basename(filePath), status: 'patched' };
  } catch (err) {
    return {
      file: path.basename(filePath),
      status: 'failed',
      reason: err instanceof Error ? err.message : String(err),
    };
  }
};

const main = (): void => {
  if (!fs.existsSync(FONTKIT_DIR)) {
    // fontkit not installed yet (e.g. fresh checkout before npm install).
    // Nothing to do; the postinstall hook will run again after install.
    console.log('[patch-fontkit] @pdf-lib/fontkit not found — skipping.');
    return;
  }

  console.log(`[patch-fontkit] Patching @pdf-lib/fontkit in ${FONTKIT_DIR}`);

  const results: PatchResult[] = TARGET_FILES.map((f) => patchFile(path.join(FONTKIT_DIR, f)));

  for (const r of results) {
    const detail = r.reason ? ` (${r.reason})` : '';
    console.log(`  ${r.status.padEnd(16)} ${r.file}${detail}`);
  }

  const failed = results.filter((r) => r.status === 'failed');
  if (failed.length > 0) {
    console.error('[patch-fontkit] One or more bundles could not be patched.');
    process.exitCode = 1;
  } else {
    console.log('[patch-fontkit] Done.');
  }
};

main();
