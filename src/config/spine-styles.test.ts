import { describe, it, expect } from 'vitest';
import {
  SPINE_PALETTES,
  SPINE_BINDING_ARCHETYPES,
  SPINE_MATERIAL_TEXTURES,
  resolveSpineVisualSpec,
  resolveSpineGenreFamily,
  resolveShelfRowLayout,
  resolveSpineFormatBadgeLabel,
} from './spine-styles';

describe('spine-styles', () => {
  it('resolves format badge labels only for special rich archive formats (omitting TXT)', () => {
    expect(resolveSpineFormatBadgeLabel('epub')).toBe('EPUB');
    expect(resolveSpineFormatBadgeLabel('html_zip')).toBe('HTML');
    expect(resolveSpineFormatBadgeLabel('txt')).toBeNull();
    expect(resolveSpineFormatBadgeLabel(undefined)).toBeNull();
    expect(resolveSpineFormatBadgeLabel('none')).toBeNull();
  });

  it('exposes 8 theme-adaptive cloth swatches with balanced surfaces, 4 fine-press finishes, and 5 material textures', () => {
    expect(SPINE_PALETTES).toHaveLength(8);
    expect(SPINE_BINDING_ARCHETYPES).toEqual([
      'fine-press',
      'debossed-groove',
      'classic-rule',
      'quarter-bound',
    ]);
    expect(SPINE_MATERIAL_TEXTURES).toEqual([
      'vellum',
      'laid-paper',
      'buckram',
      'canvas',
      'leather',
    ]);

    let lightCount = 0;
    let darkCount = 0;

    for (const palette of SPINE_PALETTES) {
      expect(palette.swatchClass).toMatch(/^spine-swatch-/);
      expect(palette.name.length).toBeGreaterThan(0);
      expect(palette.accent.length).toBeGreaterThan(0);
      if (palette.isLightSurface) {
        lightCount += 1;
      } else {
        darkCount += 1;
      }
    }

    expect(lightCount).toBe(5);
    expect(darkCount).toBe(3);
  });

  it('classifies book subjects and bookshelves into editorial genre families with fallback', () => {
    expect(
      resolveSpineGenreFamily({ subjects: ['Gothic Fiction', 'Vampires'], bookshelves: [] })
    ).toBe('gothic-mystery');
    expect(
      resolveSpineGenreFamily({ subjects: ['Physics -- Astronomy'], bookshelves: ['Science'] })
    ).toBe('science-reference');
    expect(
      resolveSpineGenreFamily({ subjects: ['Sea stories', 'Adventure'], bookshelves: [] })
    ).toBe('adventure-fantasy');
    expect(
      resolveSpineGenreFamily({ subjects: ['Greek Philosophy', 'Ancient History'], bookshelves: [] })
    ).toBe('history-philosophy');
    expect(
      resolveSpineGenreFamily({ subjects: ['English Poetry -- 19th Century'], bookshelves: [] })
    ).toBe('poetry-literature');
    expect(
      resolveSpineGenreFamily({ subjects: ['Cookbooks'], bookshelves: ['Miscellaneous'] })
    ).toBe('general');
    expect(resolveSpineGenreFamily({})).toBe('general');
  });

  it('derives deterministic bounded spine dimensions, genre-paired materiality, title scales, and line clamping', () => {
    const sampleGenres = [
      ['Gothic Fiction'],
      ['Science', 'Physics'],
      ['Adventure', 'Fantasy'],
      ['History', 'Philosophy'],
      ['Poetry', 'Fiction'],
      [],
    ];

    const sampleBooks = Array.from({ length: 48 }, (_, idx) => ({
      id: idx + 1,
      title:
        idx % 2 === 0
          ? `Long Classic Title Volume Number ${idx + 1} Complete`
          : `Short ${idx}`,
      authors: [{ name: `Author ${idx}` }],
      subjects: sampleGenres[idx % sampleGenres.length],
      bookshelves: [],
      content_format: idx % 4 === 0 ? ('epub' as const) : ('txt' as const),
    }));

    const seenArchetypes = new Set<string>();
    const seenTitleScales = new Set<string>();
    const seenTextures = new Set<string>();
    let sawTwoLineTitle = false;

    for (const book of sampleBooks) {
      const spec = resolveSpineVisualSpec(book);
      expect(SPINE_PALETTES).toContain(spec.palette);
      expect(SPINE_BINDING_ARCHETYPES).toContain(spec.archetype);
      expect(SPINE_MATERIAL_TEXTURES).toContain(spec.materialTexture);
      expect(spec.textureClass).toBe(`spine-texture-${spec.materialTexture}`);
      expect(spec.textureOffsetPx).toBeGreaterThanOrEqual(0);
      expect(spec.textureOffsetPx).toBeLessThan(24);
      expect(spec.heightPx).toBeGreaterThanOrEqual(236);
      expect(spec.heightPx).toBeLessThanOrEqual(280);
      expect(spec.widthPx).toBeGreaterThanOrEqual(42);
      expect(spec.widthPx).toBeLessThanOrEqual(58);
      expect(['pocket', 'standard', 'folio']).toContain(spec.titleScale);
      expect(resolveSpineVisualSpec(book)).toEqual(spec);

      seenArchetypes.add(spec.archetype);
      seenTitleScales.add(spec.titleScale);
      seenTextures.add(spec.materialTexture);
      if (spec.titleLines === 2) {
        sawTwoLineTitle = true;
        expect(spec.widthPx).toBeGreaterThanOrEqual(48);
      }
    }

    expect(seenArchetypes.size).toBe(SPINE_BINDING_ARCHETYPES.length);
    expect(seenTitleScales).toEqual(new Set(['pocket', 'standard', 'folio']));
    expect(seenTextures.size).toBe(SPINE_MATERIAL_TEXTURES.length);
    expect(sawTwoLineTitle).toBe(true);
  });

  it('de-duplicates adjacent swatches and textures, computes neighbor depth flags, print-run tones, and multi-directional leans', () => {
    expect(resolveShelfRowLayout([], 10)).toEqual([]);

    // Same modulo IDs and identical genre would collide on swatch and texture without adjacent tie-breaking
    const collidingBooks = [8, 16, 24, 32, 40].map((id, idx) => ({
      id,
      title: `Colliding Volume ${idx}`,
      authors: [{ name: `Author ${idx}` }],
      subjects: ['Poetry', 'Romance'],
      bookshelves: [],
      content_format: 'txt' as const,
    }));

    const collidingLayout = resolveShelfRowLayout(collidingBooks, 12);
    for (let i = 1; i < collidingLayout.length; i += 1) {
      expect(collidingLayout[i].spec.palette.name).not.toBe(
        collidingLayout[i - 1].spec.palette.name
      );
      expect(collidingLayout[i].spec.materialTexture).not.toBe(
        collidingLayout[i - 1].spec.materialTexture
      );
      expect(collidingLayout[i].spec.textureClass).toBe(
        `spine-texture-${collidingLayout[i].spec.materialTexture}`
      );
    }

    // Full-capacity and 1-book rows keep all books upright
    const singleLayout = resolveShelfRowLayout([collidingBooks[0]], 12);
    expect(singleLayout[0].leanDirection).toBe('none');
    expect(singleLayout[0].leanGapPx).toBe(0);

    const fullRowLayout = resolveShelfRowLayout(collidingBooks, collidingBooks.length);
    expect(fullRowLayout.every((item) => item.leanDirection === 'none')).toBe(true);

    // Search deterministic partial rows across seeds to cover right-end, left-end, both-ends, upright, loose pocket, and micro-tilt
    const seenPostures = new Set<string>();
    const seenMicroTilts = new Set<number>();
    const seenToneFilters = new Set<string | undefined>();
    let sawInteriorLean = false;
    let sawHeightDepthPair = false;

    for (let seedOffset = 0; seedOffset < 40; seedOffset += 1) {
      const row = Array.from({ length: 5 }, (_, idx) => ({
        id: 100 + seedOffset * (idx === 0 ? 1 : 7) + idx * 3,
        title: `Edition Title ${seedOffset}-${idx}`,
        authors: [{ name: `Writer ${idx}` }],
        content_format: 'txt' as const,
      }));
      const layout = resolveShelfRowLayout(row, 14);
      seenPostures.add(`${layout[0].leanDirection}:${layout[layout.length - 1].leanDirection}`);

      for (let idx = 0; idx < layout.length; idx += 1) {
        const item = layout[idx];
        seenMicroTilts.add(item.microTiltDeg);
        seenToneFilters.add(item.toneVarianceFilter);
        if (item.leanDirection !== 'none') {
          expect(item.leanGapPx).toBeGreaterThanOrEqual(14);
          expect(item.leanDegrees).toBeGreaterThanOrEqual(5);
          expect(item.microTiltDeg).toBe(0);
          if (idx > 0 && idx < layout.length - 1) {
            sawInteriorLean = true;
          }
        }
        if (item.hasTallerLeftNeighbor && idx > 0) {
          expect(layout[idx - 1].isTallerThanRightNeighbor).toBe(true);
          expect(layout[idx - 1].spec.heightPx).toBeGreaterThan(item.spec.heightPx);
          sawHeightDepthPair = true;
        }
        if (item.isTallerThanLeftNeighbor && idx > 0) {
          expect(item.spec.heightPx).toBeGreaterThan(layout[idx - 1].spec.heightPx);
        }
      }
    }

    expect(seenPostures.has('none:left')).toBe(true);
    expect(seenPostures.has('right:none')).toBe(true);
    expect(seenPostures.has('right:left')).toBe(true);
    expect(seenPostures.has('none:none')).toBe(true);
    expect(seenMicroTilts).toEqual(new Set([-0.5, 0, 0.5]));
    expect(seenToneFilters.size).toBe(5);
    expect(sawInteriorLean).toBe(true);
    expect(sawHeightDepthPair).toBe(true);
  });

  it('handles edge-case negative or non-finite book IDs gracefully', () => {
    const spec = resolveSpineVisualSpec({
      id: -7,
      title: '',
      authors: [],
      content_format: 'html_zip',
    });

    expect(spec.heightPx).toBeGreaterThanOrEqual(236);
    expect(spec.widthPx).toBeGreaterThanOrEqual(42);
    expect(spec.titleLines).toBe(1);
    expect(spec.formatBadgeLabel).toBe('HTML');
    expect(spec.genreFamily).toBe('general');
  });
});
