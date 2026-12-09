/**
 * @module src/lib/cover-palette
 * @scope Client-side offscreen 2D canvas cover color extraction (`extractCoverPaletteFromImage`), chroma-weighted pixel quantization (`extractCoverPaletteFromPixels`), perceptual WCAG relative-luminance targeting (`getRelativeLuminance`, `hslToHexAtTargetLuminance`), band-pass saturation compression & inverse vividness scaling (`rgbToHsl`, `hslToHex`), and bounded in-memory LRU caching (`getCachedCoverPalette`, `clearCoverPaletteCache`) powering theme-adaptive auras on `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview`.
 * @invariant Sample only already-loaded same-origin or IndexedDB `blob:` cover `<img>` elements at `SAMPLE_GRID_SIZE` with zero network requests and zero persistent disk storage (`BoundedLruCache` bounded to `MAX_COVER_PALETTE_CACHE_ENTRIES`); normalize extracted hues into separate Light-card ink targets (`Y = 0.24/0.28`) and Dark/Sepia-card glow targets (`Y = 0.31/0.25`) with `[0.52, 0.82]` / `[0.46, 0.74]` saturation compression and `[0.78, 1.0]` inverse vividness `intensity`; suppress monochrome/low-saturation covers cleanly (`null`); and fail closed inside `try/catch` when `getContext('2d')` is unavailable or `getImageData` fails.
 * @rationale Targeting WCAG relative luminance separately for Light (`#ffffff`) and Dark/Sepia (`#1c1917`/`#3c281e`) surfaces prevents pale gold covers from vanishing on light paper and deep navy/crimson covers from vanishing on dark surfaces while band-pass chroma compression keeps ultra-vivid artwork from blowing out cards.
 * @adr ADR-060, ADR-080
 */

import { BoundedLruCache } from '@/lib/bounded-lru';

export interface CoverAuraPalette {
  lightPrimary: string;
  lightSecondary: string;
  darkPrimary: string;
  darkSecondary: string;
  intensity: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export const SAMPLE_GRID_SIZE = 16;
export const MAX_COVER_PALETTE_CACHE_ENTRIES = 200;

export const LIGHT_PRIMARY_TARGET_LUMINANCE = 0.24;
export const LIGHT_SECONDARY_TARGET_LUMINANCE = 0.28;
export const DARK_PRIMARY_TARGET_LUMINANCE = 0.31;
export const DARK_SECONDARY_TARGET_LUMINANCE = 0.25;
export const MIN_AURA_INTENSITY = 0.78;
export const MAX_AURA_INTENSITY = 1.0;

const MIN_ALPHA = 128;
const MIN_LUMINANCE = 0.12;
const MAX_LUMINANCE = 0.90;
const MIN_SATURATION = 0.18;
const MIN_CHROMATIC_PIXELS = 6;
const MIN_CHROMATIC_RATIO = 0.04;

const PRIMARY_COMPRESSED_MIN_SAT = 0.52;
const PRIMARY_COMPRESSED_MAX_SAT = 0.82;
const SECONDARY_COMPRESSED_MIN_SAT = 0.46;
const SECONDARY_COMPRESSED_MAX_SAT = 0.74;

const SECONDARY_MIN_HUE_DELTA = 28;
const SECONDARY_MIN_RGB_DIST_SQ = 55 * 55;
const SECONDARY_MIN_WEIGHT_RATIO = 0.18;
const LUMINANCE_SOLVE_STEPS = 12;

interface ColorBucket {
  sumR: number;
  sumG: number;
  sumB: number;
  count: number;
  weight: number;
}

interface PaletteCacheEntry {
  palette: CoverAuraPalette | null;
}

const coverPaletteCache = new BoundedLruCache<string, PaletteCacheEntry>({
  maxEntries: MAX_COVER_PALETTE_CACHE_ENTRIES,
});

let sharedSampleCanvas: HTMLCanvasElement | null = null;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toHexByte(channel: number): string {
  return clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0');
}

function circularHueDelta(aDeg: number, bDeg: number): number {
  const diff = Math.abs(aDeg - bDeg) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function linearizeSrgbChannel(channel255: number): number {
  const c = clamp(channel255, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Computes WCAG 2.x relative luminance (`[0..1]`) from 8-bit sRGB channels `[0..255]`.
 */
export function getRelativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * linearizeSrgbChannel(r) +
    0.7152 * linearizeSrgbChannel(g) +
    0.0722 * linearizeSrgbChannel(b)
  );
}

function compressSaturation(rawSat: number, minSat: number, maxSat: number): number {
  const scaled = Math.pow(clamp(rawSat, 0, 1), 0.72);
  return clamp(minSat + scaled * (maxSat - minSat), minSat, maxSat);
}

/**
 * Converts 8-bit RGB channels `[0..255]` to `{ h: [0..360), s: [0..1], l: [0..1] }`.
 */
export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h: number;

  if (max === rn) {
    h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
  } else if (max === gn) {
    h = ((bn - rn) / delta + 2) * 60;
  } else {
    h = ((rn - gn) / delta + 4) * 60;
  }

  return { h: (h + 360) % 360, s, l };
}

/**
 * Converts HSL (`h` degrees `[0..360)`, `s` `[0..1]`, `l` `[0..1]`) to `[r, g, b]` in `[0..255]`.
 */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360 / 360;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);

  if (sat === 0) {
    const channel = lig * 255;
    return [channel, channel, channel];
  }

  const hueToRgb = (p: number, q: number, t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;

  return [
    hueToRgb(p, q, hue + 1 / 3) * 255,
    hueToRgb(p, q, hue) * 255,
    hueToRgb(p, q, hue - 1 / 3) * 255,
  ];
}

/**
 * Converts HSL (`h` degrees `[0..360)`, `s` `[0..1]`, `l` `[0..1]`) to lowercase `#rrggbb`.
 */
export function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/**
 * Solves HSL lightness for a hue/saturation pair so the emitted hex hits the requested WCAG luminance.
 */
export function hslToHexAtTargetLuminance(
  h: number,
  s: number,
  targetLuminance: number
): string {
  let low = 0.14;
  let high = 0.86;
  const target = clamp(targetLuminance, 0.02, 0.85);

  for (let step = 0; step < LUMINANCE_SOLVE_STEPS; step += 1) {
    const mid = (low + high) / 2;
    const [r, g, b] = hslToRgb(h, s, mid);
    if (getRelativeLuminance(r, g, b) < target) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return hslToHex(h, s, (low + high) / 2);
}

/**
 * Extracts Light-card ink, Dark/Sepia-card glow, and vividness-scaled intensity from RGBA pixels.
 * Returns `null` for empty, near-monochrome, or low-saturation grayscale engravings.
 */
export function extractCoverPaletteFromPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): CoverAuraPalette | null {
  if (width <= 0 || height <= 0) {
    return null;
  }

  const totalPixels = Math.min(width * height, Math.floor(rgba.length / 4));
  if (totalPixels === 0) {
    return null;
  }

  const buckets = new Map<number, ColorBucket>();
  let opaqueCount = 0;
  let chromaticCount = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const offset = i * 4;
    const alpha = rgba[offset + 3];
    if (alpha < MIN_ALPHA) continue;

    opaqueCount += 1;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];

    const { s, l } = rgbToHsl(r, g, b);
    if (s < MIN_SATURATION || l < MIN_LUMINANCE || l > MAX_LUMINANCE) {
      continue;
    }

    chromaticCount += 1;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const weight = (0.4 + s * 1.4) * (1 - Math.abs(l - 0.5) * 1.1);

    const existing = buckets.get(key);
    if (existing) {
      existing.sumR += r;
      existing.sumG += g;
      existing.sumB += b;
      existing.count += 1;
      existing.weight += weight;
    } else {
      buckets.set(key, {
        sumR: r,
        sumG: g,
        sumB: b,
        count: 1,
        weight,
      });
    }
  }

  if (
    opaqueCount === 0 ||
    chromaticCount < MIN_CHROMATIC_PIXELS ||
    chromaticCount / opaqueCount < MIN_CHROMATIC_RATIO ||
    buckets.size === 0
  ) {
    return null;
  }

  const ranked = Array.from(buckets.values()).sort((a, b) => b.weight - a.weight);
  const top = ranked[0];
  const topAvgR = top.sumR / top.count;
  const topAvgG = top.sumG / top.count;
  const topAvgB = top.sumB / top.count;
  const topHsl = rgbToHsl(topAvgR, topAvgG, topAvgB);

  const primaryHue = topHsl.h;
  const primarySat = compressSaturation(
    topHsl.s,
    PRIMARY_COMPRESSED_MIN_SAT,
    PRIMARY_COMPRESSED_MAX_SAT
  );

  let secondaryHue = (primaryHue + 14) % 360;
  let secondarySat = clamp(primarySat * 0.9, SECONDARY_COMPRESSED_MIN_SAT, SECONDARY_COMPRESSED_MAX_SAT);
  const minSecondaryWeight = top.weight * SECONDARY_MIN_WEIGHT_RATIO;

  for (let i = 1; i < ranked.length; i += 1) {
    const candidate = ranked[i];
    if (candidate.count < 2 || candidate.weight < minSecondaryWeight) continue;

    const avgR = candidate.sumR / candidate.count;
    const avgG = candidate.sumG / candidate.count;
    const avgB = candidate.sumB / candidate.count;
    const candidateHsl = rgbToHsl(avgR, avgG, avgB);

    const dr = avgR - topAvgR;
    const dg = avgG - topAvgG;
    const db = avgB - topAvgB;
    const rgbDistSq = dr * dr + dg * dg + db * db;
    const hueDelta = circularHueDelta(candidateHsl.h, primaryHue);

    if (hueDelta >= SECONDARY_MIN_HUE_DELTA || rgbDistSq >= SECONDARY_MIN_RGB_DIST_SQ) {
      secondaryHue = candidateHsl.h;
      secondarySat = compressSaturation(
        candidateHsl.s,
        SECONDARY_COMPRESSED_MIN_SAT,
        SECONDARY_COMPRESSED_MAX_SAT
      );
      break;
    }
  }

  const intensity = Number(
    clamp(1.08 - topHsl.s * 0.3, MIN_AURA_INTENSITY, MAX_AURA_INTENSITY).toFixed(2)
  );

  return {
    lightPrimary: hslToHexAtTargetLuminance(primaryHue, primarySat, LIGHT_PRIMARY_TARGET_LUMINANCE),
    lightSecondary: hslToHexAtTargetLuminance(
      secondaryHue,
      secondarySat,
      LIGHT_SECONDARY_TARGET_LUMINANCE
    ),
    darkPrimary: hslToHexAtTargetLuminance(primaryHue, primarySat, DARK_PRIMARY_TARGET_LUMINANCE),
    darkSecondary: hslToHexAtTargetLuminance(
      secondaryHue,
      secondarySat,
      DARK_SECONDARY_TARGET_LUMINANCE
    ),
    intensity,
  };
}

/**
 * Looks up a cached cover palette by key without touching DOM/canvas APIs.
 * Returns `undefined` on cache miss, `null` when a scanned cover was monochrome, or the extracted palette.
 */
export function getCachedCoverPalette(cacheKey?: string): CoverAuraPalette | null | undefined {
  if (!cacheKey) return undefined;
  return coverPaletteCache.get(cacheKey)?.palette;
}

/**
 * Downsamples an already-loaded HTML `<img>` element onto an offscreen `16x16` canvas
 * and extracts its chromatic aura palette cleanly into the bounded in-memory LRU cache.
 */
export function extractCoverPaletteFromImage(
  img: HTMLImageElement,
  cacheKey?: string
): CoverAuraPalette | null {
  if (cacheKey) {
    const cached = coverPaletteCache.get(cacheKey);
    if (cached !== undefined) {
      return cached.palette;
    }
  }

  if (
    typeof document === 'undefined' ||
    !img ||
    !img.complete ||
    img.naturalWidth <= 0 ||
    img.naturalHeight <= 0
  ) {
    return null;
  }

  try {
    if (!sharedSampleCanvas) {
      sharedSampleCanvas = document.createElement('canvas');
      sharedSampleCanvas.width = SAMPLE_GRID_SIZE;
      sharedSampleCanvas.height = SAMPLE_GRID_SIZE;
    }

    const ctx = sharedSampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return null;
    }

    ctx.clearRect(0, 0, SAMPLE_GRID_SIZE, SAMPLE_GRID_SIZE);
    ctx.drawImage(img, 0, 0, SAMPLE_GRID_SIZE, SAMPLE_GRID_SIZE);
    const imageData = ctx.getImageData(0, 0, SAMPLE_GRID_SIZE, SAMPLE_GRID_SIZE);
    const palette = extractCoverPaletteFromPixels(
      imageData.data,
      SAMPLE_GRID_SIZE,
      SAMPLE_GRID_SIZE
    );

    if (cacheKey) {
      coverPaletteCache.set(cacheKey, { palette });
    }

    return palette;
  } catch {
    return null;
  }
}

/**
 * Clears the bounded in-memory cover palette LRU cache (primarily for deterministic tests).
 */
export function clearCoverPaletteCache(): void {
  coverPaletteCache.clear();
}
