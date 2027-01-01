import { describe, it, expect } from 'vitest';
import {
  cn,
  buildR2BookFormats,
  extractBookFormats,
  resolveBookCoverUrl,
  detectRasterImageMimeType,
  isValidRasterImageBlob,
  sanitizeBookFormatUrl,
  formatDownloadCount,
  calculateReadingTime,
  truncate,
  formatAuthorName,
  formatAuthorNames,
  getBookCoverStateClasses,
  formatPrimarySubject,
  extractBookTags,
  formatRelativeTime,
} from './utils';

describe('lib/utils', () => {
  describe('cn', () => {
    it('should merge class names correctly', () => {
      expect(cn('px-2 py-1', 'bg-blue-500')).toBe('px-2 py-1 bg-blue-500');
      expect(cn('px-2', false && 'hidden', 'px-4')).toBe('px-4');
    });

    it('resolves Tailwind v4 shadow-xs/2xs and custom design-token shadows without duplicate shadow classes', () => {
      expect(cn('shadow-xs', 'shadow-booksaw')).toBe('shadow-booksaw');
      expect(cn('shadow-2xs', 'shadow-modern-sm')).toBe('shadow-modern-sm');
      expect(cn('shadow-booksaw', 'shadow-none')).toBe('shadow-none');
    });
  });

  describe('extractBookFormats', () => {
    it('should extract standard Gutenberg format keys', () => {
      const formats = {
        'application/epub+zip': 'https://gutenberg.org/ebooks/1342.epub3.images',
        'text/html; charset=utf-8': 'https://gutenberg.org/files/1342/1342-h/1342-h.htm',
        'text/plain; charset=utf-8': 'https://gutenberg.org/ebooks/1342.txt.utf-8',
        'application/x-mobipocket-ebook': 'https://gutenberg.org/ebooks/1342.kindle.images',
        'image/jpeg': 'https://gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
        'application/pdf': 'https://gutenberg.org/ebooks/1342.pdf',
      };

      const extracted = extractBookFormats(formats);
      expect(extracted.epub).toBe('https://gutenberg.org/ebooks/1342.epub3.images');
      expect(extracted.html).toBe('https://gutenberg.org/files/1342/1342-h/1342-h.htm');
      expect(extracted.txt).toBe('https://gutenberg.org/ebooks/1342.txt.utf-8');
      expect(extracted.mobi).toBe('https://gutenberg.org/ebooks/1342.kindle.images');
      expect(extracted.coverImage).toBe('https://gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg');
      expect(extracted.pdf).toBe('https://gutenberg.org/ebooks/1342.pdf');
    });

    it('should handle empty or undefined formats gracefully', () => {
      expect(extractBookFormats(undefined)).toEqual({});
      expect(extractBookFormats({})).toEqual({});
    });

    it('should generate canonical R2 fallback URLs when bookId is provided', () => {
      const extracted = extractBookFormats({}, 1342);
      expect(extracted.epub).toBeUndefined();
      expect(extracted.html).toBeUndefined();
      expect(extracted.txt).toBe('/api/books/content?id=1342');
      expect(extracted.mobi).toBeUndefined();
      expect(extracted.coverImage).toBe('/covers/1342.jpg');
    });

    it('should reject unsafe or non-HTTPS format URLs and fall back cleanly when bookId is provided', () => {
      const sanitizedOnly = extractBookFormats({
        'application/epub+zip': 'javascript:alert(1)',
        'text/html': 'data:text/html,<script>',
        'text/plain': 'vbscript:msgbox',
        'application/x-mobipocket-ebook': 'http://www.gutenberg.org/ebooks/1342.kindle.images',
        'image/jpeg': 'http://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
      });
      expect(sanitizedOnly.epub).toBeUndefined();
      expect(sanitizedOnly.html).toBeUndefined();
      expect(sanitizedOnly.txt).toBeUndefined();
      expect(sanitizedOnly.mobi).toBeUndefined();
      expect(sanitizedOnly.coverImage).toBeUndefined();

      const origWindow = (globalThis as { window?: unknown }).window;
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { location: { origin: 'https://bookarium.app' } },
      });
      try {
        const withFallback = extractBookFormats(
          {
            'application/epub+zip': 'blob:https://bookarium.app/not-allowed-for-epub',
            'text/html': 'javascript:alert(1)',
            'text/plain': 'data:text/html,<script>',
            'application/x-mobipocket-ebook': 'vbscript:msgbox',
            'image/jpeg': 'blob:https://bookarium.app/offline-cover-1342',
          },
          1342
        );
        expect(withFallback.epub).toBeUndefined();
        expect(withFallback.html).toBeUndefined();
        expect(withFallback.txt).toBe('/api/books/content?id=1342');
        expect(withFallback.mobi).toBeUndefined();
        expect(withFallback.coverImage).toBe('blob:https://bookarium.app/offline-cover-1342');
      } finally {
        if (origWindow === undefined) {
          delete (globalThis as { window?: unknown }).window;
        } else {
          Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
        }
      }
    });
  });

  describe('sanitizeBookFormatUrl', () => {
    it('should allow valid https URLs and reject dangerous or plain http schemes', () => {
      expect(sanitizeBookFormatUrl('  https://www.gutenberg.org/ebooks/1342.epub3.images  ')).toBe(
        'https://www.gutenberg.org/ebooks/1342.epub3.images'
      );
      expect(sanitizeBookFormatUrl('javascript:alert(1)')).toBeUndefined();
      expect(sanitizeBookFormatUrl('data:text/html,<script>')).toBeUndefined();
      expect(sanitizeBookFormatUrl('vbscript:msgbox')).toBeUndefined();
      expect(sanitizeBookFormatUrl('http://www.gutenberg.org/ebooks/1342.epub3.images')).toBeUndefined();
      expect(sanitizeBookFormatUrl('not a url')).toBeUndefined();
      expect(sanitizeBookFormatUrl(null)).toBeUndefined();
      expect(sanitizeBookFormatUrl(undefined)).toBeUndefined();
      expect(sanitizeBookFormatUrl('   ')).toBeUndefined();
    });

    it('should permit blob URLs only when allowBlob is explicitly enabled', () => {
      const offlineBlob = 'blob:https://bookarium.app/offline-cover-1342';
      expect(sanitizeBookFormatUrl(offlineBlob)).toBeUndefined();
      expect(sanitizeBookFormatUrl(offlineBlob, { allowBlob: false })).toBeUndefined();
      expect(sanitizeBookFormatUrl(offlineBlob, { allowBlob: true })).toBe(offlineBlob);
    });

    it('should permit same-origin /api/books/content paths only when allowInternalContentPath is explicitly enabled', () => {
      expect(sanitizeBookFormatUrl('/api/books/content?id=1342')).toBeUndefined();
      expect(sanitizeBookFormatUrl('/api/books/content?id=1342', { allowInternalContentPath: true })).toBe(
        '/api/books/content?id=1342'
      );
      expect(
        sanitizeBookFormatUrl('/api/books/content?id=1342&type=cover', { allowInternalContentPath: true })
      ).toBe('/api/books/content?id=1342&type=cover');
      expect(sanitizeBookFormatUrl('/covers/1342.jpg')).toBeUndefined();
      expect(
        sanitizeBookFormatUrl('/covers/1342.jpg', { allowInternalContentPath: true })
      ).toBe('/covers/1342.jpg');
      expect(sanitizeBookFormatUrl('//evil.example/api/books/content?id=1342', { allowInternalContentPath: true })).toBeUndefined();
      expect(sanitizeBookFormatUrl('/api/other?id=1342', { allowInternalContentPath: true })).toBeUndefined();
    });
  });

  describe('formatDownloadCount', () => {
    it('should format numbers with k and M suffix', () => {
      expect(formatDownloadCount(0)).toBe('0');
      expect(formatDownloadCount(500)).toBe('500');
      expect(formatDownloadCount(1500)).toBe('1.5k');
      expect(formatDownloadCount(25000)).toBe('25k');
      expect(formatDownloadCount(1200000)).toBe('1.2M');
      expect(formatDownloadCount(NaN)).toBe('0');
    });
  });

  describe('calculateReadingTime', () => {
    it('should estimate reading time based on word counts', () => {
      expect(calculateReadingTime(0)).toBe('~1 hr');
      expect(calculateReadingTime(2200)).toBe('10 min read');
      expect(calculateReadingTime(50000)).toBe('3.8 hrs read');
    });
  });

  describe('truncate', () => {
    it('should truncate strings with ellipsis', () => {
      expect(truncate('Short text', 20)).toBe('Short text');
      expect(truncate('The quick brown fox jumps over the lazy dog', 15)).toBe('The quick...');
      expect(truncate('', 10)).toBe('');
    });
  });

  describe('formatAuthorName & formatAuthorNames', () => {
    it('should convert last, first author strings to natural first last', () => {
      expect(formatAuthorName('Austen, Jane')).toBe('Jane Austen');
      expect(formatAuthorName('Doyle, Arthur Conan')).toBe('Arthur Conan Doyle');
      expect(formatAuthorName('Shelley, Mary Wollstonecraft')).toBe('Mary Wollstonecraft Shelley');
    });

    it('should strip birth and death years and parenthesized expansions from author strings', () => {
      expect(formatAuthorName('Fitzgerald, F. Scott (Francis Scott)')).toBe('F. Scott Fitzgerald');
      expect(formatAuthorName('Austen, Jane, 1775-1817')).toBe('Jane Austen');
      expect(formatAuthorName('Austen, Jane (1775-1817)')).toBe('Jane Austen');
      expect(formatAuthorName('Shakespeare, William [1564-1616]')).toBe('William Shakespeare');
    });

    it('should preserve generational and lineage suffixes at the end of author names', () => {
      expect(formatAuthorName('James, Henry, Jr.')).toBe('Henry James, Jr.');
      expect(formatAuthorName('James, Henry, Jr., 1843-1916')).toBe('Henry James, Jr.');
      expect(formatAuthorName('Dumas, Alexandre, père')).toBe('Alexandre Dumas, père');
      expect(formatAuthorName('Dumas, Alexandre, fils')).toBe('Alexandre Dumas, fils');
      expect(formatAuthorName('Morgan, J. Pierpont, III')).toBe('J. Pierpont Morgan, III');
      expect(formatAuthorName('Tolstoy, Leo, graf')).toBe('Leo Tolstoy');
      expect(formatAuthorName('Smith, John, PhD')).toBe('John Smith, PhD');
      expect(formatAuthorName('John Doe, Jr.')).toBe('John Doe, Jr.');
    });

    it('should preserve single or clean names without commas', () => {
      expect(formatAuthorName('Homer')).toBe('Homer');
      expect(formatAuthorName('Jane Austen')).toBe('Jane Austen');
      expect(formatAuthorName('')).toBe('');
      expect(formatAuthorName(undefined)).toBe('');
    });

    it('returns unified cover state classes with restricted precedence', () => {
      expect(getBookCoverStateClasses({ isRestricted: true, isUnavailableOffline: true })).toBe(
        'grayscale opacity-80 contrast-[1.05]'
      );
      expect(getBookCoverStateClasses({ isUnavailableOffline: true })).toBe(
        'opacity-65 grayscale-[35%]'
      );
      expect(getBookCoverStateClasses({})).toBe('');
    });

    it('should format array of author objects or strings into comma separated string', () => {
      expect(formatAuthorNames([{ name: 'Marx, Karl' }, { name: 'Engels, Friedrich' }])).toBe(
        'Karl Marx, Friedrich Engels'
      );
      expect(formatAuthorNames(['Marx, Karl', 'Engels, Friedrich'])).toBe(
        'Karl Marx, Friedrich Engels'
      );
      expect(formatAuthorNames([{ name: 'Austen, Jane' }])).toBe('Jane Austen');
      expect(formatAuthorNames(['Austen, Jane'])).toBe('Jane Austen');
      expect(formatAuthorNames('Austen, Jane')).toBe('Jane Austen');
      expect(formatAuthorNames([])).toBe('');
      expect(formatAuthorNames(undefined)).toBe('');
    });
  });

  describe('formatPrimarySubject', () => {
    it('strips LCSH subdivisions separated by double dashes', () => {
      expect(formatPrimarySubject('Fiction -- Psychological aspects')).toBe('Fiction');
      expect(formatPrimarySubject(['England -- Social life and customs -- 19th century -- Fiction'])).toBe('England');
      expect(formatPrimarySubject('Gothic fiction -- History and criticism')).toBe('Gothic fiction');
    });

    it('handles truncation when maxLength is specified', () => {
      expect(formatPrimarySubject('Classical Philosophy and Ancient Greek Ethics', 20)).toBe('Classical...');
      expect(formatPrimarySubject('Classical Philosophy and Ancient Greek Ethics', 21)).toBe('Classical Philosophy...');
      expect(formatPrimarySubject(['Adventure and Sea Stories'], 30)).toBe('Adventure and Sea Stories');
    });

    it('falls back to Classic Literature for empty or missing inputs', () => {
      expect(formatPrimarySubject(undefined)).toBe('Classic Literature');
      expect(formatPrimarySubject(null)).toBe('Classic Literature');
      expect(formatPrimarySubject([])).toBe('Classic Literature');
      expect(formatPrimarySubject('')).toBe('Classic Literature');
      expect(formatPrimarySubject([''])).toBe('Classic Literature');
    });
  });

  describe('extractBookTags', () => {
    it('extracts and deduplicates clean subject tags up to maxTags', () => {
      const subjects = [
        'Courtship -- Fiction',
        'Sisters -- Fiction',
        'Domestic fiction',
        'Young women -- Fiction',
      ];
      const tags = extractBookTags(subjects, 2);
      expect(tags).toEqual(['Courtship', 'Sisters']);
    });

    it('deduplicates identical base subjects', () => {
      const subjects = [
        'Fiction -- Psychological aspects',
        'Fiction -- History and criticism',
        'Romance -- Fiction',
      ];
      const tags = extractBookTags(subjects, 2);
      expect(tags).toEqual(['Fiction', 'Romance']);
    });

    it('falls back to Classic Literature when empty or missing', () => {
      expect(extractBookTags(undefined)).toEqual(['Classic Literature']);
      expect(extractBookTags([])).toEqual(['Classic Literature']);
      expect(extractBookTags([''])).toEqual(['Classic Literature']);
    });
  });

  describe('formatRelativeTime', () => {
    it('returns "Just now" for timestamps less than 1 minute ago', () => {
      const now = new Date(Date.now() - 30 * 1000).toISOString();
      expect(formatRelativeTime(now)).toBe('Just now');
    });

    it('returns minutes ago for timestamps under 1 hour', () => {
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      expect(formatRelativeTime(tenMinutesAgo)).toBe('10m ago');
    });

    it('returns hours ago for timestamps under 24 hours', () => {
      const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
      expect(formatRelativeTime(threeHoursAgo)).toBe('3h ago');
    });

    it('returns days ago for timestamps under 7 days', () => {
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      expect(formatRelativeTime(twoDaysAgo)).toBe('2d ago');
    });

    it('formats date string for timestamps older than 7 days', () => {
      const oldDate = new Date('2025-01-15T12:00:00Z').toISOString();
      const expected = new Date(oldDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      expect(formatRelativeTime(oldDate)).toBe(expected);
    });

    it('falls back gracefully to "Recently" for invalid dates or epoch zero', () => {
      expect(formatRelativeTime(undefined)).toBe('Recently');
      expect(formatRelativeTime(null)).toBe('Recently');
      expect(formatRelativeTime('')).toBe('Recently');
      expect(formatRelativeTime('invalid-date')).toBe('Recently');
      expect(formatRelativeTime(new Date(0).toISOString())).toBe('Recently');
    });
  });

  describe('buildR2BookFormats & extractBookFormats multi-format parity', () => {
    it('synthesizes native EPUB, HTML archive, and cover-only (none) R2 format maps', () => {
      expect(buildR2BookFormats(1342, 'epub')).toEqual({
        'application/epub+zip': '/api/books/content?id=1342&type=epub',
        'image/jpeg': '/covers/1342.jpg',
      });
      expect(buildR2BookFormats(1342, 'html_zip')).toEqual({
        'text/html': '/api/books/content?id=1342&type=html_zip',
        'image/jpeg': '/covers/1342.jpg',
      });
      expect(buildR2BookFormats(1342, 'none')).toEqual({
        'image/jpeg': '/covers/1342.jpg',
      });
    });

    it('preserves internal epub/html paths without fabricating txt when contentFormat is non-txt', () => {
      const epubExtracted = extractBookFormats(
        { 'application/epub+zip': '/api/books/content?id=1342&type=epub' },
        1342,
        'epub'
      );
      expect(epubExtracted.epub).toBe('/api/books/content?id=1342&type=epub');
      expect(epubExtracted.txt).toBeUndefined();
      expect(epubExtracted.coverImage).toBe('/covers/1342.jpg');

      const noneExtracted = extractBookFormats({}, 1342, 'none');
      expect(noneExtracted.txt).toBeUndefined();
      expect(noneExtracted.epub).toBeUndefined();
      expect(noneExtracted.html).toBeUndefined();
      expect(noneExtracted.coverImage).toBe('/covers/1342.jpg');
    });

    it('detects authentic raster magic bytes, rejects spoofed blobs, and hardens resolveBookCoverUrl', async () => {
      expect(detectRasterImageMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
      expect(
        detectRasterImageMimeType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      ).toBe('image/png');
      expect(
        detectRasterImageMimeType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))
      ).toBe('image/gif');
      expect(
        detectRasterImageMimeType(
          new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
        )
      ).toBe('image/webp');
      expect(detectRasterImageMimeType(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBeNull();

      expect(
        await isValidRasterImageBlob(
          new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' })
        )
      ).toBe(true);
      expect(
        await isValidRasterImageBlob(
          new Blob(['<svg><script>alert(1)</script></svg>'], { type: 'image/jpeg' })
        )
      ).toBe(false);
      expect(
        await isValidRasterImageBlob(
          new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/svg+xml' })
        )
      ).toBe(false);

      expect(resolveBookCoverUrl(1342, 'data:image/svg+xml,<svg/>')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, 'javascript:alert(1)')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, 'http://cdn.example.com/c.jpg')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, '//evil.example/c.jpg')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, '/\\evil.example/c.jpg')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, 'data:image/png;base64,iVBORw0KGgo=')).toBe(
        'data:image/png;base64,iVBORw0KGgo='
      );
      // SSR (window undefined) rejects blob: URLs; browser permits only same-origin blob: URLs
      expect(resolveBookCoverUrl(1342, 'blob:https://bookarium.app/abc')).toBe('/covers/1342.jpg');
      const origWindow = (globalThis as { window?: unknown }).window;
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { location: { origin: 'https://bookarium.app' } },
      });
      try {
        const sameOriginBlob = 'blob:https://bookarium.app/abc-123';
        expect(resolveBookCoverUrl(1342, sameOriginBlob)).toBe(sameOriginBlob);
        expect(resolveBookCoverUrl(1342, 'blob:https://evil.example/abc')).toBe('/covers/1342.jpg');
        expect(resolveBookCoverUrl(1342, 'blob:null/abc')).toBe('/covers/1342.jpg');
        expect(resolveBookCoverUrl(1342, 'blob:local-cover')).toBe('/covers/1342.jpg');
      } finally {
        if (origWindow === undefined) {
          delete (globalThis as { window?: unknown }).window;
        } else {
          Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
        }
      }
      expect(resolveBookCoverUrl(1342, '/api/books')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, '/auth/callback')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, '/icons/../secret.jpg')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, '/icons/icon-192.png')).toBe('/icons/icon-192.png');
      expect(resolveBookCoverUrl(1342, 'https://cdn.example.com/cover.jpg')).toBe(
        'https://cdn.example.com/cover.jpg'
      );
    });

    it('covers invalid bookId URL builders, control-char/malformed cover URLs, sanitizeBookFormatUrl guards, and author suffix/time edge cases', async () => {
      const { buildR2CoverUrl, buildR2TextUrl, buildR2EpubUrl, buildR2HtmlZipUrl, sanitizeBookFormatUrl, formatDownloadCount, calculateReadingTime, formatAuthorName, formatAuthorNames, getBookCoverStateClasses } = await import('./utils');

      expect(buildR2CoverUrl(0)).toBeNull();
      expect(buildR2TextUrl(-1)).toBeNull();
      expect(buildR2EpubUrl(0)).toBeNull();
      expect(buildR2HtmlZipUrl(NaN)).toBeNull();

      // Control char and malformed URL fall back to R2 cover URL
      expect(resolveBookCoverUrl(1342, 'https://cdn.example.com/a\x00b.jpg')).toBe('/covers/1342.jpg');
      expect(resolveBookCoverUrl(1342, 'not a valid url')).toBe('/covers/1342.jpg');

      // Blob rejecting/empty slice returns false
      expect(await isValidRasterImageBlob(new Blob(['ab']))).toBe(false);
      expect(
        await isValidRasterImageBlob({
          size: 10,
          type: 'image/jpeg',
          slice: () => ({ arrayBuffer: async () => { throw new Error('Read error'); } }),
        } as unknown as Blob)
      ).toBe(false);

      // sanitizeBookFormatUrl guards
      expect(sanitizeBookFormatUrl(null)).toBeUndefined();
      expect(sanitizeBookFormatUrl('   ')).toBeUndefined();
      expect(sanitizeBookFormatUrl('/api/evil', { allowInternalContentPath: true })).toBeUndefined();
      expect(sanitizeBookFormatUrl('blob:https://bookarium.app/xyz', { allowBlob: true })).toBe('blob:https://bookarium.app/xyz');
      expect(sanitizeBookFormatUrl('ftp://example.com/book.txt')).toBeUndefined();

      // extractBookFormats handles pdf and mobi formats
      const multi = extractBookFormats({
        'application/x-mobipocket-ebook': 'https://cdn.example.com/book.mobi',
        'application/pdf': 'https://cdn.example.com/book.pdf',
      }, 42);
      expect(multi.mobi).toBe('https://cdn.example.com/book.mobi');
      expect(multi.pdf).toBe('https://cdn.example.com/book.pdf');

      // Number, reading time, cover state, and author lineage helpers
      expect(formatDownloadCount(NaN)).toBe('0');
      expect(formatDownloadCount(2_500_000)).toBe('2.5M');
      expect(calculateReadingTime(0)).toBe('~1 hr');
      expect(calculateReadingTime(30000)).toMatch(/hrs read$/);
      expect(getBookCoverStateClasses({ isUnavailableOffline: true })).toContain('opacity-65');
      expect(getBookCoverStateClasses({})).toBe('');
      expect(formatAuthorName('Smith, Jr.')).toBe('Smith, Jr.');
      expect(formatAuthorName('Tolstoy, Leo, graf')).toBe('Leo Tolstoy');
      expect(formatAuthorName('James, Henry, Jr.')).toBe('Henry James, Jr.');
      expect(formatAuthorNames([{ name: '' }, null as unknown as string, 'Austen, Jane'])).toBe('Jane Austen');
      expect(formatRelativeTime(new Date(Date.now() + 60_000).toISOString())).toBe('Just now');
    });
  });
});

