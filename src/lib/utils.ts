/**
 * @module src/lib/utils
 * @scope Core presentation, R2 asset URL derivation, protocol sanitization, raster image magic-byte inspection, author/LCSH normalization, and Tailwind class-merge utilities.
 * @invariant Map missing and legacy Project Gutenberg cover hosts (`GUTENBERG_COVER_HOSTS`) to same-origin R2 endpoints (`buildR2CoverUrl`, `buildR2TextUrl`, `buildR2BookFormats`, `resolveBookCoverUrl`) for positive integer book IDs, restrict `resolveBookCoverUrl` to allowlisted relative asset paths (`/covers/<id>.<ext>`, `/icons/*`, `/images/*` without `..`), `https:` URLs, same-origin browser `blob:` URLs (`window.location.origin`), and raster base64 `data:` images (upgrading/falling back invalid paths, cross-origin/SSR `blob:`, SVG/HTML/cleartext/script URIs to R2 defaults), and fall back safely to R2 defaults inside `extractBookFormats`.
 * @invariant Detect authentic raster images (`JPEG`, `PNG`, `GIF`, `WebP`) via `detectRasterImageMimeType` and `isValidRasterImageBlob`; enforce strict protocol allowlisting inside `sanitizeBookFormatUrl` (permitting only `https:`, optional `blob:`, and same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` or `/covers/<id>.jpg` paths when `allowInternalContentPath` is set) while rejecting `javascript:`, `data:`, `vbscript:`, `//`, and unencrypted `http:` URLs; unify lineage/nobility suffix and lifespan handling in `formatAuthorName` and cover visual states in `getBookCoverStateClasses`.
 * @rationale Eliminating runtime Gutenberg cover URLs, unverified non-raster cover payloads, and unsafe data/script URIs at the normalization boundary prevents browser mirror hotlinking, SVG/HTML content spoofing, and mixed-content/XSS URI injection across cards, shelves, bookmarks, and reader adapters.
 * @adr ADR-070, ADR-080, ADR-084, ADR-087, ADR-089
 */

import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { ROUTES } from '@/config/routes';
import type { BookContentFormat } from '@/types/book.types';

/**
 * Known Project Gutenberg & official mirror hostnames whose cover artwork is always served
 * deterministically from private Cloudflare R2 via `/covers/<bookId>.jpg`.
 */
export const GUTENBERG_COVER_HOSTS: ReadonlySet<string> = new Set([
  'www.gutenberg.org',
  'gutenberg.org',
  'aleph.gutenberg.org',
  'gutenberg.pglaf.org',
  'gutenberg.readingroo.ms',
]);

/**
 * Builds the canonical same-origin R2 cover path for a positive integer volume ID.
 */
export function buildR2CoverUrl(bookId?: number | null): string | null {
  if (typeof bookId !== 'number' || !Number.isInteger(bookId) || bookId <= 0) {
    return null;
  }
  return ROUTES.COVER_ASSET(Math.trunc(bookId));
}

/**
 * Builds the canonical same-origin R2 plain-text proxy URL for a positive integer volume ID.
 */
export function buildR2TextUrl(bookId?: number | null): string | null {
  if (typeof bookId !== 'number' || !Number.isInteger(bookId) || bookId <= 0) {
    return null;
  }
  return `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${Math.trunc(bookId)}`;
}

/**
 * Builds the canonical same-origin R2 EPUB archive proxy URL for a positive integer volume ID.
 */
export function buildR2EpubUrl(bookId?: number | null): string | null {
  if (typeof bookId !== 'number' || !Number.isInteger(bookId) || bookId <= 0) {
    return null;
  }
  return `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${Math.trunc(bookId)}&type=epub`;
}

/**
 * Builds the canonical same-origin R2 HTML zip archive proxy URL for a positive integer volume ID.
 */
export function buildR2HtmlZipUrl(bookId?: number | null): string | null {
  if (typeof bookId !== 'number' || !Number.isInteger(bookId) || bookId <= 0) {
    return null;
  }
  return `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${Math.trunc(bookId)}&type=html_zip`;
}

/**
 * Synthesizes uniform R2-backed format URLs (`text/plain; charset=utf-8`, `application/epub+zip`,
 * or `text/html`, plus `image/jpeg`) deterministically from `bookId` and `contentFormat`.
 */
export function buildR2BookFormats(
  bookId?: number | null,
  contentFormat: BookContentFormat = 'txt'
): Record<string, string> {
  const coverUrl = buildR2CoverUrl(bookId);
  const readingFormat: Record<string, string> = {};
  if (contentFormat === 'txt') {
    const textUrl = buildR2TextUrl(bookId);
    if (textUrl) readingFormat['text/plain; charset=utf-8'] = textUrl;
  } else if (contentFormat === 'epub') {
    const epubUrl = buildR2EpubUrl(bookId);
    if (epubUrl) readingFormat['application/epub+zip'] = epubUrl;
  } else if (contentFormat === 'html_zip') {
    const htmlUrl = buildR2HtmlZipUrl(bookId);
    if (htmlUrl) readingFormat['text/html'] = htmlUrl;
  }
  return {
    ...readingFormat,
    ...(coverUrl ? { 'image/jpeg': coverUrl } : {}),
  };
}

/**
 * Canonical client/server cover URL resolver eliminating Project Gutenberg hotlinking:
 * rewrites empty values and Gutenberg/mirror hostnames cleanly to same-origin R2
 * `/covers/<bookId>.jpg` while preserving `blob:`, `data:`,
 * custom relative paths, and custom third-party URLs.
 */
export type RasterImageMimeType = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Inspects the leading magic bytes of an image buffer and returns its canonical
 * raster MIME type, or `null` if the payload is not a supported raster image
 * (JPEG, PNG, GIF87a/GIF89a, or WebP).
 */
export function detectRasterImageMimeType(
  bytes: Uint8Array | null | undefined
): RasterImageMimeType | null {
  if (!(bytes instanceof Uint8Array) || bytes.length < 3) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Validates that a cached or fetched `Blob` contains genuine JPEG, PNG, GIF,
 * or WebP raster header bytes (rejecting HTML error pages or SVG payloads even
 * when served with a forged MIME type).
 */
export async function isValidRasterImageBlob(blob: Blob | null | undefined): Promise<boolean> {
  if (!blob || typeof blob.size !== 'number' || blob.size < 3) {
    return false;
  }

  const declaredType = (blob.type || '').trim().toLowerCase();
  if (
    declaredType.startsWith('image/svg') ||
    declaredType.startsWith('text/') ||
    declaredType === 'application/xhtml+xml'
  ) {
    return false;
  }

  try {
    const headerSlice = typeof blob.slice === 'function' ? blob.slice(0, 16) : blob;
    const buffer =
      typeof headerSlice.arrayBuffer === 'function'
        ? await headerSlice.arrayBuffer()
        : await new Response(headerSlice).arrayBuffer();
    return detectRasterImageMimeType(new Uint8Array(buffer)) !== null;
  } catch {
    return false;
  }
}

const SAFE_RELATIVE_COVER_PATH_RE =
  /^\/(?:covers\/\d+\.(?:jpg|jpeg|png|webp|avif)|(?:icons|images)\/[a-zA-Z0-9._/-]+)$/;

export function resolveBookCoverUrl(bookId: number, primaryUrl?: string | null): string | null {
  const trimmed = (primaryUrl || '').trim();
  if (!trimmed) {
    return buildR2CoverUrl(bookId);
  }

  // Reject ASCII control characters before URL parsing
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return buildR2CoverUrl(bookId);
  }

  // Same-origin relative path restricted to explicit cover/asset prefixes without '..' traversal
  if (trimmed.startsWith('/')) {
    if (
      trimmed.startsWith('//') ||
      trimmed.startsWith('/\\') ||
      trimmed.includes('..') ||
      !SAFE_RELATIVE_COVER_PATH_RE.test(trimmed)
    ) {
      return buildR2CoverUrl(bookId);
    }
    return trimmed;
  }

  if (trimmed.toLowerCase().startsWith('blob:')) {
    if (
      typeof window === 'undefined' ||
      !window.location?.origin ||
      window.location.origin === 'null'
    ) {
      return buildR2CoverUrl(bookId);
    }
    const inner = trimmed.slice(5);
    try {
      const innerUrl = new URL(inner);
      if (
        (innerUrl.protocol === 'https:' || innerUrl.protocol === 'http:') &&
        innerUrl.origin === window.location.origin
      ) {
        return trimmed;
      }
    } catch {
      // Malformed blob: URL falls through to R2 default
    }
    return buildR2CoverUrl(bookId);
  }

  if (trimmed.toLowerCase().startsWith('data:')) {
    return SAFE_RASTER_DATA_URI_RE.test(trimmed) ? trimmed : buildR2CoverUrl(bookId);
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:') {
      if (GUTENBERG_COVER_HOSTS.has(parsed.hostname.toLowerCase())) {
        return buildR2CoverUrl(bookId);
      }
      return trimmed;
    }
    // Reject cleartext http:, javascript:, vbscript:, file:, etc.
    return buildR2CoverUrl(bookId);
  } catch {
    return buildR2CoverUrl(bookId);
  }
}

const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [
        {
          shadow: [
            'xs',
            '2xs',
            'book',
            'book-hover',
            'booksaw',
            'booksaw-hover',
            'modern-sm',
            'modern-md',
            'modern-hover',
            'spine',
            'shelf-ledge',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return customTwMerge(clsx(inputs));
}

export interface BookFormatInfo {
  epub?: string;
  html?: string;
  txt?: string;
  mobi?: string;
  coverImage?: string;
  pdf?: string;
}

export interface SanitizeBookFormatUrlOptions {
  allowBlob?: boolean;
  allowInternalContentPath?: boolean;
}

/**
 * Validates external book format URLs against a strict protocol allowlist (`https:`,
 * local `blob:` only when explicitly enabled, and same-origin `/api/books/content` or
 * `/covers/<id>.jpg` routes when `allowInternalContentPath` is enabled), rejecting dangerous
 * pseudo-protocols (`javascript:`, `data:`, `vbscript:`), protocol-relative `//` URLs, and plain `http:`.
 */
export function sanitizeBookFormatUrl(
  rawUrl?: string | null,
  options: SanitizeBookFormatUrlOptions = {}
): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (
    options.allowInternalContentPath &&
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//')
  ) {
    try {
      const parsedInternal = new URL(trimmed, 'https://bookarium.local');
      if (
        parsedInternal.origin === 'https://bookarium.local' &&
        (parsedInternal.pathname === API_ENDPOINTS.INTERNAL_API_CONTENT ||
          /^\/covers\/\d{1,8}\.jpg$/i.test(parsedInternal.pathname))
      ) {
        return trimmed;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return trimmed;
    }
    if (options.allowBlob && parsed.protocol === 'blob:') {
      return trimmed;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Normalizes catalog format dictionaries to canonical R2/HTTPS format URLs.
 */
export function extractBookFormats(
  formats: Record<string, string> = {},
  bookId?: number,
  contentFormat?: BookContentFormat
): BookFormatInfo {
  const result: BookFormatInfo = {};

  for (const [key, rawUrl] of Object.entries(formats || {})) {
    const isCoverKey = key.includes('image/jpeg') || key.includes('image/png');
    const isTextKey = key.includes('text/plain');
    const isEpubKey = key.includes('epub');
    const isHtmlKey = key.includes('text/html');
    const url = sanitizeBookFormatUrl(
      rawUrl,
      isCoverKey
        ? { allowBlob: true, allowInternalContentPath: true }
        : isTextKey || isEpubKey || isHtmlKey
          ? { allowInternalContentPath: true }
          : undefined
    );
    if (!url) continue;

    if (isEpubKey) {
      result.epub = url;
    } else if (isHtmlKey) {
      result.html = url;
    } else if (isTextKey) {
      result.txt = url;
    } else if (key.includes('x-mobipocket-ebook') || key.includes('mobi')) {
      result.mobi = url;
    } else if (isCoverKey) {
      result.coverImage =
        bookId && bookId > 0 ? resolveBookCoverUrl(bookId, url) ?? url : url;
    } else if (key.includes('pdf')) {
      result.pdf = url;
    }
  }

  // Deterministic same-origin R2 defaults for active public domain assets
  if (bookId && bookId > 0) {
    const effectiveFormat: BookContentFormat =
      contentFormat ??
      (result.epub && !result.txt ? 'epub' : result.html && !result.txt ? 'html_zip' : 'txt');

    if (effectiveFormat === 'txt' && !result.txt) {
      result.txt = buildR2TextUrl(bookId) ?? undefined;
    } else if (effectiveFormat === 'epub' && !result.epub) {
      result.epub = buildR2EpubUrl(bookId) ?? undefined;
    } else if (effectiveFormat === 'html_zip' && !result.html) {
      result.html = buildR2HtmlZipUrl(bookId) ?? undefined;
    }
    if (!result.coverImage) {
      result.coverImage = buildR2CoverUrl(bookId) ?? undefined;
    }
  }

  return result;
}

/**
 * Formats a download count into a readable string (e.g. 15.2k).
 */
export function formatDownloadCount(count: number): string {
  if (count == null || isNaN(count)) return '0';
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return count.toString();
}

/**
 * Estimates reading time from character or word counts.
 */
export function calculateReadingTime(wordCount: number): string {
  if (!wordCount || wordCount <= 0) return '~1 hr';
  const wordsPerMinute = 220;
  const minutes = Math.ceil(wordCount / wordsPerMinute);
  if (minutes < 60) {
    return `${minutes} min read`;
  }
  const hours = (minutes / 60).toFixed(1).replace(/\.0$/, '');
  return `${hours} hrs read`;
}

/**
 * Truncates text cleanly on word boundaries with ellipsis.
 */
export function truncate(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text || '';
  const sub = text.slice(0, maxLength);
  const lastSpace = sub.lastIndexOf(' ');
  return (lastSpace > 0 ? sub.slice(0, lastSpace) : sub) + '...';
}

/**
 * Returns unified Tailwind opacity/grayscale utility classes for book cover images
 * across restricted-jurisdiction and offline-unavailable states.
 */
export function getBookCoverStateClasses({
  isRestricted,
  isUnavailableOffline,
}: {
  isRestricted?: boolean;
  isUnavailableOffline?: boolean;
}): string {
  if (isRestricted) return 'grayscale opacity-80 contrast-[1.05]';
  if (isUnavailableOffline) return 'opacity-65 grayscale-[35%]';
  return '';
}

const AUTHOR_LINEAGE_SUFFIX_REGEX = /^(?:jr\.?|sr\.?|père|fils|ii|iii|iv|v|phd|md|esq\.?)$/i;
const AUTHOR_NOBILITY_SUFFIX_REGEX = /^(?:graf|comte|baron|sir|saint|st\.?)$/i;

/**
 * Formats a raw author name (e.g. "Fitzgerald, F. Scott (Francis Scott)", "Austen, Jane, 1775-1817",
 * or "Tolstoy, Leo, graf") into natural reading order (e.g. "F. Scott Fitzgerald", "Jane Austen",
 * "Henry James, Jr.", "Leo Tolstoy"), matching `sync-gutenberg-catalog.js` `formatTaxonomyLabel`.
 */
export function formatAuthorName(rawName?: string | null): string {
  if (!rawName || typeof rawName !== 'string') return '';
  let cleaned = rawName;
  // Strip parenthesized expansions e.g. "(Francis Scott)", "(Samuel Clemens)"
  cleaned = cleaned.replace(/\s*\([^)]*\)/g, '').trim();
  // Strip bracketed expansions e.g. "[1896-1940]"
  cleaned = cleaned.replace(/\s*\[[^\]]*\]/g, '').trim();
  // Strip birth-death dates like ", 1775-1817", ", -428--348", ", 56-120"
  cleaned = cleaned.replace(/[\(\[\,]\s*-?\d{1,4}\s*[-–—]\s*-?\d{1,4}\s*[\)\]]?/g, '').trim();
  // Strip single-bound death/birth suffixes like ", d. 1817" or ", b. 1775"
  cleaned = cleaned.replace(/[\(\[\,]\s*(?:d\.|died|death|b\.|born|birth)\s*-?\d{1,4}\s*[\)\]]?/gi, '').trim();
  // Collapse whitespace and strip trailing punctuation
  cleaned = cleaned.replace(/\s+/g, ' ').replace(/[,;]+$/, '').trim();

  if (!cleaned) return '';

  if (cleaned.includes(',')) {
    const parts = cleaned
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    if (parts.length >= 3) {
      const last = parts[parts.length - 1];
      if (AUTHOR_LINEAGE_SUFFIX_REGEX.test(last)) {
        const suffix = parts.pop()!;
        const surname = parts[0];
        const givenNames = parts.slice(1).join(' ');
        return `${givenNames} ${surname}, ${suffix}`.replace(/\s+/g, ' ').trim();
      }
      if (AUTHOR_NOBILITY_SUFFIX_REGEX.test(last)) {
        parts.pop();
      }
    } else if (parts.length === 2 && AUTHOR_LINEAGE_SUFFIX_REGEX.test(parts[1])) {
      return `${parts[0]}, ${parts[1]}`.replace(/\s+/g, ' ').trim();
    }

    return parts.reverse().join(' ').replace(/\s+/g, ' ').trim();
  }
  return cleaned;
}

/**
 * Formats an array of authors (strings or author metadata objects) or raw author string
 * into a natural comma-separated string.
 */
export function formatAuthorNames(
  authors?: (string | { name: string } | { name?: string })[] | string
): string {
  if (!authors) return '';
  if (typeof authors === 'string') {
    return formatAuthorName(authors);
  }
  if (Array.isArray(authors) && authors.length > 0) {
    return authors
      .map((a) => {
        if (!a) return '';
        if (typeof a === 'string') return formatAuthorName(a);
        return formatAuthorName(a.name);
      })
      .filter(Boolean)
      .join(', ');
  }
  return '';
}

/**
 * Normalizes Library of Congress Subject Headings (LCSH) by stripping sub-divisions
 * (e.g. "Fiction -- Psychological aspects" -> "Fiction") and applying optional length truncation.
 */
export function formatPrimarySubject(
  subjects?: string[] | string | null,
  maxLength?: number
): string {
  if (!subjects) return 'Classic Literature';
  const first = Array.isArray(subjects) ? subjects[0] : subjects;
  if (!first || typeof first !== 'string') return 'Classic Literature';
  const cleaned = first.split('--')[0].trim();
  if (!cleaned) return 'Classic Literature';
  return maxLength ? truncate(cleaned, maxLength) : cleaned;
}

/**
 * Extracts a list of clean, unique subject tags from Library of Congress Subject Headings (LCSH),
 * stripping sub-divisions (e.g. "Fiction -- Psychological aspects" -> "Fiction") and deduplicating.
 */
export function extractBookTags(
  subjects?: string[] | string | null,
  maxTags = 2,
  maxTagLength = 18
): string[] {
  if (!subjects) return ['Classic Literature'];
  const rawList = Array.isArray(subjects) ? subjects : [subjects];
  const tags: string[] = [];
  const seen = new Set<string>();

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'string') continue;
    const cleaned = raw.split('--')[0].trim();
    if (!cleaned) continue;
    const normalized = cleaned.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    tags.push(maxTagLength ? truncate(cleaned, maxTagLength) : cleaned);
    if (tags.length >= maxTags) break;
  }

  return tags.length > 0 ? tags : ['Classic Literature'];
}

/**
 * Formats an ISO date timestamp into a human-readable relative interval
 * (e.g. "Just now", "5m ago", "2h ago", "3d ago", or "Oct 12").
 * Safely falls back to "Recently" for invalid dates or epoch zero.
 */
export function formatRelativeTime(dateIso?: string | null): string {
  if (!dateIso || typeof dateIso !== 'string') return 'Recently';
  try {
    const timestamp = new Date(dateIso).getTime();
    if (!timestamp || Number.isNaN(timestamp) || timestamp <= 0) {
      return 'Recently';
    }
    const diffMs = Date.now() - timestamp;
    if (diffMs < 0) return 'Just now';
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMinutes < 1) return 'Just now';
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(dateIso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return 'Recently';
  }
}

