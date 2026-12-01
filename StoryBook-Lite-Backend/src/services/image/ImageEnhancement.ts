import sharp from 'sharp';

export type EnhancementSettings = {
  brightness: number;
  contrast: number;
  exposure: number;
  gamma: number;
  shadows: number;
  highlights: number;
  saturation: number;
  sharpness: number;
  temperature: number;
};

export const DEFAULT_ENHANCEMENT_SETTINGS: EnhancementSettings = {
  brightness: 0,
  contrast: 0,
  exposure: 0,
  gamma: 1,
  shadows: 0,
  highlights: 0,
  saturation: 0,
  sharpness: 0,
  temperature: 0,
};

export const ENHANCEMENT_PRESETS: Record<string, EnhancementSettings> = {
  original: { ...DEFAULT_ENHANCEMENT_SETTINGS },
  printLight: {
    brightness: 0.08,
    contrast: 0.02,
    exposure: 0.08,
    gamma: 0.98,
    shadows: 0.18,
    highlights: -0.04,
    saturation: 0,
    sharpness: 0.15,
    temperature: 0,
  },
  brightPrint: {
    brightness: 0.12,
    contrast: 0.03,
    exposure: 0.12,
    gamma: 0.97,
    shadows: 0.22,
    highlights: -0.06,
    saturation: 0.02,
    sharpness: 0.18,
    temperature: 0,
  },
  shadowDetail: {
    brightness: 0.04,
    contrast: -0.01,
    exposure: 0.03,
    gamma: 0.96,
    shadows: 0.35,
    highlights: -0.1,
    saturation: 0,
    sharpness: 0.12,
    temperature: 0,
  },
  softPrint: {
    brightness: 0.06,
    contrast: -0.06,
    exposure: 0.05,
    gamma: 0.99,
    shadows: 0.16,
    highlights: -0.08,
    saturation: -0.03,
    sharpness: 0.04,
    temperature: 0.02,
  },
  vividPrint: {
    brightness: 0.05,
    contrast: 0.08,
    exposure: 0.04,
    gamma: 0.98,
    shadows: 0.16,
    highlights: -0.04,
    saturation: 0.12,
    sharpness: 0.2,
    temperature: 0.01,
  },
};

const clamp = (value: number, min = 0, max = 255) => Math.min(max, Math.max(min, value));
const clampRange = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const normalizeEnhancementSettings = (
  input?: Partial<EnhancementSettings> | null,
): EnhancementSettings => {
  const s = { ...DEFAULT_ENHANCEMENT_SETTINGS, ...(input || {}) };
  return {
    brightness: clampRange(Number(s.brightness) || 0, -0.3, 0.3),
    contrast: clampRange(Number(s.contrast) || 0, -0.3, 0.3),
    exposure: clampRange(Number(s.exposure) || 0, -0.5, 0.5),
    gamma: clampRange(Number(s.gamma) || 1, 0.7, 1.3),
    shadows: clampRange(Number(s.shadows) || 0, -0.5, 0.5),
    highlights: clampRange(Number(s.highlights) || 0, -0.5, 0.5),
    saturation: clampRange(Number(s.saturation) || 0, -0.5, 0.5),
    sharpness: clampRange(Number(s.sharpness) || 0, 0, 1),
    temperature: clampRange(Number(s.temperature) || 0, -0.25, 0.25),
  };
};

export const hasEnhancement = (settings: EnhancementSettings) =>
  Object.entries(settings).some(([key, value]) => value !== (key === 'gamma' ? 1 : 0));

/** Processes a copy of the source; the uploaded source is never written to. */
export const enhanceImage = async (
  input: Buffer,
  rawSettings: Partial<EnhancementSettings>,
): Promise<Buffer> => {
  const settings = normalizeEnhancementSettings(rawSettings);
  if (!hasEnhancement(settings)) return input;
  const decoded = await sharp(input).rotate().raw().toBuffer({ resolveWithObject: true });
  const pixels = Buffer.from(decoded.data);
  const exposure = Math.pow(2, settings.exposure);
  const brightness = settings.brightness * 255;
  const contrastFactor = (1 + settings.contrast) * (1 + settings.contrast);
  const saturationFactor = 1 + settings.saturation;

  for (let i = 0; i < pixels.length; i += decoded.info.channels) {
    if (decoded.info.channels < 3) continue;
    let r = pixels[i];
    let g = pixels[i + 1];
    let b = pixels[i + 2];
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const shadowWeight = Math.max(0, 1 - luminance * 2);
    const highlightWeight = Math.max(0, luminance * 2 - 1);
    r = r * exposure + brightness;
    g = g * exposure + brightness;
    b = b * exposure + brightness;
    r = 128 + (r - 128) * contrastFactor;
    g = 128 + (g - 128) * contrastFactor;
    b = 128 + (b - 128) * contrastFactor;
    const shadowLift = settings.shadows * 255 * shadowWeight;
    const highlightAdjust = settings.highlights * 255 * highlightWeight;
    r += shadowLift + highlightAdjust;
    g += shadowLift + highlightAdjust;
    b += shadowLift + highlightAdjust;
    const gamma = Math.max(0.01, settings.gamma);
    r = 255 * Math.pow(clamp(r) / 255, gamma);
    g = 255 * Math.pow(clamp(g) / 255, gamma);
    b = 255 * Math.pow(clamp(b) / 255, gamma);
    const mid = (r + g + b) / 3;
    r = mid + (r - mid) * saturationFactor;
    g = mid + (g - mid) * saturationFactor;
    b = mid + (b - mid) * saturationFactor;
    r += settings.temperature * 255;
    b -= settings.temperature * 255;
    pixels[i] = clamp(r);
    pixels[i + 1] = clamp(g);
    pixels[i + 2] = clamp(b);
  }

  let output = sharp(pixels, { raw: decoded.info }).withMetadata();
  if (settings.sharpness > 0) output = output.sharpen({ sigma: 0.5 + settings.sharpness * 1.5 });
  return output.png({ compressionLevel: 6 }).toBuffer();
};
