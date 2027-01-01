import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import sitemap, {
  FEATURED_CLASSIC_BOOK_IDS,
  SITEMAP_MAX_AUTHORS,
  SITEMAP_MIN_COLLECTION_BOOKS,
  SITEMAP_TOP_BOOKS_LIMIT,
  revalidate,
} from './sitemap';
import { SITE_CONFIG } from '@/config/site-config';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { GENRE_HUBS, LANGUAGE_HUBS } from '@/lib/seo-hubs';

describe('sitemap() route handler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('configures 24h ISR revalidation and exposes synchronous curated classics when Supabase is unconfigured', async () => {
    expect(revalidate).toBe(604800);
    expect(SITEMAP_TOP_BOOKS_LIMIT).toBe(1000);
    expect(SITEMAP_MAX_AUTHORS).toBe(150);
    expect(SITEMAP_MIN_COLLECTION_BOOKS).toBe(15);

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const entries = await sitemap();

    const rootEntry = entries.find((e) => e.url === SITE_CONFIG.SITE_URL);
    expect(rootEntry).toBeDefined();
    expect(rootEntry?.priority).toBe(1.0);
    expect(rootEntry?.changeFrequency).toBe('daily');
    expect(rootEntry?.lastModified).toBeUndefined();

    const genresDirEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/genres`);
    expect(genresDirEntry).toBeDefined();
    expect(genresDirEntry?.priority).toBe(0.9);

    for (const dirPath of ['/collections', '/authors', '/eras', '/popular', '/compendium']) {
      expect(entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}${dirPath}`)).toBeDefined();
    }

    for (const hub of GENRE_HUBS.slice(0, 3)) {
      const genreEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/genres/${hub.slug}`);
      expect(genreEntry).toBeDefined();
      expect(genreEntry?.priority).toBe(0.85);
    }

    for (const lang of LANGUAGE_HUBS.slice(0, 3)) {
      const langEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/languages/${lang.code}`);
      expect(langEntry).toBeDefined();
      expect(langEntry?.priority).toBe(0.75);
    }

    const aboutEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/about`);
    expect(aboutEntry).toBeDefined();
    expect(aboutEntry?.priority).toBe(0.6);

    const contactEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/contact`);
    expect(contactEntry).toBeDefined();
    expect(contactEntry?.priority).toBe(0.5);

    const privacyEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/privacy`);
    expect(privacyEntry).toBeDefined();
    expect(privacyEntry?.priority).toBe(0.5);

    const termsEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/terms`);
    expect(termsEntry).toBeDefined();
    expect(termsEntry?.priority).toBe(0.5);

    const copyrightEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/copyright`);
    expect(copyrightEntry).toBeDefined();
    expect(copyrightEntry?.priority).toBe(0.5);

    for (const id of FEATURED_CLASSIC_BOOK_IDS) {
      const bookEntry = entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/${id}`);
      expect(bookEntry).toBeDefined();
      expect(bookEntry?.priority).toBe(0.9);
      expect(bookEntry?.changeFrequency).toBe('weekly');
    }

    for (const heroBook of FEATURED_HERO_BOOKS) {
      const matches = entries.filter((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/${heroBook.id}`);
      expect(matches).toHaveLength(1);
    }
  });

  it('queries up to Top 1,000 public-domain Supabase books without duplicates and falls back safely on errors', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const singleBatch = [
      { id: 200000, updated_at: '2026-11-20T00:00:00.000Z', copyright: false },
      { id: 1342, updated_at: '2026-11-20T00:00:00.000Z', copyright: false }, // Curated duplicate -> deduplicated
      { id: 300001, updated_at: 'invalid-date', copyright: false },
      { id: 300002, updated_at: null, copyright: false },
      { id: 300003, updated_at: '2026-11-20T00:00:00.000Z', copyright: true },
    ];

    const mockAbortSignal = vi.fn().mockResolvedValueOnce({ data: singleBatch, error: null });
    const mockRange = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockOrder = vi.fn().mockReturnValue({ range: mockRange });
    const mockNeq = vi.fn().mockReturnValue({ order: mockOrder });
    const mockEq = vi.fn().mockReturnValue({ neq: mockNeq });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });

    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const entries = await sitemap();

    expect(mockFrom).toHaveBeenCalledWith('books');
    expect(mockEq).toHaveBeenCalledWith('copyright', false);
    expect(mockNeq).toHaveBeenCalledWith('content_format', 'none');
    expect(mockOrder).toHaveBeenCalledWith('download_count', { ascending: false });
    expect(mockRange).toHaveBeenCalledTimes(1);
    expect(mockRange).toHaveBeenCalledWith(0, 999);
    expect(entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/200000`)?.priority).toBe(0.8);
    expect(entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/200000`)?.lastModified).toBeInstanceOf(Date);
    expect(entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/300001`)?.lastModified).toBeUndefined();
    expect(entries.find((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/300003`)).toBeUndefined();
    expect(entries.filter((e) => e.url === `${SITE_CONFIG.SITE_URL}/read/1342`)).toHaveLength(1);

    // DB error fallback returns curated entries cleanly
    const mockFailAbort = vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } });
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                range: vi.fn().mockReturnValue({ abortSignal: mockFailAbort }),
              }),
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const fallbackEntries = await sitemap();
    expect(fallbackEntries.length).toBeGreaterThan(FEATURED_CLASSIC_BOOK_IDS.length);
    for (const entry of fallbackEntries) {
      expect(entry.url).toMatch(/^https?:\/\//);
      expect(entry.lastModified).toBeUndefined();
    }
  });
});
