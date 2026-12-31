/**
 * @module src/app/(app)/read/[id]/reader-layout-utils
 * @scope Server-side Reader route ID validation (`parseStrictReaderBookId`), layered request-scoped `React.cache` resolvers (`resolveReaderRequestBook`, `resolveReaderLayoutContext`), core volume+cover bundle (`bookarium-reader-book-v4` via `createOptionalDataCache`, throwing `NotFoundMetadataSentinel` so missing IDs never persist in Data Cache) paired with sibling top-level translation cluster lookups (`bookarium-translation-index-v2` + `bookarium-reader-translation-books-v1`), shared content-metadata LRU warming (`getSharedBookMetadataCache`), sentinel-filtered `quote0` excerpt projection (`filterValidBookPassages`), cached R2 cover `HEAD` verification (`checkBookCoverAvailable`), deduplicated BCP-47 `hreflang` alternates (`buildHreflangAlternates`), isolate-memoized verified author/collection taxonomy lookups (`clearReaderTaxonomyLookupCache`), 5-minute TTL bounded negative-lookup LRU (`confirmedNotFoundIds`), and structured SEO schema/hub/locale builder for `/read/[id]`.
 * @invariant Anchor `serverMetadataCache`, `confirmedNotFoundIds` (`CONFIRMED_NOT_FOUND_TTL_MS = 5m` TTL), and `readerTaxonomyLookupCache` (`SERVER_METADATA_TTL_MS` = `5m` TTL) on `globalThis` capped at `MAX_SERVER_METADATA_CACHE_ENTRIES` FIFO-LRU entries with synchronized bounded `serverMetadataExpiresAt` TTL eviction, warm `getSharedBookMetadataCache()` inside `setServerMetadataCache`, cache Supabase book metadata + R2 cover `HEAD` per ID inside `bookarium-reader-book-v4` (key `['bookarium-reader-book-v4', String(bookId)]`, tags `['books-metadata', 'book:<id>', 'cover:<id>']`, throwing `NotFoundMetadataSentinel` on `!data` so nonexistent IDs never consume ISR Writes or R2 `HEAD` calls and coarse `catalog`/`covers` purges never wipe 78k reader bundles), resolve raw translation cluster editions strictly as sibling top-level cached calls inside `fetchReaderBundle` (never nested inside `bookarium-reader-book-v4` so `bookarium-translation-index-v2` hits Next.js Data Cache normally, followed by cluster-shared `bookarium-reader-translation-books-v1` only when `editions.length > 0`), filter raw translation editions synchronously per caller `requestCountry` via `isBookPublicDomainInJurisdiction`, skip author/collection taxonomy fetches when `meta.authors` or `meta.bookshelves` are empty, gate `resolveReaderRequestBook` client-side transitions strictly behind `hasFreshServerMetadata(bookId)` so expired isolate entries never trigger live Supabase queries during RSC navigation, preserve `'free online'` across plain-text, quoted-hook, and EPUB/HTML-ZIP descriptions alongside `resolveOpenGraphLocale`, `resolvePrimaryGenreHubForBook`, `resolveVerifiedAuthorHub`, and deduplicated `alternates.languages` (`hreflang` + `x-default`, suppressed on `shouldNoIndex` or `isClientTransition`), filter `quote0` through `filterValidBookPassages` so sentinel passages never reach SSR metadata, only mark IDs confirmed missing when Supabase is configured and responded cleanly (`!supabaseUnavailable`), and preserve curated fallback lifespans before emitting `noindex` or metadata.
 * @rationale Cross-isolate Data Caching prevents Supabase egress exhaustion during bot crawls, isolate-memory taxonomy `Map` memoization removes repeated `unstable_cache` deserialization and `O(N)` map rebuilds per `/read/[id]` SSR hit, `HEAD` verification stops `Book.image` from emitting `404` cover URLs, deduplicated `hreflang` + author/collection internal links connect international editions and curated hubs cleanly, and distinguishing upstream outages from confirmed missing IDs protects search rankings.
 * @adr ADR-016, ADR-036, ADR-070, ADR-086, ADR-087, ADR-090, ADR-091, ADR-092
 */

import { cache } from 'react';
import type { CatalogBook } from '@/types/book.types';
import { SITE_CONFIG } from '@/config/site-config';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { MAX_BOOK_ID, parsePositiveBookId } from '@/lib/api-utils';
import {
  filterValidBookPassages,
  mapDatabaseBookToCatalogBook,
  parseAuthorJsonArray,
  CATALOG_METADATA_COLUMNS,
  type CatalogMetadataRow,
} from '@/lib/catalog/catalog-mappers';
import {
  BoundedLruCache,
  getAnchoredMap,
  getSharedBookMetadataCache,
} from '@/lib/bounded-lru';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  featuredHeroToCatalogBook,
  isPlaceholderAuthor,
  resolveBookMetadata,
  resolveBookOpeningSnippet,
  truncateTextAtWordBoundary,
  type ResolvedBookIdentity,
} from '@/lib/book-metadata';
import { resolveBookTags } from '@/lib/book-tags';
import {
  resolveOpenGraphLocale,
  resolvePrimaryGenreHubForBook,
  resolveVerifiedAuthorHub,
  type AuthorHubMatch,
  type GenreHubDefinition,
} from '@/lib/seo-hubs';
import {
  fetchCatalogTaxonomiesByKind,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import type { Author } from '@/types/book.types';
import {
  resolveBookTranslationClusterEditions,
  type RelationalTranslationOption,
} from '@/lib/catalog/supabase-provider';
import { ROUTES } from '@/config/routes';
import { buildR2BookFormats, formatAuthorName } from '@/lib/utils';
import { isBookPublicDomainInJurisdiction } from '@/lib/copyright-engine';
import { headR2CoverExists, isR2Configured } from '@/lib/r2-client';
import { createOptionalDataCache } from '@/lib/server-data-cache';
import { isClientSideNavigation } from '@/lib/server-rsc-nav';
import type { DatabaseBook } from '@/types/database.types';

export { isClientSideNavigation };

export const MAX_SERVER_METADATA_CACHE_ENTRIES = 500;
export const SERVER_METADATA_TTL_MS = 5 * 60 * 1000;
export const CONFIRMED_NOT_FOUND_TTL_MS = 5 * 60 * 1000;
export const MAX_SERP_DESCRIPTION_LENGTH = 158;
export const MAX_READER_BOOK_ID = MAX_BOOK_ID;
const SERVER_READER_SELECT_COLUMNS = `${CATALOG_METADATA_COLUMNS}, quote0:quotes->0`;

export function parseStrictReaderBookId(rawId: string): number | null {
  return parsePositiveBookId(rawId, MAX_READER_BOOK_ID);
}

const serverMetadataLru = new BoundedLruCache<number, CatalogBook>({
  maxEntries: MAX_SERVER_METADATA_CACHE_ENTRIES,
  globalKey: '__bookariumServerMetadataCache',
});

export const serverMetadataCache = serverMetadataLru.map;
const serverMetadataExpiresAt = getAnchoredMap<number, number>(
  '__bookariumServerMetadataExpiresAt'
);
const readerBundleCache = new BoundedLruCache<
  number,
  { bundle: CachedReaderBundle; expiresAt: number }
>({
  maxEntries: MAX_SERVER_METADATA_CACHE_ENTRIES,
  globalKey: '__bookariumReaderBundleCache',
  isExpired: (entry, now) => now > entry.expiresAt,
});

const confirmedNotFoundIds = new BoundedLruCache<number, number>({
  maxEntries: MAX_SERVER_METADATA_CACHE_ENTRIES,
  globalKey: '__bookariumConfirmedNotFoundIds',
  isExpired: (expiresAt, now) => now > expiresAt,
});

function markConfirmedNotFound(bookId: number): void {
  confirmedNotFoundIds.set(bookId, Date.now() + CONFIRMED_NOT_FOUND_TTL_MS);
}

export function isConfirmedMissingBook(bookId: number): boolean {
  return confirmedNotFoundIds.get(bookId) !== undefined;
}

export function clearConfirmedNotFoundCache(): void {
  confirmedNotFoundIds.clear();
}

export function hasFreshServerMetadata(bookId: number, now = Date.now()): boolean {
  const cached = serverMetadataCache.get(bookId);
  if (!cached) {
    serverMetadataExpiresAt.delete(bookId);
    return false;
  }
  const expiresAt = serverMetadataExpiresAt.get(bookId);
  if (typeof expiresAt === 'number' && now > expiresAt) {
    serverMetadataCache.delete(bookId);
    serverMetadataExpiresAt.delete(bookId);
    return false;
  }
  return true;
}

export function setServerMetadataCache(bookId: number, book: CatalogBook): void {
  confirmedNotFoundIds.delete(bookId);
  if (!serverMetadataCache.has(bookId) && serverMetadataCache.size >= MAX_SERVER_METADATA_CACHE_ENTRIES) {
    const oldestKey = serverMetadataCache.keys().next().value;
    if (oldestKey !== undefined) {
      serverMetadataExpiresAt.delete(oldestKey);
    }
  }
  const expiresAt = Date.now() + SERVER_METADATA_TTL_MS;
  serverMetadataLru.set(bookId, book);
  serverMetadataExpiresAt.set(bookId, expiresAt);
  getSharedBookMetadataCache().set(bookId, {
    book: {
      id: book.id,
      title: book.title,
      authors: book.authors,
      translators: book.translators,
      copyright: book.copyright,
    },
    contentFormat: book.content_format ?? null,
    expiresAt,
  });
  if (serverMetadataExpiresAt.size > MAX_SERVER_METADATA_CACHE_ENTRIES) {
    for (const key of Array.from(serverMetadataExpiresAt.keys())) {
      if (!serverMetadataCache.has(key)) {
        serverMetadataExpiresAt.delete(key);
      }
      if (serverMetadataExpiresAt.size <= MAX_SERVER_METADATA_CACHE_ENTRIES) {
        break;
      }
    }
  }
}

export function clearServerMetadataCache(): void {
  serverMetadataLru.clear();
  serverMetadataExpiresAt.clear();
  readerBundleCache.clear();
  confirmedNotFoundIds.clear();
}

class NotFoundMetadataSentinel extends Error {
  constructor(bookId: number) {
    super(`BOOK_NOT_FOUND:${bookId}`);
    this.name = 'NotFoundMetadataSentinel';
  }
}

interface RawReaderTranslationEdition {
  bookId: number;
  title: string;
  languageCode: string;
  isOriginal: boolean;
  isCurrent: boolean;
  downloadCount: number;
  copyright: boolean;
  contentFormat: DatabaseBook['content_format'] | null;
  authors: Author[];
  translators: Author[];
}

interface CachedReaderCoreBundle {
  book: CatalogBook;
  hasCover: boolean;
}

interface CachedReaderBundle extends CachedReaderCoreBundle {
  rawTranslations: RawReaderTranslationEdition[];
}

interface ReaderTranslationBookRow {
  id: number;
  title: string;
  download_count: number;
  copyright?: boolean | null;
  content_format?: DatabaseBook['content_format'] | null;
  authors?: DatabaseBook['authors'] | null;
  translators?: DatabaseBook['translators'] | null;
}

async function queryReaderTranslationBooksRaw(
  sortedIdsKey: string
): Promise<ReaderTranslationBookRow[]> {
  const editionBookIds = sortedIdsKey
    .split(',')
    .map((part) => Number.parseInt(part, 10))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (editionBookIds.length === 0) {
    return [];
  }
  const supabase = createClient();
  const { data: books, error: booksErr } = await supabase
    .from('books')
    .select('id, title, download_count, copyright, content_format, authors, translators')
    .in('id', editionBookIds)
    .abortSignal(AbortSignal.timeout(2500));
  if (booksErr) {
    throw new Error(booksErr.message || 'Reader translation books query failed.');
  }
  return Array.isArray(books) ? (books as ReaderTranslationBookRow[]) : [];
}

const fetchCachedReaderTranslationBooks = createOptionalDataCache(
  queryReaderTranslationBooksRaw,
  ['bookarium-reader-translation-books-v1'],
  { revalidate: 86400, tags: ['books-metadata', 'translations'] }
);

async function queryRawReaderTranslations(
  supabase: ReturnType<typeof createClient>,
  bookId: number
): Promise<RawReaderTranslationEdition[]> {
  try {
    const editions = await resolveBookTranslationClusterEditions(supabase, bookId, {
      timeoutMs: 2500,
      useGlobalCache: true,
    });
    if (editions.length === 0) {
      return [];
    }
    const sortedIdsKey = Array.from(new Set(editions.map((e) => e.book_id)))
      .filter((id) => Number.isInteger(id) && id > 0)
      .sort((a, b) => a - b)
      .join(',');
    if (!sortedIdsKey) {
      return [];
    }
    const books = await fetchCachedReaderTranslationBooks(sortedIdsKey);
    if (!books || books.length === 0) {
      return [];
    }
    const booksMap = new Map(books.map((b) => [b.id, b]));
    const out: RawReaderTranslationEdition[] = [];
    for (const ed of editions) {
      const b = booksMap.get(ed.book_id);
      if (!b || b.copyright === true || b.content_format === 'none') continue;
      out.push({
        bookId: ed.book_id,
        title: b.title,
        languageCode: ed.language,
        isOriginal: Boolean(ed.is_original),
        isCurrent: ed.book_id === bookId,
        downloadCount: b.download_count ?? 0,
        copyright: b.copyright ?? false,
        contentFormat: b.content_format ?? null,
        authors: parseAuthorJsonArray(b.authors),
        translators: parseAuthorJsonArray(b.translators),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function filterReaderTranslationsForCountry(
  rawTranslations: RawReaderTranslationEdition[],
  country: string
): RelationalTranslationOption[] {
  const allowed = rawTranslations.filter((ed) => {
    if (ed.copyright === true || ed.contentFormat === 'none') return false;
    return isBookPublicDomainInJurisdiction(
      {
        id: ed.bookId,
        title: ed.title,
        authors: ed.authors,
        translators: ed.translators,
        copyright: ed.copyright,
      },
      country
    ).isAllowed;
  });
  allowed.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    if (a.isOriginal !== b.isOriginal) return a.isOriginal ? -1 : 1;
    return b.downloadCount - a.downloadCount;
  });
  return allowed.map((ed) => ({
    bookId: ed.bookId,
    title: ed.title,
    languageCode: ed.languageCode,
    isOriginal: ed.isOriginal,
    isCurrent: ed.isCurrent,
  }));
}

function isNotFoundMetadataError(err: unknown): boolean {
  if (err instanceof NotFoundMetadataSentinel) return true;
  return err instanceof Error && err.message.startsWith('BOOK_NOT_FOUND:');
}

async function querySupabaseReaderCoreRaw(bookId: number): Promise<CachedReaderCoreBundle> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('books')
    .select(SERVER_READER_SELECT_COLUMNS)
    .eq('id', bookId)
    .abortSignal(AbortSignal.timeout(2500))
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Supabase reader metadata query failed.');
  }

  if (!data) {
    throw new NotFoundMetadataSentinel(bookId);
  }

  const row = data as unknown as CatalogMetadataRow & { quote0?: unknown };
  const mapped = mapDatabaseBookToCatalogBook(row);
  if (row.quote0 && typeof row.quote0 === 'object') {
    const validPassages = filterValidBookPassages([row.quote0]);
    if (validPassages.length > 0) {
      mapped.quotes = validPassages;
    }
  }

  const shouldProbeCover =
    mapped.content_format !== 'none' &&
    isBookPublicDomainInJurisdiction(mapped, 'US').isAllowed;

  const hasCover =
    shouldProbeCover && isR2Configured()
      ? await headR2CoverExists(bookId).then((status) => status === 'ok')
      : false;

  return {
    book: mapped,
    hasCover,
  };
}

const getCachedSupabaseReaderBundle = (bookId: number) =>
  createOptionalDataCache(
    querySupabaseReaderCoreRaw,
    ['bookarium-reader-book-v4', String(bookId)],
    { revalidate: 86400, tags: ['books-metadata', `book:${bookId}`, `cover:${bookId}`] }
  )(bookId);

const fetchReaderBundle = cache(async (bookId: number): Promise<{
  bundle: CachedReaderBundle | null;
  supabaseUnavailable: boolean;
}> => {
  if (!bookId || isNaN(bookId) || !isSupabaseConfigured()) {
    return { bundle: null, supabaseUnavailable: false };
  }
  const cachedBundle = readerBundleCache.get(bookId);
  if (cachedBundle) {
    setServerMetadataCache(bookId, cachedBundle.bundle.book);
    return { bundle: cachedBundle.bundle, supabaseUnavailable: false };
  }
  if (isConfirmedMissingBook(bookId)) {
    return { bundle: null, supabaseUnavailable: false };
  }
  try {
    const coreBundle = await getCachedSupabaseReaderBundle(bookId);
    if (coreBundle?.book) {
      const shouldProbeTranslations =
        coreBundle.book.content_format !== 'none' &&
        isBookPublicDomainInJurisdiction(coreBundle.book, 'US').isAllowed;
      const rawTranslations = shouldProbeTranslations
        ? await queryRawReaderTranslations(createClient(), bookId)
        : [];
      const bundle: CachedReaderBundle = {
        book: coreBundle.book,
        hasCover: coreBundle.hasCover,
        rawTranslations,
      };
      setServerMetadataCache(bookId, bundle.book);
      readerBundleCache.set(bookId, {
        bundle,
        expiresAt: Date.now() + SERVER_METADATA_TTL_MS,
      });
      return { bundle, supabaseUnavailable: false };
    }
    return { bundle: null, supabaseUnavailable: false };
  } catch (err) {
    if (isNotFoundMetadataError(err)) {
      markConfirmedNotFound(bookId);
      return { bundle: null, supabaseUnavailable: false };
    }
    return { bundle: null, supabaseUnavailable: true };
  }
});

export const fetchBookData = cache(async (bookId: number): Promise<CatalogBook | null> => {
  if (!bookId || isNaN(bookId)) return null;

  // Tier 1: In-memory LRU server cache (expiring timestamped entries after SERVER_METADATA_TTL_MS)
  const cached = serverMetadataCache.get(bookId);
  if (cached) {
    const expiresAt = serverMetadataExpiresAt.get(bookId);
    if (typeof expiresAt === 'number' && Date.now() > expiresAt) {
      serverMetadataCache.delete(bookId);
      serverMetadataExpiresAt.delete(bookId);
    } else {
      serverMetadataCache.delete(bookId);
      serverMetadataCache.set(bookId, cached);
      return cached;
    }
  }

  let supabaseUnavailable = false;

  // Tier 2: Unified cross-isolate 24h Data Cache -> Supabase PostgreSQL catalog + R2 HEAD + raw translations
  if (isSupabaseConfigured()) {
    const { bundle, supabaseUnavailable: unavailable } = await fetchReaderBundle(bookId);
    if (bundle?.book) {
      return bundle.book;
    }
    supabaseUnavailable = unavailable;
  }

  const featured = FEATURED_HERO_BOOKS.find((b) => b.id === bookId);

  // Tier 3: Bundled curated classics fallback (zero external HTTP requests)
  if (featured) {
    const fallbackBook = featuredHeroToCatalogBook(featured, {
      formats: buildR2BookFormats(featured.id),
    });
    if (featured.translators) {
      fallbackBook.translators = [...featured.translators];
    }
    setServerMetadataCache(bookId, fallbackBook);
    return fallbackBook;
  }

  if (isSupabaseConfigured() && !supabaseUnavailable) {
    markConfirmedNotFound(bookId);
  }
  return null;
});

/**
 * Checks via the unified `bookarium-reader-book-v4` Data Cache bundle (or direct R2 `HEAD`
 * fallback in unconfigured modes) whether a book has a live JPEG cover stored in R2
 * so `Book.image` never emits broken `404` schema image URLs to search engines.
 */
export const checkBookCoverAvailable = cache(async (bookId: number): Promise<boolean> => {
  if (!Number.isInteger(bookId) || bookId <= 0 || !isR2Configured()) {
    return false;
  }
  if (isSupabaseConfigured()) {
    const cachedBundle = readerBundleCache.get(bookId);
    if (cachedBundle) {
      return Boolean(cachedBundle.bundle.hasCover);
    }
  }
  try {
    return (await headR2CoverExists(bookId)) === 'ok';
  } catch {
    return false;
  }
});

export interface ReaderSeoPerson {
  name: string;
  birthDate?: string;
  deathDate?: string;
}

export interface ReaderSeoMetadataPayload {
  authorNames: string[];
  translatorNames: string[];
  authorsMeta: ReaderSeoPerson[];
  translatorsMeta: ReaderSeoPerson[];
  genres: string[];
  keywords: string[];
  openingHook: string;
  description: string;
  ogDescription: string;
  isUsRestricted: boolean;
  gutenbergUrl: string;
  availableFormats: string[];
  openGraphLocale: string;
  primaryGenreHub: GenreHubDefinition | null;
  primaryAuthorHub: AuthorHubMatch | null;
}

function dedupeCaseInsensitive(values: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(trimmed);
    }
  }
  return unique;
}

function dedupeContributors(
  contributors: Array<{ name: string; birth_year?: number | null; death_year?: number | null }>
): ReaderSeoPerson[] {
  const seen = new Set<string>();
  const people: ReaderSeoPerson[] = [];
  for (const entry of contributors) {
    const formatted = formatAuthorName(entry.name).trim();
    if (!formatted || isPlaceholderAuthor(formatted)) continue;
    const key = formatted.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    people.push({
      name: formatted,
      ...(typeof entry.birth_year === 'number' ? { birthDate: String(entry.birth_year) } : {}),
      ...(typeof entry.death_year === 'number' ? { deathDate: String(entry.death_year) } : {}),
    });
  }
  return people;
}

export function buildOpeningHook(openingLine?: string, maxLength = 135): string {
  if (!openingLine) return '';
  return truncateTextAtWordBoundary(openingLine, maxLength);
}

function resolveReadableLanguageLabel(languages?: string[]): string {
  const primary = languages?.[0]?.trim().toLowerCase();
  if (!primary || primary === 'en') return '';
  try {
    const displayNames = new Intl.DisplayNames(['en'], { type: 'language' });
    return displayNames.of(primary) || '';
  } catch {
    return '';
  }
}

function extractAvailableEncodingFormats(formats?: Record<string, string>): string[] {
  if (!formats) return [];
  const resolved: string[] = [];
  const keys = Object.keys(formats).filter((k) => Boolean(formats[k]));
  if (keys.some((k) => k === 'application/epub+zip')) {
    resolved.push('application/epub+zip');
  }
  if (keys.some((k) => k === 'application/x-mobipocket-ebook')) {
    resolved.push('application/x-mobipocket-ebook');
  }
  if (keys.some((k) => k.startsWith('text/html'))) {
    resolved.push('text/html');
  }
  if (keys.some((k) => k.startsWith('text/plain'))) {
    resolved.push('text/plain');
  }
  return resolved;
}

/**
 * Builds deterministic non-visual SEO metadata payloads (SERP 158-char meta description,
 * richer OG description, opening hooks, lifespan contributors, encoding formats, and genres).
 */
export function buildReaderSeoMetadataPayload(
  meta: ResolvedBookIdentity,
  bookId: number,
  formats?: Record<string, string>,
  bookData?: CatalogBook | null
): ReaderSeoMetadataPayload {
  const parsedAuthors = dedupeContributors(meta.authors || []);
  const authorsMeta =
    parsedAuthors.length > 0
      ? parsedAuthors
      : meta.displayAuthor && !isPlaceholderAuthor(meta.displayAuthor)
      ? [{ name: meta.displayAuthor }]
      : [];

  const translatorsMeta = dedupeContributors(meta.translators || []);
  const authorNames = authorsMeta.map((p) => p.name);
  const translatorNames = translatorsMeta.map((p) => p.name);

  const tagSet = resolveBookTags(meta.subjects, meta.bookshelves);
  const genres = dedupeCaseInsensitive([
    ...tagSet.allTags,
    ...tagSet.primaryDesktop,
  ]);
  const resolvedGenres = genres.length > 0 ? genres : [meta.primarySubject || 'Classic Literature'];

  const rawHook = resolveBookOpeningSnippet(bookId, bookData);
  const openingHook = buildOpeningHook(rawHook, 135);

  const snippetGenres = resolvedGenres.slice(0, 3).join(', ');
  const primaryGenre = resolvedGenres[0] || 'Classic Literature';
  const languageLabel = resolveReadableLanguageLabel(meta.languages);
  const languageClause = languageLabel ? ` (${languageLabel})` : '';
  const authorPhrase = authorNames.length > 0 ? ` by ${authorNames.join(', ')}` : '';
  const translatorClause =
    translatorNames.length > 0 ? ` (translated by ${translatorNames.join(', ')})` : '';
  const genreClause = snippetGenres ? ` — ${snippetGenres}` : '';

  const ogSummary = `Read ${meta.title}${authorPhrase}${translatorClause}${languageClause}${genreClause} free online — unabridged and 100% legal in the public domain`;
  const ogDescription = openingHook
    ? `${openingHook} — ${ogSummary} on ${SITE_CONFIG.NAME}.`
    : `${ogSummary}. In-browser focus reader with synchronized voice narration and dynamic translations on ${SITE_CONFIG.NAME}.`;

  const formatCallout =
    bookData?.content_format === 'epub' || bookData?.content_format === 'html_zip'
      ? 'free online, EPUB & HTML'
      : 'free online & plain text';
  const serpCoreSuffix = `Read ${meta.title}${authorPhrase}${languageClause} ${formatCallout} (${snippetGenres}).`;
  let description = serpCoreSuffix;
  if (openingHook) {
    const richCtaTail = ` — Read ${meta.title}${authorPhrase} free online (${primaryGenre}) on ${SITE_CONFIG.NAME}.`;
    const fullCtaTail = ` — Read ${meta.title}${authorPhrase} free online on ${SITE_CONFIG.NAME}.`;
    const shortCtaTail = ` — Read ${meta.title} free online on ${SITE_CONFIG.NAME}.`;
    const selectedTail =
      MAX_SERP_DESCRIPTION_LENGTH - richCtaTail.length - 2 >= 42
        ? richCtaTail
        : MAX_SERP_DESCRIPTION_LENGTH - fullCtaTail.length - 2 >= 42
        ? fullCtaTail
        : shortCtaTail;
    const remainingHookBudget = MAX_SERP_DESCRIPTION_LENGTH - selectedTail.length - 2;
    if (remainingHookBudget >= 42) {
      const compactHook = buildOpeningHook(rawHook, remainingHookBudget);
      description = `"${compactHook}"${selectedTail}`;
    } else {
      description = truncateTextAtWordBoundary(
        `${serpCoreSuffix} 100% public domain on ${SITE_CONFIG.NAME}.`,
        MAX_SERP_DESCRIPTION_LENGTH
      );
    }
  } else {
    const withTranslator = translatorClause
      ? `Read ${meta.title}${authorPhrase}${translatorClause}${languageClause} free online (${snippetGenres}). Public domain on ${SITE_CONFIG.NAME}.`
      : `${serpCoreSuffix} 100% legal public domain on ${SITE_CONFIG.NAME}.`;
    description = truncateTextAtWordBoundary(withTranslator, MAX_SERP_DESCRIPTION_LENGTH);
  }

  const isUsRestricted = bookData
    ? !isBookPublicDomainInJurisdiction(bookData, 'US').isAllowed
    : false;

  const primaryGenreHub = resolvePrimaryGenreHubForBook(meta.subjects, meta.bookshelves);
  const primaryAuthorHub = resolveVerifiedAuthorHub(meta.authors);
  const openGraphLocale = resolveOpenGraphLocale(meta.languages);

  const keywords = dedupeCaseInsensitive([
    meta.title,
    ...authorNames,
    ...translatorNames,
    ...resolvedGenres,
    ...(meta.languages || []),
    'Read Online',
    'Free Online Books',
    'Free Ebooks',
    'Public Domain Books',
    'Project Gutenberg',
  ]);

  return {
    authorNames,
    translatorNames,
    authorsMeta,
    translatorsMeta,
    genres: resolvedGenres,
    keywords,
    openingHook,
    description,
    ogDescription,
    isUsRestricted,
    gutenbergUrl: SITE_CONFIG.GUTENBERG_EBOOK(bookId),
    availableFormats: extractAvailableEncodingFormats(formats),
    openGraphLocale,
    primaryGenreHub,
    primaryAuthorHub,
  };
}

function isValidHreflangCode(code: string): boolean {
  const parts = code.split('-');
  if (parts.length < 1 || parts.length > 4) return false;
  if (!/^[a-z]{2,3}$/.test(parts[0])) return false;
  return parts.slice(1).every((subtag) => /^[a-z0-9]{2,8}$/.test(subtag));
}

/**
 * Emits deduplicated BCP-47 `hreflang` URL mappings plus `x-default` for multi-language
 * works while suppressing `hreflang` cleanly when `translations` only contains one language
 * or when `shouldSuppress` is true.
 */
export function buildHreflangAlternates(
  bookId: number,
  currentLanguages?: string[],
  translations: RelationalTranslationOption[] = [],
  shouldSuppress: boolean = false
): Record<string, string> | undefined {
  if (shouldSuppress || !translations || translations.length <= 1) {
    return undefined;
  }

  const languageUrls: Record<string, string> = {};
  for (const option of translations) {
    const code = option.languageCode?.trim().toLowerCase();
    if (!code || !isValidHreflangCode(code)) continue;
    if (!languageUrls[code]) {
      languageUrls[code] = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(option.bookId)}`;
    }
  }

  const distinctLanguageCount = Object.keys(languageUrls).length;
  if (distinctLanguageCount <= 1) {
    return undefined;
  }

  const originalEdition = translations.find((ed) => ed.isOriginal);
  const englishUrl = languageUrls.en;
  const primaryLang = currentLanguages?.[0]?.trim().toLowerCase();
  const selfUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(bookId)}`;
  languageUrls['x-default'] =
    (originalEdition
      ? `${SITE_CONFIG.SITE_URL}${ROUTES.READ(originalEdition.bookId)}`
      : undefined) ||
    englishUrl ||
    (primaryLang ? languageUrls[primaryLang] : undefined) ||
    selfUrl;

  return languageUrls;
}

export interface ReaderCollectionLink {
  slug: string;
  label: string;
}

type TaxonomyList = Awaited<ReturnType<typeof fetchCatalogTaxonomiesByKind>>;

interface CachedAuthorTaxonomyEntry {
  items: TaxonomyList;
  expiresAt: number;
}

interface CachedCollectionTaxonomyEntry {
  lookup: Map<string, ReaderCollectionLink>;
  expiresAt: number;
}

const authorTaxonomyCache = getAnchoredMap<string, CachedAuthorTaxonomyEntry>(
  '__bookariumReaderAuthorTaxonomyCache'
);
const collectionTaxonomyCache = getAnchoredMap<string, CachedCollectionTaxonomyEntry>(
  '__bookariumReaderCollectionTaxonomyCache'
);

/**
 * Clears isolate-level memoized author and collection taxonomy lookup maps (for deterministic tests).
 */
export function clearReaderTaxonomyLookupCache(): void {
  authorTaxonomyCache.clear();
  collectionTaxonomyCache.clear();
}

async function getMemoizedVerifiedAuthors(): Promise<TaxonomyList> {
  const now = Date.now();
  const cached = authorTaxonomyCache.get('author');
  if (cached && now <= cached.expiresAt) {
    return cached.items;
  }
  const items = await fetchCatalogTaxonomiesByKind('author');
  if (items.length > 0) {
    authorTaxonomyCache.set('author', { items, expiresAt: now + SERVER_METADATA_TTL_MS });
  }
  return items;
}

async function getMemoizedCollectionLookup(): Promise<Map<string, ReaderCollectionLink>> {
  const now = Date.now();
  const cached = collectionTaxonomyCache.get('collections');
  if (cached && now <= cached.expiresAt) {
    return cached.lookup;
  }
  const [readingLists, categories] = await Promise.all([
    fetchCatalogTaxonomiesByKind('reading_list'),
    fetchCatalogTaxonomiesByKind('category'),
  ]);
  const lookup = buildCollectionLookupMap([...readingLists, ...categories]);
  if (lookup.size > 0) {
    collectionTaxonomyCache.set('collections', {
      lookup,
      expiresAt: now + SERVER_METADATA_TTL_MS,
    });
  }
  return lookup;
}

function buildCollectionLookupMap(
  verifiedCollections: ReadonlyArray<{ slug: string; raw_value: string; label: string }>
): Map<string, ReaderCollectionLink> {
  const lookup = new Map<string, ReaderCollectionLink>();
  for (const col of verifiedCollections) {
    const rawKey = col.raw_value.trim().toLowerCase();
    if (rawKey) {
      lookup.set(rawKey, { slug: col.slug, label: col.label });
    }
  }
  return lookup;
}

function matchCollectionsFromLookup(
  bookshelves: string[] | undefined,
  lookup: Map<string, ReaderCollectionLink>
): ReaderCollectionLink[] {
  if (!Array.isArray(bookshelves) || bookshelves.length === 0 || lookup.size === 0) return [];
  const matched: ReaderCollectionLink[] = [];
  const seenSlugs = new Set<string>();
  for (const shelf of bookshelves) {
    const entry = lookup.get(shelf.trim().toLowerCase());
    if (entry && !seenSlugs.has(entry.slug)) {
      seenSlugs.add(entry.slug);
      matched.push(entry);
    }
  }
  return matched.slice(0, 4);
}

/**
 * Matches a book's raw `bookshelves` entries against verified live/curated Reading Lists
 * and Categories so only existing `/collections/[slug]` targets are linked.
 */
export function resolveVerifiedBookCollections(
  bookshelves: string[] | undefined,
  verifiedCollections: ReadonlyArray<{ slug: string; raw_value: string; label: string }>
): ReaderCollectionLink[] {
  if (!Array.isArray(bookshelves) || bookshelves.length === 0) return [];
  return matchCollectionsFromLookup(bookshelves, buildCollectionLookupMap(verifiedCollections));
}

export interface ReaderRequestBookContext {
  isClientTransition: boolean;
  bookData: CatalogBook | null;
  isConfirmedMissing: boolean;
}

export interface ReaderLayoutContext extends ReaderRequestBookContext {
  meta: ResolvedBookIdentity;
  seo: ReaderSeoMetadataPayload;
  hasVerifiedCover: boolean;
  translations: RelationalTranslationOption[];
  collectionLinks: ReaderCollectionLink[];
}

/**
 * Request-scoped `React.cache` resolver fetching only the base navigation mode and catalog volume
 * payload shared across `page.tsx` and `resolveReaderLayoutContext` without running R2 cover or SEO builders.
 */
export const resolveReaderRequestBook = cache(
  async (bookId: number): Promise<ReaderRequestBookContext> => {
    const isClientTransition = await isClientSideNavigation();
    const bookData =
      !isClientTransition || hasFreshServerMetadata(bookId)
        ? await fetchBookData(bookId)
        : null;
    const isConfirmedMissing =
      !isClientTransition && !bookData && isConfirmedMissingBook(bookId);
    return { isClientTransition, bookData, isConfirmedMissing };
  }
);

/**
 * Request-scoped `React.cache` bundle computing metadata, SEO descriptions/JSON-LD, and R2 cover
 * verification once per SSR pass across both `generateMetadata` and `BookReaderLayout`.
 */
export const resolveReaderLayoutContext = cache(
  async (bookId: number): Promise<ReaderLayoutContext> => {
    const { isClientTransition, bookData, isConfirmedMissing } =
      await resolveReaderRequestBook(bookId);
    const meta = resolveBookMetadata({
      id: bookId,
      booksData: bookData ? { count: 1, next: null, previous: null, results: [bookData] } : null,
    });
    const baseSeo = buildReaderSeoMetadataPayload(meta, bookId, bookData?.formats, bookData);
    const shouldFetchExtendedSsr =
      !isClientTransition && Boolean(bookData) && !baseSeo.isUsRestricted && bookData?.content_format !== 'none';

    const needsAuthors = Array.isArray(meta.authors) && meta.authors.length > 0;
    const needsCollections = Array.isArray(meta.bookshelves) && meta.bookshelves.length > 0;

    const [bundleResult, requestCountry, verifiedAuthors, collectionLookup] =
      shouldFetchExtendedSsr
        ? await Promise.all([
            fetchReaderBundle(bookId),
            resolveSsrRequestCountry(),
            needsAuthors ? getMemoizedVerifiedAuthors() : Promise.resolve([] as TaxonomyList),
            needsCollections
              ? getMemoizedCollectionLookup()
              : Promise.resolve(new Map<string, ReaderCollectionLink>()),
          ])
        : [
            { bundle: null, supabaseUnavailable: false },
            'US',
            [] as TaxonomyList,
            new Map<string, ReaderCollectionLink>(),
          ];

    const hasVerifiedCover = bundleResult.bundle
      ? Boolean(bundleResult.bundle.hasCover)
      : shouldFetchExtendedSsr
        ? await checkBookCoverAvailable(bookId)
        : false;
    const translations = bundleResult.bundle
      ? filterReaderTranslationsForCountry(
          bundleResult.bundle.rawTranslations,
          requestCountry
        )
      : ([] as RelationalTranslationOption[]);

    const primaryAuthorHub =
      resolveVerifiedAuthorHub(
        meta.authors,
        verifiedAuthors.length > 0 ? verifiedAuthors : undefined
      ) ?? baseSeo.primaryAuthorHub;

    const collectionLinks = matchCollectionsFromLookup(meta.bookshelves, collectionLookup);

    return {
      isClientTransition,
      bookData,
      isConfirmedMissing,
      meta,
      seo: {
        ...baseSeo,
        primaryAuthorHub,
      },
      hasVerifiedCover,
      translations,
      collectionLinks,
    };
  }
);
