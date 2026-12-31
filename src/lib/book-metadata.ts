/**
 * @module
 * @scope Canonical bibliographic identity normalization, placeholder guard predicates (`isPlaceholderAuthor`,
 *        `isPlaceholderTitle`), canonical SERP title/excerpt formatters (`formatReaderDocumentTitle`,
 *        `truncateTextAtWordBoundary`, `resolveBookOpeningSnippet`), multi-pool book & author-lifespan resolution utilities,
 *        and local copyright evaluation (`evaluateLocalBookCopyright`), plus UI lifespan formatting (`formatAuthorLifespan`), hero-to-catalog normalization (`resolveFeaturedBookPayload`), and shared `book-content` cache helpers (`buildBookContentQueryKey`, `isCorruptedBinaryBookText`).
 * @invariant Identify generic fallback strings (`"Anonymous"`, `"Unknown Author"`, `"Classic Literature"`, `"Classic Masterwork"`, `"Volume #N"`, `"Gutenberg Volume #N"`) consistently so storage, sync, and ledger layers never overwrite authentic author metadata or titles with placeholders.
 * @invariant Resolve authentic title/author identity in priority order `FEATURED_HERO_BOOKS` / `currentBook` -> `booksData` -> `localBook` -> `extractedMeta` while cleaning raw Project Gutenberg title preambles (`cleanBookTitle`), preserve `' — Read Free Online | <siteName>'` within `MAX_READER_TITLE_LENGTH` inside `formatReaderDocumentTitle`, prioritize verified lifespan-bearing or non-placeholder records cleanly in `findBestBookInPools`, `deduplicateRichestBooksById`, and `resolveBestAuthorListFromPools`, build canonical jurisdiction-partitioned 4-tuple React Query keys via `buildBookContentQueryKey` alongside binary corruption detection via `isCorruptedBinaryBookText`, and enforce fail-closed local jurisdiction evaluation (`evaluateLocalBookCopyright`) across both authors and translators ahead of local text/archive playback or client export.
 * @rationale Consistent placeholder detection, SERP title-budget preservation, and shared local copyright verification across Reader, rich archives, Bookshelf, Exports, Cloud Sync, and IndexedDB prevent metadata loss, title truncation, and jurisdiction-bypass regressions without layer violations.
 * @adr ADR-016, ADR-070, ADR-074, ADR-089, ADR-090
 */

import type {
  CatalogBook,
  CatalogResponse,
  Book,
  Author,
  BookContentFormat,
} from '@/types/book.types';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { SITE_CONFIG } from '@/config/site-config';
import { buildR2CoverUrl, formatAuthorNames, formatPrimarySubject } from '@/lib/utils';
import {
  isBookPublicDomainInJurisdiction,
  LegalRestrictionError,
  normalizeCountryCode,
  parseLifespansFromName,
} from '@/lib/copyright-engine';

export interface ResolvedBookIdentity {
  id: number;
  title: string;
  author: string;
  displayAuthor: string;
  primarySubject: string;
  subjects: string[];
  bookshelves: string[];
  languages: string[];
  isPublicDomain: boolean;
  authors: Author[];
  translators: Author[];
}

export interface ResolveBookMetadataParams {
  id: number;
  currentBook?: CatalogBook | Book | null;
  booksData?: CatalogResponse | null;
  localBook?: CatalogBook | Book | null;
  extractedMeta?: { title?: string; author?: string; language?: string } | null;
}

/**
 * Strips raw Project Gutenberg preamble prefixes from title strings, e.g.:
 * "The Project Gutenberg eBook of Frankenstein; Or, The Modern Prometheus" -> "Frankenstein; Or, The Modern Prometheus"
 * "The Project Gutenberg EBook of ..." -> "..."
 * "Project Gutenberg's ..." -> "..."
 */
export function cleanBookTitle(title?: string | null): string {
  if (!title || typeof title !== 'string') return '';
  let clean = title.replace(/\s+/g, ' ').trim();
  clean = clean.replace(/^the project gutenberg (?:ebook|e-book|edition)\s+(?:of\s+)?/i, '');
  clean = clean.replace(/^project gutenberg(?:'s)?\s+(?:ebook|e-book|edition)?\s*(?:of\s+)?/i, '');
  clean = clean.replace(/^the gutenberg (?:ebook|e-book|edition)\s+(?:of\s+)?/i, '');
  return clean.trim() || title.trim();
}

/**
 * Validates whether an author string is a non-empty, authentic author name
 * rather than a generic fallback placeholder.
 */
export function isPlaceholderAuthor(author?: string | null): boolean {
  if (!author || typeof author !== 'string') return true;
  const trimmed = author.trim().toLowerCase();
  return (
    trimmed === '' ||
    trimmed === 'unknown' ||
    trimmed === 'unknown author' ||
    trimmed === 'anonymous' ||
    trimmed === 'classic literature' ||
    trimmed === 'classic masterwork' ||
    trimmed === 'public domain classic' ||
    trimmed === 'the author' ||
    trimmed === 'project gutenberg' ||
    trimmed === 'various' ||
    trimmed === 'various authors'
  );
}

/**
 * Validates whether a title string is a non-empty, authentic literary title
 * rather than a generic fallback placeholder.
 */
export function isPlaceholderTitle(title?: string | null): boolean {
  if (!title || typeof title !== 'string') return true;
  const trimmed = title.trim().toLowerCase();
  return (
    trimmed === '' ||
    trimmed === 'unknown volume' ||
    trimmed === 'public domain classic' ||
    /^(?:gutenberg\s+)?volume #\d+$/.test(trimmed) ||
    trimmed === 'the project gutenberg ebook' ||
    trimmed === 'the project gutenberg e-book' ||
    trimmed === 'project gutenberg ebook'
  );
}

/**
 * Validates whether an author list contains at least one non-placeholder author name.
 */
export function hasAuthenticAuthors(
  authors?: Array<Author | string | { name?: string | null } | null | undefined> | null
): boolean {
  if (!Array.isArray(authors) || authors.length === 0) return false;
  return authors.some((a) => {
    const name = typeof a === 'string' ? a : a?.name;
    return Boolean(name && !isPlaceholderAuthor(name));
  });
}

/**
 * Validates whether an author list contains at least one author with known birth or death years
 * (either via numeric `birth_year`/`death_year` fields or lifespans embedded in the author name string).
 */
export function hasAuthorLifespans(
  authors?: Array<
    | Author
    | string
    | { name?: string | null; birth_year?: number | null; death_year?: number | null }
    | null
    | undefined
  > | null
): boolean {
  if (!Array.isArray(authors) || authors.length === 0) return false;
  return authors.some((a) => {
    if (!a) return false;
    if (typeof a === 'string') {
      const parsed = parseLifespansFromName(a);
      return parsed.birthYear != null || parsed.deathYear != null;
    }
    if (a.birth_year != null || a.death_year != null) return true;
    if (a.name) {
      const parsed = parseLifespansFromName(a.name);
      return parsed.birthYear != null || parsed.deathYear != null;
    }
    return false;
  });
}

export interface FormatAuthorLifespanOptions {
  formatBce?: boolean;
  fallback?: string | null;
  wrapInParens?: boolean;
  includeBirthOnly?: boolean;
  useUnknownBounds?: boolean;
}

/**
 * Formats optional author birth/death years consistently across SEO hubs, directory cards,
 * timeline badges, and bibliographic dossiers (keeps `formatAuthorWithLifespan` ASCII serialization separate).
 */
export function formatAuthorLifespan(
  birthYear?: number | null,
  deathYear?: number | null,
  options: FormatAuthorLifespanOptions = {}
): string | null {
  const {
    formatBce = false,
    fallback = null,
    wrapInParens = false,
    includeBirthOnly = true,
    useUnknownBounds = false,
  } = options;

  const hasBirth = typeof birthYear === 'number';
  const hasDeath = typeof deathYear === 'number';
  const fmtYear = (year: number): string =>
    formatBce && year < 0 ? `${Math.abs(year)} BCE` : String(year);

  let formatted: string | null = null;
  if (useUnknownBounds) {
    if (hasBirth || hasDeath) {
      formatted = `${hasBirth ? fmtYear(birthYear) : '?'}–${hasDeath ? fmtYear(deathYear) : '?'}`;
    }
  } else if (hasBirth && hasDeath) {
    formatted = `${fmtYear(birthYear)}–${fmtYear(deathYear)}`;
  } else if (hasDeath) {
    formatted = `d. ${fmtYear(deathYear)}`;
  } else if (hasBirth && includeBirthOnly) {
    formatted = `b. ${fmtYear(birthYear)}`;
  }

  if (!formatted) return fallback;
  return wrapInParens ? ` (${formatted})` : formatted;
}

/**
 * Parses string authors or lifespan-less structured `Author` entries into full lifespan-bearing `Author` objects.
 */
export function normalizeAuthorWithLifespans(author: string | Author): Author {
  if (typeof author === 'string') {
    const parsed = parseLifespansFromName(author);
    return {
      name: author,
      birth_year: parsed.birthYear,
      death_year: parsed.deathYear,
    };
  }
  if (author.birth_year == null && author.death_year == null && author.name) {
    const parsed = parseLifespansFromName(author.name);
    return {
      ...author,
      birth_year: parsed.birthYear,
      death_year: parsed.deathYear,
    };
  }
  return author;
}

/**
 * Searches ordered collection pools for the first book matching `bookId` and an optional predicate.
 */
export function findBookInPools<T extends { id: number }>(
  bookId: number,
  pools: ReadonlyArray<ReadonlyArray<T> | null | undefined>,
  predicate?: (book: T) => boolean
): T | undefined {
  for (const pool of pools) {
    if (!pool || pool.length === 0) continue;
    const match = pool.find((b) => b && b.id === bookId && (!predicate || predicate(b)));
    if (match) return match;
  }
  return undefined;
}

/**
 * Selects the richer `CatalogBook` between two records sharing an ID, prioritizing
 * non-placeholder titles, contributor lifespans, and authentic non-placeholder authors.
 */
export function selectRicherCatalogBook(
  existing: CatalogBook,
  candidate: CatalogBook
): CatalogBook {
  const existingHasTitle = !isPlaceholderTitle(existing.title);
  const candidateHasTitle = !isPlaceholderTitle(candidate.title);
  if (existingHasTitle && !candidateHasTitle) {
    return !existing.content_format && candidate.content_format
      ? { ...existing, content_format: candidate.content_format }
      : existing;
  }
  if (!existingHasTitle && candidateHasTitle) {
    return {
      ...existing,
      ...candidate,
      content_format: candidate.content_format ?? existing.content_format,
      authors:
        hasAuthorLifespans(candidate.authors) || !hasAuthorLifespans(existing.authors)
          ? candidate.authors
          : existing.authors,
    };
  }
  const existingHasLifespans = hasAuthorLifespans(existing.authors);
  const candidateHasLifespans = hasAuthorLifespans(candidate.authors);
  if (existingHasLifespans && !candidateHasLifespans) {
    return !existing.content_format && candidate.content_format
      ? { ...existing, content_format: candidate.content_format }
      : existing;
  }
  const existingHasAuthors = hasAuthenticAuthors(existing.authors);
  const candidateHasAuthors = hasAuthenticAuthors(candidate.authors);
  if (existingHasAuthors && !candidateHasAuthors) {
    return !existing.content_format && candidate.content_format
      ? { ...existing, content_format: candidate.content_format }
      : existing;
  }
  return !candidate.content_format && existing.content_format
    ? { ...candidate, content_format: existing.content_format }
    : candidate;
}

/**
 * Resolves the highest-fidelity `CatalogBook` for `bookId` across ordered pools, preferring
 * lifespan-bearing entries and optionally falling back to bundled `FEATURED_HERO_BOOKS`.
 */
export function findBestBookInPools(
  bookId: number,
  pools: ReadonlyArray<ReadonlyArray<CatalogBook> | null | undefined>,
  options?: {
    includeFeaturedFallback?: boolean;
    requireAuthenticMeta?: boolean;
  }
): CatalogBook | undefined {
  if (!Number.isInteger(bookId) || bookId <= 0) return undefined;
  const requireAuthenticMeta = Boolean(options?.requireAuthenticMeta);
  const isEligible = (book: CatalogBook | undefined): book is CatalogBook => {
    if (!book) return false;
    if (!requireAuthenticMeta) return true;
    return !isPlaceholderTitle(book.title) && hasAuthenticAuthors(book.authors);
  };

  let bestMatch: CatalogBook | undefined;
  for (const pool of pools) {
    if (!pool || pool.length === 0) continue;
    const match = pool.find((b) => b && b.id === bookId);
    if (!isEligible(match)) continue;
    bestMatch = bestMatch ? selectRicherCatalogBook(bestMatch, match) : match;
    if (!isPlaceholderTitle(bestMatch.title) && hasAuthorLifespans(bestMatch.authors)) {
      return bestMatch;
    }
  }

  if (options?.includeFeaturedFallback) {
    const hero = FEATURED_HERO_BOOKS.find((h) => h.id === bookId);
    if (hero) {
      const heroBook = featuredHeroToCatalogBook(hero);
      return bestMatch ? selectRicherCatalogBook(bestMatch, heroBook) : heroBook;
    }
  }

  return bestMatch;
}

/**
 * Deduplicates ordered `CatalogBook` pools by book ID while retaining the highest-fidelity entry per volume.
 */
export function deduplicateRichestBooksById(
  pools: ReadonlyArray<ReadonlyArray<CatalogBook> | null | undefined>
): CatalogBook[] {
  const bestById = new Map<number, CatalogBook>();
  for (const pool of pools) {
    if (!pool || pool.length === 0) continue;
    for (const candidate of pool) {
      if (!candidate || typeof candidate.id !== 'number') continue;
      const existing = bestById.get(candidate.id);
      bestById.set(
        candidate.id,
        existing ? selectRicherCatalogBook(existing, candidate) : candidate
      );
    }
  }
  return Array.from(bestById.values());
}

/**
 * Resolves the best author array for `bookId` across ordered primary candidates, `CatalogBook` pools,
 * position author strings, and `FEATURED_HERO_BOOKS`, enforcing either lifespan presence or non-placeholder identity.
 */
export function resolveBestAuthorListFromPools(params: {
  bookId: number;
  primaryCandidates?: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined>;
  bookPools?: ReadonlyArray<
    ReadonlyArray<{ id: number; authors?: ReadonlyArray<Author | string> }> | null | undefined
  >;
  positionAuthors?: ReadonlyArray<string> | null;
  includeFeaturedFallback?: boolean;
  requireLifespans?: boolean;
}): (Author | string)[] | undefined {
  const {
    bookId,
    primaryCandidates,
    bookPools,
    positionAuthors,
    includeFeaturedFallback = false,
    requireLifespans = false,
  } = params;

  const isAcceptable = (
    list: ReadonlyArray<Author | string> | null | undefined
  ): list is (Author | string)[] => {
    if (!Array.isArray(list) || list.length === 0) return false;
    return requireLifespans ? hasAuthorLifespans(list as (Author | string)[]) : hasAuthenticAuthors(list as (Author | string)[]);
  };

  if (primaryCandidates) {
    for (const candidate of primaryCandidates) {
      if (isAcceptable(candidate)) {
        return [...candidate];
      }
    }
  }

  if (bookPools) {
    for (const pool of bookPools) {
      if (!pool || pool.length === 0) continue;
      const match = pool.find((b) => b && b.id === bookId);
      if (match && isAcceptable(match.authors)) {
        return [...match.authors];
      }
    }
  }

  if (positionAuthors && positionAuthors.length > 0) {
    if (requireLifespans) {
      if (hasAuthorLifespans(positionAuthors as string[])) {
        return [...positionAuthors];
      }
    } else {
      const valid = positionAuthors.filter((name) => name && !isPlaceholderAuthor(name));
      if (valid.length > 0) {
        return valid;
      }
    }
  }

  if (includeFeaturedFallback) {
    const hero = FEATURED_HERO_BOOKS.find((h) => h.id === bookId);
    if (hero) {
      if (requireLifespans) {
        if (hero.authorBirthYear != null || hero.authorDeathYear != null) {
          return [
            {
              name: hero.author,
              birth_year: hero.authorBirthYear ?? null,
              death_year: hero.authorDeathYear ?? null,
            },
          ];
        }
      } else if (hero.author && !isPlaceholderAuthor(hero.author)) {
        return [
          {
            name: hero.author,
            birth_year: hero.authorBirthYear ?? null,
            death_year: hero.authorDeathYear ?? null,
          },
        ];
      }
    }
  }

  return undefined;
}

export interface EvaluateLocalBookCopyrightParams {
  bookId: number;
  clientCountry: string;
  primaryCandidates?: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined>;
  translatorCandidates?: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined>;
  bookPools?: ReadonlyArray<
    ReadonlyArray<Pick<Book, 'id'> & { authors: (Author | string)[]; translators?: Author[] }>
  >;
  positionAuthors?: ReadonlyArray<string>;
  copyright?: boolean | null;
  allowWithoutLifespans?: boolean;
}

export type LocalCopyrightVerdict = 'allowed' | 'needs_server_verification';

function resolveTranslatorListFromPools(
  bookId: number,
  translatorCandidates: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined>,
  bookPools: ReadonlyArray<ReadonlyArray<Pick<Book, 'id'> & { translators?: Author[] }>>
): Author[] | undefined {
  const poolMatches: Author[][] = [];
  for (const pool of bookPools) {
    if (!Array.isArray(pool)) continue;
    const match = pool.find((item) => item?.id === bookId);
    if (match && Array.isArray(match.translators) && match.translators.length > 0) {
      poolMatches.push(match.translators);
    }
  }

  for (const candidate of [...translatorCandidates, ...poolMatches]) {
    if (!Array.isArray(candidate) || candidate.length === 0) continue;
    const normalized = candidate
      .map(normalizeAuthorWithLifespans)
      .filter((entry) => Boolean(entry.name && !isPlaceholderAuthor(entry.name)));
    if (normalized.some((entry) => entry.death_year != null || entry.birth_year != null)) {
      return normalized;
    }
  }

  return undefined;
}

/**
 * Evaluates whether a locally cached or exported book is cleared in `clientCountry`.
 * Throws `LegalRestrictionError` (`HTTP 451`) when known author or translator lifespans
 * (or an explicit `copyright === true` flag) fail the regional statutory term.
 * Returns `'needs_server_verification'` when non-US lifespan dates are unavailable and
 * `allowWithoutLifespans` is `false`.
 */
export function evaluateLocalBookCopyright(
  params: EvaluateLocalBookCopyrightParams
): LocalCopyrightVerdict {
  const {
    bookId,
    clientCountry,
    primaryCandidates = [],
    translatorCandidates = [],
    bookPools = [],
    positionAuthors,
    copyright,
    allowWithoutLifespans = false,
  } = params;

  if (clientCountry === 'US' && copyright !== true) {
    return 'allowed';
  }

  const resolvedAuthors = resolveBestAuthorListFromPools({
    bookId,
    primaryCandidates,
    bookPools,
    positionAuthors,
    includeFeaturedFallback: true,
    requireLifespans: true,
  });
  const resolvedTranslators = resolveTranslatorListFromPools(
    bookId,
    translatorCandidates,
    bookPools
  );

  const hasLifespanEvidence =
    (resolvedAuthors && resolvedAuthors.length > 0) ||
    (resolvedTranslators && resolvedTranslators.length > 0) ||
    copyright === true;

  if (hasLifespanEvidence) {
    const evaluation = isBookPublicDomainInJurisdiction(
      {
        copyright: copyright ?? false,
        authors: resolvedAuthors ?? [],
        ...(resolvedTranslators ? { translators: resolvedTranslators } : {}),
      },
      clientCountry
    );
    if (!evaluation.isAllowed) {
      throw new LegalRestrictionError({
        country: clientCountry,
        rule: evaluation.rule,
        restrictingAuthor: evaluation.restrictingAuthor,
        restrictingDeathYear: evaluation.restrictingDeathYear,
        publicDomainYear: evaluation.publicDomainYear,
        reason: evaluation.reason,
      });
    }
    return 'allowed';
  }

  return allowWithoutLifespans ? 'allowed' : 'needs_server_verification';
}

/**
 * Converts a curated `FeaturedHeroBook` fixture (or partial hero metadata) into a canonical `CatalogBook` payload.
 */
export function featuredHeroToCatalogBook(
  hero: {
    id: number;
    title: string;
    author?: string;
    authorBirthYear?: number | null;
    authorDeathYear?: number | null;
    primarySubject?: string;
  },
  options?: {
    formats?: Record<string, string>;
    downloadCount?: number;
    contentFormat?: BookContentFormat;
  }
): CatalogBook {
  return {
    id: hero.id,
    title: hero.title,
    authors: [
      {
        name: hero.author || 'Classic Masterwork',
        birth_year: hero.authorBirthYear ?? null,
        death_year: hero.authorDeathYear ?? null,
      },
    ],
    translators: [],
    subjects: [hero.primarySubject || 'Classic Literature'],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    content_format: options?.contentFormat ?? 'txt',
    formats:
      options?.formats ??
      (buildR2CoverUrl(hero.id) ? { 'image/jpeg': buildR2CoverUrl(hero.id)! } : {}),
    download_count: options?.downloadCount ?? 0,
  };
}

/**
 * Canonical domain resolver: Determines the optimal title, author, subjects, and language
 * for a book across all available tiers (Client Store, Static Fixtures, API Results, and Gutenberg Raw Headers).
 */
export function resolveBookMetadata({
  id,
  currentBook,
  booksData,
  localBook,
  extractedMeta,
}: ResolveBookMetadataParams): ResolvedBookIdentity {
  const numericId = typeof id === 'number' ? id : parseInt(String(id), 10) || 0;

  // Tier 1: Static Preloaded Fixture (0ms instant match for curated classics)
  const featuredFixture = numericId > 0
    ? FEATURED_HERO_BOOKS.find((fb) => fb.id === numericId)
    : undefined;

  // Tier 2: Zustand Client Store (If currently selected book matches requested ID)
  const storeBook = currentBook?.id === numericId ? currentBook : undefined;

  // Tier 3: REST API Query Results
  const apiBook = booksData?.results?.find((b: CatalogBook) => b.id === numericId);

  // Tier 4: Local Collection / Offline Record Fallback (matched ID)
  const matchedLocalBook = localBook?.id === numericId ? localBook : undefined;

  // Author Resolution Priority: Store -> Fixture -> API -> Local Collection -> Raw Text Header
  const rawStoreAuthor = storeBook?.authors ? formatAuthorNames(storeBook.authors) : '';
  const rawFixtureAuthor = featuredFixture ? formatAuthorNames(featuredFixture.author) : '';
  const rawApiAuthor = apiBook?.authors ? formatAuthorNames(apiBook.authors) : '';
  const rawLocalAuthor = matchedLocalBook?.authors ? formatAuthorNames(matchedLocalBook.authors) : '';
  let rawExtractedAuthor = extractedMeta?.author ? formatAuthorNames(extractedMeta.author) : '';
  if (rawExtractedAuthor) {
    rawExtractedAuthor = rawExtractedAuthor.replace(/^by\s+/i, '').trim();
  }

  const resolvedAuthor =
    (!isPlaceholderAuthor(rawStoreAuthor) ? rawStoreAuthor : '') ||
    (!isPlaceholderAuthor(rawFixtureAuthor) ? rawFixtureAuthor : '') ||
    (!isPlaceholderAuthor(rawApiAuthor) ? rawApiAuthor : '') ||
    (!isPlaceholderAuthor(rawLocalAuthor) ? rawLocalAuthor : '') ||
    (!isPlaceholderAuthor(rawExtractedAuthor) ? rawExtractedAuthor : '') ||
    rawFixtureAuthor ||
    '';

  // Title Resolution Priority: Store -> Fixture -> API -> Local Collection -> Raw Text Header -> Fallback
  const rawStoreTitle = cleanBookTitle(storeBook?.title);
  const rawFixtureTitle = cleanBookTitle(featuredFixture?.title);
  const rawApiTitle = cleanBookTitle(apiBook?.title);
  const rawLocalTitle = cleanBookTitle(matchedLocalBook?.title);
  const rawExtractedTitle = cleanBookTitle(extractedMeta?.title);

  const candidateTitle =
    (!isPlaceholderTitle(rawStoreTitle) ? rawStoreTitle : '') ||
    (!isPlaceholderTitle(rawFixtureTitle) ? rawFixtureTitle : '') ||
    (!isPlaceholderTitle(rawApiTitle) ? rawApiTitle : '') ||
    (!isPlaceholderTitle(rawLocalTitle) ? rawLocalTitle : '') ||
    (!isPlaceholderTitle(rawExtractedTitle) ? rawExtractedTitle : '') ||
    rawFixtureTitle ||
    rawStoreTitle ||
    rawApiTitle ||
    rawLocalTitle ||
    rawExtractedTitle ||
    (numericId > 0 ? `Gutenberg Volume #${numericId}` : 'Public Domain Classic');

  const resolvedTitle = cleanBookTitle(candidateTitle);

  const filterNonEmptyStrings = (values?: unknown): string[] =>
    Array.isArray(values)
      ? values.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];

  // Primary Subject, Subjects & Curated Bookshelves
  const storeSubjects = filterNonEmptyStrings(storeBook?.subjects);
  const apiSubjects = filterNonEmptyStrings(apiBook?.subjects);
  const localSubjects = filterNonEmptyStrings(matchedLocalBook?.subjects);
  const resolvedSubjects =
    storeSubjects.length > 0
      ? storeSubjects
      : apiSubjects.length > 0
      ? apiSubjects
      : localSubjects.length > 0
      ? localSubjects
      : featuredFixture?.primarySubject
      ? [featuredFixture.primarySubject]
      : [];

  const storeBookshelves =
    storeBook && 'bookshelves' in storeBook ? filterNonEmptyStrings(storeBook.bookshelves) : [];
  const apiBookshelves = filterNonEmptyStrings(apiBook?.bookshelves);
  const localBookshelves =
    matchedLocalBook && 'bookshelves' in matchedLocalBook
      ? filterNonEmptyStrings(matchedLocalBook.bookshelves)
      : [];
  const resolvedBookshelves =
    storeBookshelves.length > 0
      ? storeBookshelves
      : apiBookshelves.length > 0
      ? apiBookshelves
      : localBookshelves;

  const primarySubject =
    (storeSubjects.length > 0 && formatPrimarySubject(storeSubjects)) ||
    featuredFixture?.primarySubject ||
    (apiSubjects.length > 0 && formatPrimarySubject(apiSubjects)) ||
    (localSubjects.length > 0 && formatPrimarySubject(localSubjects)) ||
    'Classic Literature';

  // Languages Resolution Priority: Store (matching ID) -> API Result -> Local Collection -> Raw Header Extraction -> Fallback ['en']
  const resolvedLanguages =
    (storeBook?.languages && storeBook.languages.length > 0 ? storeBook.languages : undefined) ||
    (apiBook?.languages && apiBook.languages.length > 0 ? apiBook.languages : undefined) ||
    (matchedLocalBook?.languages && matchedLocalBook.languages.length > 0
      ? matchedLocalBook.languages
      : undefined) ||
    (extractedMeta?.language ? [extractedMeta.language] : undefined) ||
    ['en'];

  // Structured Authors & Translators Resolution Priority
  let resolvedAuthors: Author[] = [];
  let resolvedTranslators: Author[] = [];

  const toAuthorWithParsedLifespans = normalizeAuthorWithLifespans;

  const extractNormalizedBookAuthors = (book?: CatalogBook | Book | null): Author[] | undefined => {
    if (!book) return undefined;
    if ('authorDetails' in book && Array.isArray(book.authorDetails) && book.authorDetails.length > 0) {
      return book.authorDetails.map(toAuthorWithParsedLifespans);
    }
    if (book.authors && book.authors.length > 0) {
      return book.authors.map(toAuthorWithParsedLifespans);
    }
    return undefined;
  };

  const storeNormalizedAuthors = extractNormalizedBookAuthors(storeBook);
  const localNormalizedAuthors = extractNormalizedBookAuthors(matchedLocalBook);

  // Tier A: If apiBook has authors with lifespans (or no fixture/store/local has lifespans)
  if (
    apiBook?.authors &&
    apiBook.authors.length > 0 &&
    (apiBook.authors.some((a) => a.birth_year != null || a.death_year != null) ||
      (!storeNormalizedAuthors?.some((a) => a.birth_year != null || a.death_year != null) &&
        !localNormalizedAuthors?.some((a) => a.birth_year != null || a.death_year != null) &&
        !featuredFixture))
  ) {
    resolvedAuthors = apiBook.authors.map(toAuthorWithParsedLifespans);
    resolvedTranslators = apiBook.translators || [];
  }
  // Tier B: If storeBook (via authorDetails or authors) has lifespans
  else if (
    storeNormalizedAuthors &&
    storeNormalizedAuthors.length > 0 &&
    storeNormalizedAuthors.some((a) => a.birth_year != null || a.death_year != null)
  ) {
    resolvedAuthors = storeNormalizedAuthors;
    resolvedTranslators = (storeBook as CatalogBook)?.translators || [];
  }
  // Tier C: Curated static fixture (with authorBirthYear / authorDeathYear)
  else if (featuredFixture) {
    resolvedAuthors = [
      {
        name: featuredFixture.author,
        birth_year: featuredFixture.authorBirthYear ?? null,
        death_year: featuredFixture.authorDeathYear ?? null,
      },
    ];
    resolvedTranslators = [];
  }
  // Tier D: Local shelf / offline book with contributor lifespans
  else if (
    localNormalizedAuthors &&
    localNormalizedAuthors.length > 0 &&
    localNormalizedAuthors.some((a) => a.birth_year != null || a.death_year != null)
  ) {
    resolvedAuthors = localNormalizedAuthors;
    resolvedTranslators = (matchedLocalBook as CatalogBook)?.translators || [];
  }
  // Tier E: Fallback to storeBook or localBook if present
  else if (storeNormalizedAuthors && storeNormalizedAuthors.length > 0) {
    resolvedAuthors = storeNormalizedAuthors;
    resolvedTranslators = (storeBook as CatalogBook)?.translators || [];
  } else if (localNormalizedAuthors && localNormalizedAuthors.length > 0) {
    resolvedAuthors = localNormalizedAuthors;
    resolvedTranslators = (matchedLocalBook as CatalogBook)?.translators || [];
  }
  // Tier F: Plain resolvedAuthor string
  else if (resolvedAuthor) {
    resolvedAuthors = [toAuthorWithParsedLifespans(resolvedAuthor)];
    resolvedTranslators = [];
  }

  return {
    id: numericId,
    title: resolvedTitle,
    author: resolvedAuthor,
    displayAuthor: resolvedAuthor || 'Public Domain Classic',
    primarySubject,
    subjects: resolvedSubjects,
    bookshelves: resolvedBookshelves,
    languages: resolvedLanguages,
    isPublicDomain: true,
    authors: resolvedAuthors,
    translators: resolvedTranslators,
  };
}

export const MAX_READER_TITLE_LENGTH = 78;

function stripSubtitleIfNeeded(rawTitle: string): string {
  const withoutColon = rawTitle.split(/:\s+/)[0]?.trim();
  if (withoutColon && withoutColon.length >= 10) return withoutColon;
  const withoutSemicolon = rawTitle.split(/;\s+/)[0]?.trim();
  if (withoutSemicolon && withoutSemicolon.length >= 10) return withoutSemicolon;
  return rawTitle;
}

/**
 * Formats keyword-first SERP document titles consistently across SSR metadata and client navigation,
 * trimming overly long titles so `"Read Free Online"` remains visible without SERP suffix clipping.
 */
export function formatReaderDocumentTitle(
  title: string,
  displayAuthor?: string | null,
  siteName: string = SITE_CONFIG.NAME
): string {
  const cleanTitle = (title || '').trim() || 'Public Domain Classic';
  const cleanAuthor =
    displayAuthor && !isPlaceholderAuthor(displayAuthor) ? displayAuthor.trim() : '';
  const suffix = ` — Read Free Online | ${siteName}`;
  const full = cleanAuthor
    ? `${cleanTitle} by ${cleanAuthor}${suffix}`
    : `${cleanTitle}${suffix}`;
  if (full.length <= MAX_READER_TITLE_LENGTH) {
    return full;
  }

  const budget = Math.max(20, MAX_READER_TITLE_LENGTH - suffix.length);
  const compactTitle = stripSubtitleIfNeeded(cleanTitle);

  if (cleanAuthor) {
    const compactWithAuthor = `${compactTitle} by ${cleanAuthor}${suffix}`;
    if (compactWithAuthor.length <= MAX_READER_TITLE_LENGTH) {
      return compactWithAuthor;
    }
    const authorPart = ` by ${cleanAuthor}`;
    const titleBudgetWithAuthor = budget - authorPart.length;
    if (titleBudgetWithAuthor >= 16) {
      return `${truncateTextAtWordBoundary(compactTitle, titleBudgetWithAuthor)}${authorPart}${suffix}`;
    }
  }

  return `${truncateTextAtWordBoundary(compactTitle, budget)}${suffix}`;
}

/**
 * Truncates prose cleanly at word boundaries without leaving trailing punctuation before ellipsis.
 */
export function truncateTextAtWordBoundary(rawText: string, maxLength: number): string {
  const collapsed = rawText.replace(/\s+/g, ' ').trim();
  if (!collapsed || collapsed.length <= maxLength) return collapsed;
  const sliced = collapsed.slice(0, Math.max(1, maxLength - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLength * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  return `${cutoff.replace(/[,;:\s]+$/, '')}…`;
}

export interface FeaturedBookPayloadInput {
  id: number;
  title: string;
  authors?: Author[];
  author?: string;
  authorBirthYear?: number | null;
  authorDeathYear?: number | null;
  primarySubject?: string;
  rawBook?: CatalogBook;
}

/**
 * Normalizes a featured hero book (direct `CatalogBook`, wrapper with `rawBook`, or lightweight hero card)
 * into a reader-ready `CatalogBook` payload with deterministic fallback ID selection.
 */
export function resolveFeaturedBookPayload(
  featured: FeaturedBookPayloadInput | CatalogBook | undefined,
  fallbackBook?: CatalogBook,
  defaultBookId = 1342
): { bookPayload: CatalogBook | null; bookId: number } {
  if (featured) {
    const featuredMeta = featured as FeaturedBookPayloadInput;
    const isDirectCatalogBook = Array.isArray(featuredMeta.authors) && !featuredMeta.rawBook;
    const bookPayload: CatalogBook = isDirectCatalogBook
      ? (featured as CatalogBook)
      : featuredMeta.rawBook ||
        featuredHeroToCatalogBook(
          {
            id: featured.id,
            title: featured.title,
            author: featuredMeta.author,
            authorBirthYear: featuredMeta.authorBirthYear,
            authorDeathYear: featuredMeta.authorDeathYear,
            primarySubject: featuredMeta.primarySubject,
          },
          { formats: {}, downloadCount: 50000 }
        );
    return { bookPayload, bookId: featured.id };
  }
  return {
    bookPayload: fallbackBook ?? null,
    bookId: fallbackBook?.id || defaultBookId,
  };
}

/**
 * Resolves the highest-priority literary hook across Supabase quote records and curated hero fixtures.
 */
export function resolveBookOpeningSnippet(bookId: number, bookData?: CatalogBook | null): string {
  const firstDbQuote = bookData?.quotes?.[0];
  const dbSnippet = firstDbQuote?.openingLine?.trim() || firstDbQuote?.quoteExcerpt?.trim();
  if (dbSnippet) return dbSnippet;
  const featuredFixture = FEATURED_HERO_BOOKS.find((b) => b.id === bookId);
  return featuredFixture?.openingLine || featuredFixture?.quoteExcerpt || '';
}

/**
 * Canonical 4-tuple React Query key for unabridged plain-text book content shared across
 * Reader hooks (`useBookContent`), offline downloads (`useOfflineBooks`), and exports (`book-export-runner`).
 */
export function buildBookContentQueryKey(
  bookId: number | undefined,
  effectiveCountry?: string | null,
  contentUrl?: string
) {
  const canonicalUrlKey = bookId && bookId > 0 ? undefined : contentUrl;
  return ['book-content', canonicalUrlKey, bookId, normalizeCountryCode(effectiveCountry)] as const;
}

/**
 * Detects corrupted gzip/binary book payloads decoded as UTF-8 text without false-positiving on Unicode prose.
 */
export function isCorruptedBinaryBookText(text: string): boolean {
  const sample = text.slice(0, 512);
  if (!sample) return false;
  if (sample.charCodeAt(0) === 0x1f) return true;

  let replacementCount = 0;
  let nulCount = 0;
  for (let i = 0; i < sample.length; i += 1) {
    const code = sample.charCodeAt(i);
    if (code === 0xfffd) {
      replacementCount += 1;
    } else if (code === 0x00) {
      nulCount += 1;
      if (nulCount >= 3) return true;
    }
  }

  return replacementCount >= 12 && replacementCount / sample.length >= 0.1;
}
