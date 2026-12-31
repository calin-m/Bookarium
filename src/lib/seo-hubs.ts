/**
 * @module src/lib/seo-hubs
 * @scope Pure client+server SEO discovery registry projecting `GENRE_FACETS` (`32` genres), `CATALOG_LANGUAGES` (`20` languages), `ERA_HUBS` (`6` historical eras), `POPULAR_HUB`, and verified `AuthorHubMatch` helpers into canonical URL slugs, page metadata templates, Footer collection anchors, primary book genre resolution, and BCP-47 OpenGraph locale mappings.
 * @invariant Contain zero network, database, or server-only imports so both client components (`Footer`, reader attribution) and Server Components (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/read/[id]`) share deterministic `slug`/`code` allowlists and bounded `MAX_HUB_PAGE` pagination; normalize unknown hub parameters safely to `null`.
 * @rationale Centralizing indexable genre, reading-list, author, era, popular, and language hub definitions guarantees `sitemap.xml`, `robots.txt`, `BreadcrumbList` structured data, Footer links, and App Router pages stay 100% synchronized with `catalog-filters.ts` without cache-key or URL drift.
 * @adr ADR-016, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import {
  CATALOG_LANGUAGES,
  CURATED_AUTHOR_TAXONOMIES,
  GENRE_FACETS,
  LITERARY_ERAS,
} from '@/config/catalog-filters';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import { resolveBookTags } from '@/lib/book-tags';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { formatAuthorName } from '@/lib/utils';

export const MAX_HUB_PAGE = 2;

const GENRE_EDITORIAL_INTROS: Record<string, string> = {
  fiction:
    'Read landmark public domain novels and classic prose fiction online—spanning realist masterpieces, nineteenth-century social satire, and character studies preserved in unabridged editions.',
  'science-fiction':
    'Explore pioneering speculative fiction, lost-world voyages, dystopian parables, and time-travel adventures from Mary Shelley and H. G. Wells to Jules Verne.',
  gothic:
    'Enter atmospheric castles, Victorian ghost tales, vampire lore, and psychological horror Classics preserved in full unabridged text, EPUB, and offline reader editions.',
  mystery:
    'Follow immortal detectives, locked-room puzzles, Victorian forensics, and classic espionage intrigue across timeless public domain crime fiction.',
  romance:
    'Discover enduring love stories, Regency manners, epistolary courtship novels, and romantic classics ready for distraction-free reading on any device.',
  'historical-fiction':
    'Journey through meticulously researched historical novels set in ancient Rome, revolutionary France, medieval Europe, and frontier eras—all completely free online.',
  'short-stories':
    'Browse masterworks of concise storytelling, anthologies, frontier sketches, and weird tales by Anton Chekhov, O. Henry, Edgar Allan Poe, and Katherine Mansfield.',
  poetry:
    'Read timeless epic verse, Romantic odes, Victorian sonnets, transcendentalism, and classic poetic anthologies preserved with clean stanza typography.',
  drama:
    'Explore Shakespearean tragedies, Restoration comedies, classical Greek plays, and naturalist modern drama formatted clearly for reading aloud or offline study.',
  philosophy:
    'Study foundational works of ethics, metaphysics, Stoicism, phenomenology, and enlightenment rationalism from Plato and Marcus Aurelius to Kant and Mill.',
  history:
    'Read primary-source chronicles, ancient historiography, constitutional histories, and classic accounts of world civilizations free of ads or paywalls.',
  biography:
    'Uncover illuminating autobiographies, literary memoirs, presidential letters, and historical portraits drawn straight from original public domain editions.',
  science:
    'Explore landmark scientific treatises, natural history notebooks, evolutionary theory, and early physics monographs preserved with complete fidelity.',
  religion:
    'Browse foundational sacred scriptures, comparative mythology, Reformation treatises, and classic works of spiritual philosophy across world traditions.',
  mythology:
    'Read Norse sagas, Greek and Roman legends, Arthurian cycles, and Celtic folklore collected in authoritative public domain editions.',
  adventure:
    'Embark on high-seas voyages, polar expeditions, desert quests, and swashbuckling classics—readable instantaneously online or saved offline.',
  children:
    'Share beloved children’s chapter books, illustrated nursery classics, animal fables, and coming-of-age stories cleared for universal free reading.',
  'fairy-tales':
    'Read traditional folktales, Grimm brothers collections, Andersen stories, and international wonder tales translated into enduring English prose.',
  humor:
    'Enjoy satirical sketches, deadpan American wit, comic novels, and parodies by Mark Twain, Oscar Wilde, P. G. Wodehouse, and Jerome K. Jerome.',
  essays:
    'Browse contemplative essays, literary criticism, transcendental addresses, and philosophical letters written in crisp, engaging prose.',
  politics:
    'Examine foundational treatises on democracy, civic liberty, constitutional law, and political economy in unabridged historic texts.',
  economics:
    'Study classical political economy, monetary history, trade theory, and industrial essays preserved directly from landmark printings.',
  psychology:
    'Explore early foundations of cognitive science, psychoanalysis, pragmatism, and human behavior by William James and pioneering theorists.',
  war:
    'Read classic military strategy, frontline dispatches, siege histories, and anti-war literature from antiquity through the early twentieth century.',
  western:
    'Discover frontier novels, cattle-trail ballads, canyon adventures, and classic stories of the American West free in browser or EPUB.',
  art:
    'Browse classic essays on architecture, music theory, painting, Renaissance aesthetics, and visual criticism in clean public domain editions.',
  travel:
    'Follow Victorian expeditions, naturalist field journals, alpine ascents, and maritime travelogues across continents.',
  astronomy:
    'Explore historic sky atlases, planetary mechanics, star lore, and classic treatises on cosmology in unabridged text.',
  mathematics:
    'Study foundational geometry, number theory, formal logic, and classical recreational mathematics from Euclid onward.',
  medicine:
    'Read historic treatises on anatomy, public health, herbalism, and early clinical observation archived from public domain libraries.',
  cookery:
    'Browse historic culinary manuals, Victorian household guides, regional recipes, and classical gastronomy texts free online.',
  classics:
    'Start with universally acclaimed canon works—Greek epics, Roman drama, timeless world novels, and essential essays curated for instant reading.',
};

const LANGUAGE_EDITORIAL_INTROS: Record<string, string> = {
  en: 'Explore our flagship English public domain library spanning British, American, and Irish classics preserved for instant browser reading and offline storage.',
  fr: 'Lire les grands classiques de la littérature française gratuitement en ligne—from Hugo, Dumas, and Balzac to Verne and Flaubert.',
  de: 'Entdecken Sie klassische deutsche Literatur, Philosophie und Märchen—read Goethe, Nietzsche, Kafka, and Brothers Grimm free online.',
  es: 'Lea obras maestras de la literatura clásica en español gratis en línea—from Cervantes and Lope de Vega to Latin American classics.',
  it: 'Scopri i grandi classici della letteratura italiana online—Dante, Boccaccio, Machiavelli, and Pirandello in free unabridged editions.',
  pt: 'Leia grandes clássicos da literatura em língua portuguesa gratuitamente—Machado de Assis, Eça de Queirós, and Camões.',
  nl: 'Ontdek Nederlandstalige klassiekers uit het publieke domein—history, poetry, and classic prose free to read online.',
  ru: 'Читайте классическую русскую литературу онлайн—Tolstoy, Dostoyevsky, Chekhov, and Pushkin in original Russian editions.',
  la: 'Legite opera classica Latina in dominio publico—Vergil, Cicero, Caesar, Seneca, and Marcus Aurelius.',
  el: 'Explore ancient and classical Greek texts alongside modern Hellenic literature in preserved UTF-8 public domain editions.',
  ro: 'Descoperiți opere clasice din literatura română și universală gratuite online—Eminescu, Creangă, Caragiale, and classic prose.',
  fi: 'Lue suomalaisen kirjallisuuden klassikoita verkossa—Kalevala, Aleksis Kivi, Minna Canth, and timeless Finnish prose.',
};

export interface GenreHubDefinition {
  slug: string;
  topicId: string;
  label: string;
  h1: string;
  metaTitle: string;
  metaDescription: string;
  introCopy: string;
}

export interface LanguageHubDefinition {
  code: string;
  label: string;
  englishName: string;
  h1: string;
  metaTitle: string;
  metaDescription: string;
  introCopy: string;
}

function toGenreSlug(topicId: string): string {
  return topicId.trim().toLowerCase().replace(/\s+/g, '-');
}

function extractEnglishLanguageName(rawLabel: string): string {
  const withoutParenthetical = rawLabel.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return withoutParenthetical || rawLabel.trim();
}

export const GENRE_HUBS: readonly GenreHubDefinition[] = GENRE_FACETS.filter(
  (facet) => Boolean(facet.id)
).map((facet) => {
  const slug = toGenreSlug(facet.id);
  const label = facet.label;
  return {
    slug,
    topicId: facet.id,
    label,
    h1: `Free ${label} Books Online`,
    metaTitle: `Free ${label} Books Online — Read Public Domain Classics | ${SITE_CONFIG.NAME}`,
    metaDescription: `Read classic ${label} public domain books free online in your browser or download EPUB, HTML & plain text on ${SITE_CONFIG.NAME}. Zero ads or sign-up.`,
    introCopy:
      GENRE_EDITORIAL_INTROS[slug] ??
      `Browse our highest-demand ${label} volumes preserved in the public domain from Project Gutenberg—ready to read free online in our distraction-free reader or save for offline reading.`,
  };
});

export const LANGUAGE_HUBS: readonly LanguageHubDefinition[] = CATALOG_LANGUAGES.filter(
  (lang) => Boolean(lang.value)
).map((lang) => {
  const code = lang.value.trim().toLowerCase();
  const englishName = extractEnglishLanguageName(lang.label);
  return {
    code,
    label: lang.label,
    englishName,
    h1: `Free ${englishName} Classic Books Online`,
    metaTitle: `Free ${englishName} Books Online — Read Public Domain Literature | ${SITE_CONFIG.NAME}`,
    metaDescription: `Read classic ${lang.label} public domain books free online in your browser or download EPUB, HTML & plain text on ${SITE_CONFIG.NAME}.`,
    introCopy:
      LANGUAGE_EDITORIAL_INTROS[code] ??
      `Explore curated public domain works in ${lang.label}—read unabridged editions free online or download portable EPUB and plain-text copies.`,
  };
});

const GENRE_HUB_MAP = new Map<string, GenreHubDefinition>(
  GENRE_HUBS.map((hub) => [hub.slug, hub])
);

const LANGUAGE_HUB_MAP = new Map<string, LanguageHubDefinition>(
  LANGUAGE_HUBS.map((hub) => [hub.code, hub])
);

/**
 * Curated Footer "Preserved Collections" links mapped to verified `GENRE_HUBS` slugs.
 */
export const FOOTER_COLLECTION_SLUGS = [
  { slug: 'philosophy', anchorText: 'Classical Philosophy & Ethics' },
  { slug: 'gothic', anchorText: 'Gothic & Horror Fiction' },
  { slug: 'poetry', anchorText: 'Victorian Poetry & Sonnets' },
  { slug: 'science', anchorText: 'Science, Nature & Astronomy' },
  { slug: 'history', anchorText: 'Historical Treatises & Memoirs' },
] as const;

export function getGenreHubBySlug(slug?: string | null): GenreHubDefinition | null {
  if (!slug || typeof slug !== 'string') return null;
  const normalized = slug.trim().toLowerCase();
  return GENRE_HUB_MAP.get(normalized) ?? null;
}

export function getLanguageHubByCode(code?: string | null): LanguageHubDefinition | null {
  if (!code || typeof code !== 'string') return null;
  const normalized = code.trim().toLowerCase();
  return LANGUAGE_HUB_MAP.get(normalized) ?? null;
}

const TAG_TO_GENRE_SLUG: Record<string, string> = {
  'sci-fi': 'science-fiction',
  dystopian: 'science-fiction',
  utopian: 'science-fiction',
  cyberpunk: 'science-fiction',
  gothic: 'gothic',
  horror: 'gothic',
  'ghost stories': 'gothic',
  vampires: 'gothic',
  monsters: 'gothic',
  occult: 'gothic',
  mystery: 'mystery',
  detective: 'mystery',
  crime: 'mystery',
  espionage: 'mystery',
  romance: 'romance',
  domestic: 'romance',
  historical: 'historical-fiction',
  'short stories': 'short-stories',
  adventure: 'adventure',
  'sea stories': 'adventure',
  pirates: 'adventure',
  survival: 'adventure',
  "children's": 'children',
  juvenile: 'children',
  poetry: 'poetry',
  'epic poetry': 'poetry',
  ballads: 'poetry',
  drama: 'drama',
  tragedy: 'drama',
  comedy: 'drama',
  philosophy: 'philosophy',
  ethics: 'philosophy',
  history: 'history',
  'ancient history': 'history',
  biography: 'biography',
  memoir: 'biography',
  religion: 'religion',
  theology: 'religion',
  mythology: 'mythology',
  folklore: 'mythology',
  science: 'science',
  nature: 'science',
  humor: 'humor',
  satire: 'humor',
  essays: 'essays',
  politics: 'politics',
  economics: 'economics',
  psychology: 'psychology',
  sociology: 'politics',
  war: 'war',
  military: 'war',
  western: 'western',
  'fairy tales': 'fairy-tales',
  fables: 'fairy-tales',
  astronomy: 'astronomy',
  classics: 'classics',
  fiction: 'fiction',
};

const SPECIFIC_TEXT_MATCHERS: ReadonlyArray<{ pattern: RegExp; slug: string }> = [
  { pattern: /\b(?:science fiction|time travel|space flight|cyberpunk|dystop|utopi)\b/i, slug: 'science-fiction' },
  { pattern: /\b(?:gothic|horror|vampire|ghost|monster|occult|frankenstein|dracula)\b/i, slug: 'gothic' },
  { pattern: /\b(?:mystery|detective|crime fiction|sherlock|murder|espionage)\b/i, slug: 'mystery' },
  { pattern: /\b(?:romance|romantic fiction|love stories|courtship)\b/i, slug: 'romance' },
  { pattern: /\b(?:historical fiction)\b/i, slug: 'historical-fiction' },
  { pattern: /\b(?:short stories)\b/i, slug: 'short-stories' },
  { pattern: /\b(?:fairy tales?|fables?|folklore)\b/i, slug: 'fairy-tales' },
  { pattern: /\b(?:children'?s|juvenile)\b/i, slug: 'children' },
  { pattern: /\b(?:adventure|sea stories|pirates|voyages?)\b/i, slug: 'adventure' },
  { pattern: /\b(?:poetry|poems|sonnets|ballads)\b/i, slug: 'poetry' },
  { pattern: /\b(?:drama|plays|traged(?:y|ies)|comed(?:y|ies))\b/i, slug: 'drama' },
  { pattern: /\b(?:philosophy|ethics|stoic|metaphysic)\b/i, slug: 'philosophy' },
  { pattern: /\b(?:astronomy|astrophysic)\b/i, slug: 'astronomy' },
  { pattern: /\b(?:mathematics|geometry|calculus|logic)\b/i, slug: 'mathematics' },
  { pattern: /\b(?:medicine|anatomy|medical)\b/i, slug: 'medicine' },
  { pattern: /\b(?:cookery|recipes|cookbook|domestic economy)\b/i, slug: 'cookery' },
  { pattern: /\b(?:mythology|legend)\b/i, slug: 'mythology' },
  { pattern: /\b(?:biography|autobiography|memoirs?)\b/i, slug: 'biography' },
  { pattern: /\b(?:psychology|psychoanalysis)\b/i, slug: 'psychology' },
  { pattern: /\b(?:economics|commerce|capitalism)\b/i, slug: 'economics' },
  { pattern: /\b(?:political science|politics|government|constitutional|law)\b/i, slug: 'politics' },
  { pattern: /\b(?:religion|theology|scripture|bible)\b/i, slug: 'religion' },
  { pattern: /\b(?:essays?|letters|speeches)\b/i, slug: 'essays' },
  { pattern: /\b(?:humor|humorous|satire)\b/i, slug: 'humor' },
  { pattern: /\b(?:architecture|art|music|painting)\b/i, slug: 'art' },
  { pattern: /\b(?:travel|geography)\b/i, slug: 'travel' },
  { pattern: /\b(?:war|military)\b/i, slug: 'war' },
  { pattern: /\b(?:western stories|westerns)\b/i, slug: 'western' },
  { pattern: /\b(?:science|natural history|physics|biology|chemistry)\b/i, slug: 'science' },
  { pattern: /\b(?:history)\b/i, slug: 'history' },
  { pattern: /\b(?:classical antiquity|latin literature|greek literature)\b/i, slug: 'classics' },
  { pattern: /\b(?:fiction|novels?)\b/i, slug: 'fiction' },
];

/**
 * Resolves the highest-specificity `GENRE_HUBS` entry for a volume's raw `subjects` and `bookshelves`,
 * preferring specific subgenres (e.g. `gothic`, `science-fiction`) before generic `'fiction'`/`'classics'`.
 */
export function resolvePrimaryGenreHubForBook(
  subjects?: string[],
  bookshelves?: string[]
): GenreHubDefinition | null {
  const combined = [...(bookshelves || []), ...(subjects || [])].filter(
    (entry) => typeof entry === 'string' && entry.trim().length > 0
  );

  for (const matcher of SPECIFIC_TEXT_MATCHERS) {
    if (combined.some((raw) => matcher.pattern.test(raw))) {
      return GENRE_HUB_MAP.get(matcher.slug) ?? null;
    }
  }

  const tagSet = resolveBookTags(subjects, bookshelves);
  for (const tag of [...tagSet.allTags, ...tagSet.primaryDesktop]) {
    const slug = TAG_TO_GENRE_SLUG[tag.trim().toLowerCase()];
    if (slug && GENRE_HUB_MAP.has(slug)) {
      return GENRE_HUB_MAP.get(slug) ?? null;
    }
  }

  return GENRE_HUB_MAP.get('classics') ?? null;
}

const BCP47_TO_OG_LOCALE: Record<string, string> = {
  en: 'en_US',
  fr: 'fr_FR',
  de: 'de_DE',
  es: 'es_ES',
  it: 'it_IT',
  pt: 'pt_PT',
  nl: 'nl_NL',
  ru: 'ru_RU',
  ro: 'ro_RO',
  fi: 'fi_FI',
  sv: 'sv_SE',
  da: 'da_DK',
  pl: 'pl_PL',
  hu: 'hu_HU',
  ca: 'ca_ES',
  ja: 'ja_JP',
  zh: 'zh_CN',
  el: 'el_GR',
};

/**
 * Maps a book's primary BCP-47 language code to an OpenGraph `locale` (`xx_YY`), defaulting to `'en_US'`.
 */
export function resolveOpenGraphLocale(languages?: string[]): string {
  const primary = languages?.[0]?.trim().toLowerCase();
  if (!primary) return 'en_US';
  return BCP47_TO_OG_LOCALE[primary] ?? 'en_US';
}

export interface EraHubDefinition {
  slug: string;
  label: string;
  startYear: number;
  endYear: number;
  h1: string;
  metaTitle: string;
  metaDescription: string;
  introCopy: string;
}

const ERA_INTRO_COPY: Record<string, string> = {
  antiquity:
    'Read surviving masterpieces of Classical Antiquity free online—including Greek epics, Roman philosophy, historiography, drama, and ancient political thought written through 500 CE.',
  'middle-ages':
    'Explore Medieval literature (500–1400) in unabridged public domain editions, spanning chivalric chronicles, Arthurian romance, scholastic philosophy, and early vernacular poetry.',
  renaissance:
    'Discover Renaissance and Early Modern classics (1400–1650), from Elizabethan drama and baroque essays to the birth of modern science and early prose fiction.',
  enlightenment:
    'Browse Enlightenment philosophy, political treatises, satire, epistolary novels, and foundational economics authored between 1650 and 1800.',
  victorian:
    'Dive into the golden age of 19th-century literature (1800–1900)—Victorian novels, Gothic horror, Romantic poetry, Russian realism, and early science fiction free to read online.',
  'early-20th':
    'Read early 20th-century public domain works (1900–1928) cleared by copyright cutoffs, featuring modernist fiction, Edwardian adventure, jazz-age satire, and cosmic horror.',
};

export const ERA_HUBS: readonly EraHubDefinition[] = LITERARY_ERAS.filter(
  (era): era is typeof era & { start: number; end: number } =>
    Boolean(era.id) && typeof era.start === 'number' && typeof era.end === 'number'
).map((era) => ({
  slug: era.id,
  label: era.label,
  startYear: era.start,
  endYear: era.end,
  h1: `Free ${era.label} Classic Books Online`,
  metaTitle: `Free ${era.label} Books Online (${era.start}–${era.end}) | Read Public Domain Classics | ${SITE_CONFIG.NAME}`,
  metaDescription: `Read ${era.label} classic literature (${era.start}–${era.end}) free online. Browse unabridged public domain editions in your browser or save offline on ${SITE_CONFIG.NAME}.`,
  introCopy:
    ERA_INTRO_COPY[era.id] ??
    `Read unabridged public domain books from ${era.label} (${era.start}–${era.end}) free online on ${SITE_CONFIG.NAME}.`,
}));

export function getEraHubBySlug(slug?: string | null): EraHubDefinition | null {
  if (!slug || typeof slug !== 'string') return null;
  const normalized = slug.trim().toLowerCase();
  return ERA_HUBS.find((entry) => entry.slug === normalized) ?? null;
}

export const POPULAR_HUB = {
  slug: 'popular',
  label: 'Most Popular',
  h1: 'Most Popular Free Classic Books Online',
  metaTitle: `Most Popular Free Classic Books Online | Top Public Domain Reads | ${SITE_CONFIG.NAME}`,
  metaDescription: `Explore ${SITE_CONFIG.NAME}’s most popular public domain books ranked by global readership. Read timeless novels, poetry, philosophy, and history free online.`,
  introCopy: `Discover the most widely read public domain books across ${SITE_CONFIG.NAME}—curated by enduring global readership, immediately readable in-browser or offline with zero sign-up.`,
} as const;

export interface AuthorHubMatch {
  slug: string;
  name: string;
  rawName: string;
}

/**
 * Converts raw catalog `"Last, First"` strings into natural `"First Last"` display labels,
 * delegating to unified `formatAuthorName` (`@/lib/utils`) for parity with
 * `sync-gutenberg-catalog.js` `formatTaxonomyLabel('author', ...)`.
 */
export function formatAuthorDisplayName(rawName?: string | null): string {
  return formatAuthorName(rawName);
}

/**
 * Generates deterministic URL-safe author slugs so `"Austen, Jane"`, `"Jane Austen"`,
 * and `"Tolstoy, Leo, graf"` canonicalize identically to `public.catalog_taxonomies.slug`.
 */
export function normalizeAuthorSlug(rawName?: string | null): string {
  const display = formatAuthorDisplayName(rawName);
  if (!display) return '';
  return display
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Builds an unquoted FTS query string from an author display or raw name to hit `idx_books_search_vector`.
 */
export function buildAuthorSearchQuery(rawOrDisplayName?: string | null): string {
  const display = formatAuthorDisplayName(rawOrDisplayName);
  return display
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches a book's credited contributors against verified author hubs (`>= 3` readable books)
 * so only indexable author hubs receive clickable profile links.
 */
export function resolveVerifiedAuthorHub(
  authors?: Array<{ name?: string | null }> | null,
  verifiedAuthors?: ReadonlyArray<{ slug: string; label?: string }> | null
): AuthorHubMatch | null {
  if (!Array.isArray(authors) || authors.length === 0) return null;
  const catalog = verifiedAuthors ?? CURATED_AUTHOR_TAXONOMIES;
  const lookup = new Map<string, string>();
  for (const entry of catalog) {
    if (entry.slug) {
      lookup.set(entry.slug.trim().toLowerCase(), entry.label?.trim() || entry.slug);
    }
  }

  for (const author of authors) {
    const rawName = author?.name?.trim() ?? '';
    if (!rawName || isPlaceholderAuthor(rawName)) continue;
    const slug = normalizeAuthorSlug(rawName);
    if (!slug) continue;
    const matchedLabel = lookup.get(slug);
    if (matchedLabel) {
      return {
        slug,
        name: formatAuthorDisplayName(matchedLabel) || formatAuthorDisplayName(rawName),
        rawName,
      };
    }
  }
  return null;
}

export interface DiscoveryHubStructuredDataInput {
  name: string;
  description: string;
  canonicalPath: string;
  breadcrumbLabel: string;
  inLanguage?: string;
  items: Array<{ name: string; url: string }>;
  includeDirectoryBreadcrumb?: boolean;
  parentBreadcrumb?: { name: string; path: string };
}

/**
 * Builds normalized `CollectionPage` (`ItemList`) and `BreadcrumbList` Schema.org JSON-LD payloads
 * shared across `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, and `/languages`.
 */
export function buildDiscoveryHubStructuredData({
  name,
  description,
  canonicalPath,
  breadcrumbLabel,
  inLanguage,
  items,
  includeDirectoryBreadcrumb = true,
  parentBreadcrumb,
}: DiscoveryHubStructuredDataInput) {
  const canonicalUrl = `${SITE_CONFIG.SITE_URL}${canonicalPath}`;
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    description,
    url: canonicalUrl,
    isAccessibleForFree: true,
    ...(inLanguage ? { inLanguage } : {}),
    publisher: {
      '@type': 'Organization',
      '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: items.length,
      itemListElement: items.map((entry, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: entry.name,
        url: entry.url,
      })),
    },
  };

  const breadcrumbItems: Array<Record<string, unknown>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: SITE_CONFIG.NAME,
      item: SITE_CONFIG.SITE_URL,
    },
  ];

  if (parentBreadcrumb) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: parentBreadcrumb.name,
      item: `${SITE_CONFIG.SITE_URL}${parentBreadcrumb.path}`,
    });
  } else if (includeDirectoryBreadcrumb) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: 'Genres & Languages',
      item: `${SITE_CONFIG.SITE_URL}${ROUTES.GENRES}`,
    });
  }

  breadcrumbItems.push({
    '@type': 'ListItem',
    position: breadcrumbItems.length + 1,
    name: breadcrumbLabel,
    item: canonicalUrl,
  });

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  };

  return { collectionJsonLd, breadcrumbJsonLd };
}

/**
 * Projects only the verified author hub entries referenced by the rendered books
 * (`{ slug, label }`) so `(public)` ISR pages never serialize the full 500-author
 * taxonomy table into Client Component RSC props.
 */
export function pickVerifiedAuthorsForBooks(
  books: ReadonlyArray<{ authors?: ReadonlyArray<{ name?: string | null }> | null }>,
  verifiedAuthors: ReadonlyArray<{ slug: string; label?: string }>
): Array<{ slug: string; label?: string }> {
  if (books.length === 0 || verifiedAuthors.length === 0) {
    return [];
  }
  const bySlug = new Map<string, { slug: string; label?: string }>();
  for (const entry of verifiedAuthors) {
    const key = entry.slug?.trim().toLowerCase();
    if (key) {
      bySlug.set(key, entry.label !== undefined ? { slug: entry.slug, label: entry.label } : { slug: entry.slug });
    }
  }
  const matched = new Map<string, { slug: string; label?: string }>();
  for (const book of books) {
    if (!Array.isArray(book.authors)) continue;
    for (const author of book.authors) {
      const rawName = author?.name?.trim() ?? '';
      if (!rawName || isPlaceholderAuthor(rawName)) continue;
      const slug = normalizeAuthorSlug(rawName);
      if (!slug || matched.has(slug)) continue;
      const entry = bySlug.get(slug);
      if (entry) {
        matched.set(slug, entry);
      }
    }
  }
  return Array.from(matched.values());
}

/**
 * Validates and parses a paginated `(public)` discovery hub page segment (`1..MAX_HUB_PAGE`).
 */
export function parseBoundedHubPage(rawPage: string): number | null {
  if (!/^\d+$/.test(rawPage.trim())) return null;
  const parsed = Number.parseInt(rawPage, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_HUB_PAGE) return null;
  return parsed;
}

export interface DiscoveryPageMetadataOptions {
  title: string;
  useAbsoluteTitle?: boolean;
  description: string;
  canonicalPath: string;
  ogTitle?: string;
  ogAlt?: string;
  locale?: string;
}

/**
 * Builds canonical Next.js `Metadata` (canonical URL, OpenGraph site card, and Twitter card)
 * shared across all `13` cookie-free `(public)` ISR discovery routes.
 */
export function buildDiscoveryPageMetadata({
  title,
  useAbsoluteTitle = false,
  description,
  canonicalPath,
  ogTitle,
  ogAlt,
  locale = 'en_US',
}: DiscoveryPageMetadataOptions): Metadata {
  const socialTitle = ogTitle ?? (useAbsoluteTitle ? title : `${title} | ${SITE_CONFIG.NAME}`);
  return {
    title: useAbsoluteTitle ? { absolute: title } : title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: 'website',
      locale,
      siteName: SITE_CONFIG.NAME,
      title: socialTitle,
      description,
      url: `${SITE_CONFIG.SITE_URL}${canonicalPath}`,
      images: [
        {
          url: ROUTES.OG_SITE_CARD,
          width: CARD_DIMENSIONS.width,
          height: CARD_DIMENSIONS.height,
          alt: ogAlt ?? socialTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: [ROUTES.OG_SITE_CARD],
    },
  };
}

/**
 * Formats a historical era year range with `BCE` suffixes for negative years
 * (e.g. `-800, 500` → `'800 BCE–500'`, `-800, -1` → `'800 BCE–1 BCE'`).
 */
export function formatEraYearRange(startYear: number, endYear: number): string {
  const formatYear = (year: number) => (year < 0 ? `${Math.abs(year)} BCE` : String(year));
  return `${formatYear(startYear)}–${formatYear(endYear)}`;
}

/**
 * Selects up to `limit` sibling hub entries while ensuring `currentSlug` remains included
 * (replacing the final slot if ranked beyond `limit - 1`).
 */
export function selectHubSiblingEntries<T extends { slug: string }>(
  entries: readonly T[],
  currentSlug: string,
  limit = 12
): T[] {
  const sliced = entries.slice(0, limit);
  if (sliced.some((entry) => entry.slug === currentSlug)) {
    return sliced;
  }
  const currentEntry = entries.find((entry) => entry.slug === currentSlug);
  if (!currentEntry || sliced.length === 0) {
    return sliced;
  }
  return [...sliced.slice(0, Math.max(0, limit - 1)), currentEntry];
}
