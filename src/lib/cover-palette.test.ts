import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SAMPLE_GRID_SIZE,
  MAX_COVER_PALETTE_CACHE_ENTRIES,
  LIGHT_PRIMARY_TARGET_LUMINANCE,
  DARK_PRIMARY_TARGET_LUMINANCE,
  MIN_AURA_INTENSITY,
  MAX_AURA_INTENSITY,
  rgbToHsl,
  hslToRgb,
  hslToHex,
  getRelativeLuminance,
  hslToHexAtTargetLuminance,
  extractCoverPaletteFromPixels,
  getCachedCoverPalette,
  extractCoverPaletteFromImage,
  clearCoverPaletteCache,
} from './cover-palette';

function buildSolidBuffer(
  width: number,
  height: number,
  fill: [number, number, number, number]
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const offset = i * 4;
    buf[offset] = fill[0];
    buf[offset + 1] = fill[1];
    buf[offset + 2] = fill[2];
    buf[offset + 3] = fill[3];
  }
  return buf;
}

function hexLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return getRelativeLuminance(r, g, b);
}

describe('cover-palette', () => {
  beforeEach(() => {
    clearCoverPaletteCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearCoverPaletteCache();
  });

  it('converts between RGB and HSL accurately and computes WCAG relative luminance', () => {
    const red = rgbToHsl(220, 38, 38);
    expect(red.h).toBeCloseTo(0, 0);
    expect(red.s).toBeGreaterThan(0.7);
    expect(red.l).toBeCloseTo(0.506, 2);

    const green = rgbToHsl(34, 197, 94);
    expect(green.h).toBeCloseTo(142, 0);

    const blue = rgbToHsl(59, 130, 246);
    expect(blue.h).toBeCloseTo(217, 0);

    const gray = rgbToHsl(128, 128, 128);
    expect(gray.s).toBe(0);
    expect(hslToHex(0, 0, 0.5)).toBe('#808080');
    expect(hslToHex(210, 0.8, 0.5)).toBe('#197fe6');
    expect(hslToRgb(120, 0, 0.5)).toEqual([127.5, 127.5, 127.5]);

    expect(getRelativeLuminance(0, 0, 0)).toBe(0);
    expect(getRelativeLuminance(255, 255, 255)).toBeCloseTo(1, 5);
    expect(getRelativeLuminance(255, 255, 0)).toBeGreaterThan(getRelativeLuminance(0, 0, 255));

    const solvedYellow = hslToHexAtTargetLuminance(55, 0.65, LIGHT_PRIMARY_TARGET_LUMINANCE);
    const solvedBlue = hslToHexAtTargetLuminance(235, 0.65, LIGHT_PRIMARY_TARGET_LUMINANCE);
    expect(hexLuminance(solvedYellow)).toBeCloseTo(LIGHT_PRIMARY_TARGET_LUMINANCE, 1);
    expect(hexLuminance(solvedBlue)).toBeCloseTo(LIGHT_PRIMARY_TARGET_LUMINANCE, 1);
  });

  it('returns null for invalid, transparent, monochrome B&W, or speck-only pixel buffers', () => {
    expect(extractCoverPaletteFromPixels(new Uint8ClampedArray(), 0, 16)).toBeNull();
    expect(extractCoverPaletteFromPixels(new Uint8ClampedArray(), 16, 16)).toBeNull();

    expect(
      extractCoverPaletteFromPixels(buildSolidBuffer(16, 16, [180, 40, 40, 0]), 16, 16)
    ).toBeNull();

    const bwBuffer = buildSolidBuffer(16, 16, [248, 246, 240, 255]);
    for (let i = 0; i < 40; i += 1) {
      bwBuffer[i * 4] = 20;
      bwBuffer[i * 4 + 1] = 20;
      bwBuffer[i * 4 + 2] = 20;
    }
    expect(extractCoverPaletteFromPixels(bwBuffer, 16, 16)).toBeNull();

    const speckBuffer = buildSolidBuffer(16, 16, [130, 130, 130, 255]);
    for (let i = 0; i < 3; i += 1) {
      speckBuffer[i * 4] = 220;
      speckBuffer[i * 4 + 1] = 40;
      speckBuffer[i * 4 + 2] = 40;
    }
    expect(extractCoverPaletteFromPixels(speckBuffer, 16, 16)).toBeNull();
  });

  it('produces Light ink and brighter Dark/Sepia glow variants for distinct two-tone covers', () => {
    const buf = buildSolidBuffer(16, 16, [242, 236, 224, 255]);
    for (let i = 0; i < 40; i += 1) {
      const o = i * 4;
      buf[o] = 185;
      buf[o + 1] = 28;
      buf[o + 2] = 28;
    }
    for (let i = 40; i < 64; i += 1) {
      const o = i * 4;
      buf[o] = 30;
      buf[o + 1] = 64;
      buf[o + 2] = 175;
    }

    const palette = extractCoverPaletteFromPixels(buf, 16, 16);
    expect(palette).not.toBeNull();
    expect(palette?.lightPrimary).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette?.lightSecondary).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette?.darkPrimary).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette?.darkSecondary).toMatch(/^#[0-9a-f]{6}$/);
    expect(hexLuminance(palette!.lightPrimary)).toBeCloseTo(LIGHT_PRIMARY_TARGET_LUMINANCE, 1);
    expect(hexLuminance(palette!.darkPrimary)).toBeCloseTo(DARK_PRIMARY_TARGET_LUMINANCE, 1);
    expect(hexLuminance(palette!.darkPrimary)).toBeGreaterThan(hexLuminance(palette!.lightPrimary));
  });

  it('compresses vividness gaps so quiet vintage bindings get higher intensity than neon covers', () => {
    // Pale golden-ochre vintage cloth cover (moderate/low saturation ~0.30, bright value)
    const vintageGold = buildSolidBuffer(16, 16, [215, 195, 138, 255]);
    const vintagePalette = extractCoverPaletteFromPixels(vintageGold, 16, 16);

    // Hyper-saturated crimson/orange cover (saturation ~1.0)
    const neonOrange = buildSolidBuffer(16, 16, [255, 68, 0, 255]);
    const neonPalette = extractCoverPaletteFromPixels(neonOrange, 16, 16);

    expect(vintagePalette).not.toBeNull();
    expect(neonPalette).not.toBeNull();
    expect(vintagePalette!.intensity).toBeGreaterThan(neonPalette!.intensity);
    expect(neonPalette!.intensity).toBeGreaterThanOrEqual(MIN_AURA_INTENSITY);
    expect(vintagePalette!.intensity).toBeLessThanOrEqual(MAX_AURA_INTENSITY);

    // Even a pale gold cover retains crisp watercolor contrast target on Light cards (Y ~ 0.24)
    expect(hexLuminance(vintagePalette!.lightPrimary)).toBeCloseTo(
      LIGHT_PRIMARY_TARGET_LUMINANCE,
      1
    );
    // And single-hue covers harmonize distinct secondary hue
    expect(vintagePalette?.lightPrimary).not.toBe(vintagePalette?.lightSecondary);
  });

  it('extracts and memoizes palettes from loaded HTMLImageElement canvases and fails closed cleanly on errors', () => {
    const sampleBuf = buildSolidBuffer(SAMPLE_GRID_SIZE, SAMPLE_GRID_SIZE, [20, 120, 180, 255]);
    const drawImageMock = vi.fn();
    const clearRectMock = vi.fn();
    const getImageDataMock = vi.fn(() => ({ data: sampleBuf }));

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: clearRectMock,
      drawImage: drawImageMock,
      getImageData: getImageDataMock,
    } as unknown as CanvasRenderingContext2D);

    const loadingImg = { complete: false, naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement;
    expect(extractCoverPaletteFromImage(loadingImg, '1342:loading')).toBeNull();
    expect(drawImageMock).not.toHaveBeenCalled();

    const readyImg = {
      complete: true,
      naturalWidth: 200,
      naturalHeight: 300,
    } as HTMLImageElement;
    const first = extractCoverPaletteFromImage(readyImg, '1342:https://example.com/a.jpg');
    expect(first).not.toBeNull();
    expect(drawImageMock).toHaveBeenCalledTimes(1);
    expect(getCachedCoverPalette('1342:https://example.com/a.jpg')).toEqual(first);
    expect(getCachedCoverPalette('')).toBeUndefined();

    const second = extractCoverPaletteFromImage(readyImg, '1342:https://example.com/a.jpg');
    expect(second).toEqual(first);
    expect(drawImageMock).toHaveBeenCalledTimes(1);

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
    expect(extractCoverPaletteFromImage(readyImg, '1342:null-ctx')).toBeNull();

    getImageDataMock.mockImplementationOnce(() => {
      throw new Error('SecurityError: tainted canvas');
    });
    expect(extractCoverPaletteFromImage(readyImg, '1342:tainted')).toBeNull();
  });

  it('evicts oldest entries cleanly once cache reaches MAX_COVER_PALETTE_CACHE_ENTRIES', () => {
    const sampleBuf = buildSolidBuffer(SAMPLE_GRID_SIZE, SAMPLE_GRID_SIZE, [200, 90, 40, 255]);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: sampleBuf })),
    } as unknown as CanvasRenderingContext2D);

    const readyImg = {
      complete: true,
      naturalWidth: 100,
      naturalHeight: 150,
    } as HTMLImageElement;

    for (let i = 0; i <= MAX_COVER_PALETTE_CACHE_ENTRIES; i += 1) {
      extractCoverPaletteFromImage(readyImg, `book:${i}`);
    }

    expect(getCachedCoverPalette('book:0')).toBeUndefined();
    expect(getCachedCoverPalette(`book:${MAX_COVER_PALETTE_CACHE_ENTRIES}`)).not.toBeNull();
  });
});
