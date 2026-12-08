import type { CatalogBook } from '@/types/book.types';

export interface SpinePalette {
  name: string;
  swatchClass: string;
  isLightSurface: boolean;
  accent: string;
}

export const SPINE_PALETTES: readonly SpinePalette[] = [
  {
    name: 'oatmeal-sand',
    swatchClass: 'spine-swatch-sand',
    isLightSurface: true,
    accent: '#b07b47',
  },
  {
    name: 'honey-ochre',
    swatchClass: 'spine-swatch-ochre',
    isLightSurface: true,
    accent: '#9f6b24',
  },
  {
    name: 'apricot-terracotta',
    swatchClass: 'spine-swatch-terracotta',
    isLightSurface: true,
    accent: '#8f3f1d',
  },
  {
    name: 'lichen-sage',
    swatchClass: 'spine-swatch-sage',
    isLightSurface: true,
    accent: '#4a5a44',
  },
  {
    name: 'putty-stone',
    swatchClass: 'spine-swatch-stone',
    isLightSurface: true,
    accent: '#635d54',
  },
  {
    name: 'matte-charcoal',
    swatchClass: 'spine-swatch-charcoal',
    isLightSurface: false,
    accent: '#d8c39e',
  },
  {
    name: 'deep-slate',
    swatchClass: 'spine-swatch-slate',
    isLightSurface: false,
    accent: '#d8cfb8',
  },
  {
    name: 'espresso-olive',
    swatchClass: 'spine-swatch-espresso',
    isLightSurface: false,
    accent: '#e2c79a',
  },
];

export type SpineBindingArchetype =
  | 'fine-press'
  | 'debossed-groove'
  | 'classic-rule'
  | 'quarter-bound';

export const SPINE_BINDING_ARCHETYPES: readonly SpineBindingArchetype[] = [
  'fine-press',
  'debossed-groove',
  'classic-rule',
  'quarter-bound',
];

export type SpineGenreFamily =
  | 'gothic-mystery'
  | 'science-reference'
  | 'adventure-fantasy'
  | 'history-philosophy'
  | 'poetry-literature'
  | 'general';

export type SpineMaterialTexture =
  | 'vellum'
  | 'laid-paper'
  | 'buckram'
  | 'canvas'
  | 'leather';

export const SPINE_MATERIAL_TEXTURES: readonly SpineMaterialTexture[] = [
  'vellum',
  'laid-paper',
  'buckram',
  'canvas',
  'leather',
];

export type SpineTitleScale = 'pocket' | 'standard' | 'folio';

export type SpineLeanDirection = 'left' | 'right' | 'none';

export type SpineBookInput = Pick<CatalogBook, 'id' | 'title' | 'authors' | 'content_format'> &
  Partial<Pick<CatalogBook, 'subjects' | 'bookshelves'>>;

export interface SpineVisualSpec {
  palette: SpinePalette;
  archetype: SpineBindingArchetype;
  genreFamily: SpineGenreFamily;
  materialTexture: SpineMaterialTexture;
  textureClass: string;
  textureOffsetPx: number;
  heightPx: number;
  widthPx: number;
  titleLines: 1 | 2;
  titleScale: SpineTitleScale;
  formatBadgeLabel: 'EPUB' | 'HTML' | null;
}

export interface ShelfSpineLayoutItem {
  spec: SpineVisualSpec;
  hasTallerLeftNeighbor: boolean;
  isTallerThanRightNeighbor: boolean;
  isTallerThanLeftNeighbor: boolean;
  leanDirection: SpineLeanDirection;
  leanDegrees: number;
  leanGapPx: number;
  microTiltDeg: number;
  toneVarianceFilter: string | undefined;
}

const TONE_VARIANCE_BUCKETS: readonly (string | undefined)[] = [
  'brightness(0.96) saturate(0.97)',
  'brightness(0.98) saturate(0.99)',
  undefined,
  'brightness(1.02) saturate(1.01)',
  'brightness(1.04) saturate(1.03)',
];

const GENRE_REGEX_GOTHIC =
  /\b(gothic|horror|mystery|mysteries|detective|crime|ghost|vampire|occult|supernatural|thriller|murder|macabre)\b/;
const GENRE_REGEX_SCIENCE =
  /\b(science|scientific|biology|botany|astronomy|physics|chemistry|medicine|medical|mathematics|natural history|geology|zoology|technology|engineering|anatomy|reference|encyclop)\b/;
const GENRE_REGEX_ADVENTURE =
  /\b(adventure|fantasy|science fiction|sci-fi|sea stories|pirate|voyages|expedition|juvenile|children|fairy|mythology|arthurian|western|exploration|travel)\b/;
const GENRE_REGEX_HISTORY =
  /\b(philosophy|history|historical|biography|autobiography|memoirs|religion|theology|politics|political|economics|psychology|psychoanalysis|essays|ethics|law|war|civilization|ancient)\b/;
const GENRE_REGEX_POETRY =
  /\b(poetry|poems|drama|plays|tragedy|comedy|romance|love stories|sonnets|novels|fiction|short stories|literature|satire|classics)\b/;

const GENRE_MATERIAL_AFFINITY: Record<
  SpineGenreFamily,
  { textures: readonly SpineMaterialTexture[]; paletteIndices: readonly number[] }
> = {
  'science-reference': {
    textures: ['vellum', 'laid-paper'],
    paletteIndices: [4, 3, 0, 5],
  },
  'poetry-literature': {
    textures: ['laid-paper', 'vellum'],
    paletteIndices: [0, 4, 2, 3, 1],
  },
  'history-philosophy': {
    textures: ['buckram', 'laid-paper'],
    paletteIndices: [7, 6, 1, 4, 0],
  },
  'adventure-fantasy': {
    textures: ['canvas', 'buckram'],
    paletteIndices: [1, 2, 3, 6, 0],
  },
  'gothic-mystery': {
    textures: ['leather', 'vellum'],
    paletteIndices: [5, 7, 6, 4, 2],
  },
  general: {
    textures: SPINE_MATERIAL_TEXTURES,
    paletteIndices: [0, 1, 2, 3, 4, 5, 6, 7],
  },
};

function resolveSafeBookId(bookId: number): number {
  return Math.abs(Math.floor(Number.isFinite(bookId) ? bookId : 0));
}

export function resolveSpineFormatBadgeLabel(
  contentFormat?: CatalogBook['content_format']
): SpineVisualSpec['formatBadgeLabel'] {
  if (contentFormat === 'epub') return 'EPUB';
  if (contentFormat === 'html_zip') return 'HTML';
  return null;
}

/**
 * Classifies an archive volume into a broad editorial genre family using its in-memory
 * subject and bookshelf metadata to assign natural cloth/paper binding finishes.
 */
export function resolveSpineGenreFamily(
  book: Partial<Pick<CatalogBook, 'subjects' | 'bookshelves'>>
): SpineGenreFamily {
  const corpus = [...(book.subjects ?? []), ...(book.bookshelves ?? [])]
    .join(' ')
    .toLowerCase();
  if (!corpus.trim()) return 'general';

  if (GENRE_REGEX_GOTHIC.test(corpus)) return 'gothic-mystery';
  if (GENRE_REGEX_SCIENCE.test(corpus)) return 'science-reference';
  if (GENRE_REGEX_ADVENTURE.test(corpus)) return 'adventure-fantasy';
  if (GENRE_REGEX_HISTORY.test(corpus)) return 'history-philosophy';
  if (GENRE_REGEX_POETRY.test(corpus)) return 'poetry-literature';
  return 'general';
}

/**
 * Computes deterministic, zero-CLS bookbinding geometry, fine-press archetype,
 * genre-paired materiality, proportional typography scale, and special-format badge.
 */
export function resolveSpineVisualSpec(book: SpineBookInput): SpineVisualSpec {
  const safeId = resolveSafeBookId(book.id);
  const titleLen = (book.title || '').trim().length;
  const authorSeed = (book.authors?.[0]?.name || '').length;

  const genreFamily = resolveSpineGenreFamily(book);
  const affinity = GENRE_MATERIAL_AFFINITY[genreFamily];
  const paletteIndex = affinity.paletteIndices[safeId % affinity.paletteIndices.length];
  const palette = SPINE_PALETTES[paletteIndex];
  const materialTexture =
    affinity.textures[(safeId + titleLen) % affinity.textures.length];
  const textureClass = `spine-texture-${materialTexture}`;
  const textureOffsetPx = (safeId * 11) % 24;

  const archetype =
    SPINE_BINDING_ARCHETYPES[
      (safeId * 7 + titleLen * 3 + authorSeed) % SPINE_BINDING_ARCHETYPES.length
    ];

  // Bounded within 236..280px so max height (280px) + pt-10 (40px) respects min-h-[320px] invariant
  const heightPx = 236 + ((safeId * 17 + titleLen * 5) % 45);
  const widthPx = 42 + ((safeId * 13 + (titleLen % 7) * 3) % 17); // 42..58px
  const titleLines: 1 | 2 = widthPx >= 48 && titleLen > 18 ? 2 : 1;
  const titleScale: SpineTitleScale =
    widthPx <= 45 ? 'pocket' : widthPx <= 51 ? 'standard' : 'folio';

  return {
    palette,
    archetype,
    genreFamily,
    materialTexture,
    textureClass,
    textureOffsetPx,
    heightPx,
    widthPx,
    titleLines,
    titleScale,
    formatBadgeLabel: resolveSpineFormatBadgeLabel(book.content_format),
  };
}

/**
 * Computes deterministic row-level spine specs with adjacent swatch & material de-duplication,
 * print-run tonal variance, neighbor height bevels/shadows, multi-directional
 * end-book & loose-pocket leans, and subtle standing micro-settling.
 */
export function resolveShelfRowLayout(
  books: readonly SpineBookInput[],
  shelfCapacity: number
): ShelfSpineLayoutItem[] {
  if (books.length === 0) return [];

  const resolvedSpecs: SpineVisualSpec[] = [];
  for (let i = 0; i < books.length; i += 1) {
    let currentSpec = resolveSpineVisualSpec(books[i]);
    if (i > 0) {
      const prevSpec = resolvedSpecs[i - 1];
      if (currentSpec.palette.name === prevSpec.palette.name) {
        const currentPaletteIndex = SPINE_PALETTES.indexOf(currentSpec.palette);
        const shiftedPalette = SPINE_PALETTES[(currentPaletteIndex + 1) % SPINE_PALETTES.length];
        currentSpec = { ...currentSpec, palette: shiftedPalette };
      }
      if (currentSpec.materialTexture === prevSpec.materialTexture) {
        const texturePool = GENRE_MATERIAL_AFFINITY[currentSpec.genreFamily].textures;
        const currentTextureIndex = texturePool.indexOf(currentSpec.materialTexture);
        const nextTexture =
          texturePool[(Math.max(0, currentTextureIndex) + 1) % texturePool.length];
        currentSpec = {
          ...currentSpec,
          materialTexture: nextTexture,
          textureClass: `spine-texture-${nextTexture}`,
        };
      }
    }
    resolvedSpecs.push(currentSpec);
  }

  const shelfSeed = books.reduce(
    (acc, b, idx) => acc + resolveSafeBookId(b.id) * (idx + 3),
    books.length * 17
  );
  const slack = Math.max(0, Math.floor(shelfCapacity) - books.length);

  const leanDirs: SpineLeanDirection[] = new Array(books.length).fill('none');
  const leanDegs: number[] = new Array(books.length).fill(0);

  if (books.length >= 2 && slack >= 1) {
    const posture = shelfSeed % 5;
    const endDeg = 6 + (shelfSeed % 3);

    if (posture === 0 || posture === 1) {
      leanDirs[books.length - 1] = 'left';
      leanDegs[books.length - 1] = endDeg;
    } else if (posture === 2) {
      leanDirs[0] = 'right';
      leanDegs[0] = endDeg;
    } else if (posture === 3) {
      if (books.length >= 3 && slack >= 2) {
        leanDirs[0] = 'right';
        leanDegs[0] = 6;
        leanDirs[books.length - 1] = 'left';
        leanDegs[books.length - 1] = 6;
      } else {
        leanDirs[books.length - 1] = 'left';
        leanDegs[books.length - 1] = endDeg;
      }
    }

    if (books.length >= 4 && slack >= 3 && shelfSeed % 3 !== 0) {
      const pocketIdx = 1 + (shelfSeed % (books.length - 2));
      const blockedByLeftEnd = pocketIdx === 1 && leanDirs[0] === 'right';
      const blockedByRightEnd =
        pocketIdx === books.length - 2 && leanDirs[books.length - 1] === 'left';

      if (leanDirs[pocketIdx] === 'none' && !blockedByLeftEnd && !blockedByRightEnd) {
        leanDirs[pocketIdx] = shelfSeed % 2 === 0 ? 'left' : 'right';
        leanDegs[pocketIdx] = 5 + (shelfSeed % 3);
      }
    }
  }

  return resolvedSpecs.map((spec, i) => {
    const safeId = resolveSafeBookId(books[i].id);
    const leanDirection = leanDirs[i];
    const leanDegrees = leanDegs[i];
    const leanGapPx =
      leanDirection !== 'none'
        ? Math.max(14, Math.round(spec.heightPx * Math.sin((leanDegrees * Math.PI) / 180)) - 4)
        : 0;
    const microTiltMod = (safeId + i) % 7;
    const microTiltDeg =
      leanDirection === 'none'
        ? microTiltMod === 1
          ? -0.5
          : microTiltMod === 5
            ? 0.5
            : 0
        : 0;

    return {
      spec,
      hasTallerLeftNeighbor: i > 0 && resolvedSpecs[i - 1].heightPx > spec.heightPx,
      isTallerThanRightNeighbor:
        i < books.length - 1 && spec.heightPx > resolvedSpecs[i + 1].heightPx,
      isTallerThanLeftNeighbor: i > 0 && spec.heightPx > resolvedSpecs[i - 1].heightPx,
      leanDirection,
      leanDegrees,
      leanGapPx,
      microTiltDeg,
      toneVarianceFilter: TONE_VARIANCE_BUCKETS[safeId % 5],
    };
  });
}
