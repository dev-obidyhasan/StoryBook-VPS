/**
 * Ambient type declaration for @pdf-lib/fontkit.
 *
 * The package ships its own runtime but (in some setups) no bundled
 * TypeScript declarations. This declaration uses `any` for the plugin
 * instance so it is assignable to pdf-lib's `PDFDocument.registerFontkit()`
 * parameter (which expects a `Fontkit`-shaped object) regardless of the
 * exact internal shape.
 *
 * Once @pdf-lib/fontkit is installed, its own bundled types (if present)
 * will take precedence over this ambient declaration.
 */
declare module '@pdf-lib/fontkit' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fontkit: any;
  export default fontkit;
}
