import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { headers } from 'next/headers';
import BookReaderLayout, { generateMetadata } from './layout';
import {
  clearServerMetadataCache,
  isClientSideNavigation,
} from './reader-layout-utils';
import { encodeReadingCardShareToken } from '@/lib/reading-card-export';

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

describe('BookReaderLayout and generateMetadata', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    clearServerMetadataCache();
    vi.mocked(headers).mockResolvedValue(new Headers());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('generates rich metadata for a curated hero classic (Frankenstein #84)', async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ id: '84' }),
    });

    const titleObj = meta.title as { absolute: string };
    expect(titleObj.absolute).toBe(
      'Frankenstein by Mary Wollstonecraft Shelley — Read Free Online | Bookarium'
    );
    expect(meta.description).toContain('Frankenstein');
    const og = meta.openGraph as Record<string, unknown> | undefined;
    const tw = meta.twitter as Record<string, unknown> | undefined;
    expect(og?.type).toBe('book');
    expect(og?.title).toBe(titleObj.absolute);
    expect(tw?.card).toBe('summary_large_image');
    expect(tw?.title).toBe(titleObj.absolute);
    expect(meta.alternates?.canonical).toBe('/read/84');
    const ogImages = og?.images as Array<{ url: string }> | undefined;
    expect(ogImages?.[0]?.url).toContain('/og/site.png');
  });

  it('attaches verified ?s= share token to OpenGraph and Twitter card image URLs when x-bookarium-share-token is valid', async () => {
    const signedToken = encodeReadingCardShareToken({
      bookId: 84,
      title: 'Frankenstein',
      author: 'Mary Wollstonecraft Shelley',
      theme: 'sepia',
      includeProgress: true,
      progress: 52,
      currentSection: 8,
      totalSections: 24,
    });

    vi.mocked(headers).mockResolvedValue(
      new Headers({ 'x-bookarium-share-token': signedToken })
    );

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '84' }),
    });

    const og = meta.openGraph as Record<string, unknown> | undefined;
    const tw = meta.twitter as Record<string, unknown> | undefined;
    const ogImages = og?.images as Array<{ url: string }> | undefined;
    const twImages = tw?.images as string[] | undefined;

    expect(ogImages?.[0]?.url).toContain(`/og/books/84.png?s=${signedToken}`);
    expect(twImages?.[0]).toContain(`/og/books/84.png?s=${signedToken}`);
  });

  it('provides safe noindex fallback metadata for invalid book ID', async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ id: 'invalid-id' }),
    });

    expect(meta.title).toEqual({ absolute: 'Bookarium | Reader' });
    expect(meta.description).toBeDefined();
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it('bypasses outbound network calls on client-side router navigation (rsc: 1 fast-path)', async () => {
    vi.mocked(headers).mockResolvedValue(new Headers({ rsc: '1' }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '77777' }),
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect((meta.title as { absolute: string }).absolute).toContain(
      'Gutenberg Volume #77777 — Read Free Online | Bookarium'
    );
    expect(meta.alternates?.canonical).toBe('/read/77777');

    const layoutJsx = await BookReaderLayout({
      params: Promise.resolve({ id: '77777' }),
      children: <div data-testid="client-nav-child">Instant Reader Content</div>,
    });

    render(layoutJsx);
    expect(screen.getByTestId('client-nav-child')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('detects client-side navigation correctly from various Next.js headers', async () => {
    vi.mocked(headers).mockResolvedValueOnce(new Headers({ 'next-router-state-tree': 'true' }));
    expect(await isClientSideNavigation()).toBe(true);

    vi.mocked(headers).mockResolvedValueOnce(new Headers({ 'next-router-prefetch': '1' }));
    expect(await isClientSideNavigation()).toBe(true);

    vi.mocked(headers).mockResolvedValueOnce(new Headers({ accept: 'text/x-component' }));
    expect(await isClientSideNavigation()).toBe(true);

    vi.mocked(headers).mockResolvedValueOnce(new Headers({ accept: 'text/html' }));
    expect(await isClientSideNavigation()).toBe(false);
  });

  it('serves repeated requests from in-memory server cache without repeated database queries', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const mockDbRow = {
      id: 55555,
      title: 'Cached Wonder',
      authors: [{ name: 'Cache Master', birth_year: null, death_year: null }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: { 'image/jpeg': 'https://example.com/cached.jpg' },
      download_count: 100,
    };

    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: mockDbRow, error: null });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    // Initial direct navigation (e.g. crawler) queries Supabase catalog once
    const meta1 = await generateMetadata({
      params: Promise.resolve({ id: '55555' }),
    });
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    expect((meta1.title as { absolute: string }).absolute).toBe(
      'Cached Wonder by Cache Master — Read Free Online | Bookarium'
    );

    // Subsequent navigation uses server memory cache even if client navigation flag is absent
    const meta2 = await generateMetadata({
      params: Promise.resolve({ id: '55555' }),
    });
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    expect((meta2.title as { absolute: string }).absolute).toBe(
      'Cached Wonder by Cache Master — Read Free Online | Bookarium'
    );
  });

  it('renders children, upgraded Schema.org Book JSON-LD (ReadAction & fallback image), and BreadcrumbList script', async () => {
    const layoutJsx = await BookReaderLayout({
      params: Promise.resolve({ id: '84' }),
      children: <div data-testid="reader-child">Reader Content</div>,
    });

    render(layoutJsx);

    expect(screen.getByTestId('reader-child')).toBeInTheDocument();

    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script).toBeInTheDocument();
    const parsed = JSON.parse(script!.textContent || '{}');
    expect(parsed['@type']).toBe('Book');
    expect(parsed.bookFormat).toBe('https://schema.org/EBook');
    expect(parsed.identifier).toBe('gutenberg:84');
    expect(parsed.sameAs).toBe('https://www.gutenberg.org/ebooks/84');
    expect(parsed.image).toEqual({
      '@type': 'ImageObject',
      url: expect.stringMatching(/\/og\/site\.png$/),
      width: 1200,
      height: 630,
    });
    expect(parsed.thumbnailUrl).toMatch(/\/og\/site\.png$/);
    expect(parsed.publisher?.name).toBe('Bookarium');
    expect(parsed.publisher?.['@id']).toContain('#organization');
    expect(parsed.inLanguage).toBe('en');
    expect(parsed.isBasedOn?.name).toBe('Project Gutenberg');
    expect(parsed.workExample?.['@type']).toBe('Book');
    expect(parsed.workExample?.author?.name).toContain('Shelley');
    expect(parsed.workExample?.potentialAction?.['@type']).toBe('ReadAction');
    expect(parsed.name).toContain('Frankenstein');
    expect(parsed.author?.name).toContain('Shelley');
    expect(parsed.author?.birthDate).toBe('1797');
    expect(parsed.author?.deathDate).toBe('1851');
    expect(Array.isArray(parsed.genre)).toBe(true);
    expect(parsed.genre).toContain('Gothic');
    expect(parsed.keywords).toContain('Gothic');

    const breadcrumbScript = document.getElementById('reader-breadcrumb-jsonld');
    expect(breadcrumbScript).toBeInTheDocument();
    const breadcrumb = JSON.parse(breadcrumbScript!.textContent || '{}');
    expect(breadcrumb['@type']).toBe('BreadcrumbList');
    expect(breadcrumb.itemListElement).toHaveLength(3);
    expect(breadcrumb.itemListElement[1].name).toBe('Science Fiction & Fantasy');
    expect(breadcrumb.itemListElement[1].item).toContain('/genres/science-fiction');
    expect(breadcrumb.itemListElement[2].item).toContain('/read/84');
  });

  it('includes /covers/<id>.jpg in OpenGraph and JSON-LD Book.image when R2 verifies cover existence', async () => {
    vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
    vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
    );

    const meta = await generateMetadata({ params: Promise.resolve({ id: '84' }) });
    const og = meta.openGraph as { images?: Array<{ url: string }> } | undefined;
    const tw = meta.twitter as { card?: string; images?: string[] } | undefined;
    expect(og?.images?.map((i) => i.url)).toEqual([
      expect.stringMatching(/\/covers\/84\.jpg$/),
    ]);
    expect(tw?.card).toBe('summary');
    expect(tw?.images).toEqual([expect.stringMatching(/\/covers\/84\.jpg$/)]);

    const layoutJsx = await BookReaderLayout({
      params: Promise.resolve({ id: '84' }),
      children: <div data-testid="cover-verified-child">Content</div>,
    });
    render(layoutJsx);
    const script = document.querySelector('script[type="application/ld+json"]');
    const parsed = JSON.parse(script!.textContent || '{}');
    expect(parsed.image).toEqual({
      '@type': 'ImageObject',
      url: expect.stringMatching(/\/covers\/84\.jpg$/),
      width: 800,
      height: 1200,
    });
    expect(parsed.thumbnailUrl).toMatch(/\/covers\/84\.jpg$/);
  });

  it('enriches OpenGraph tags, meta keywords, translators, lifespan dates, formats, and JSON-LD genre array from catalog metadata', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const mockTranslatedDbRow = {
      id: 2600,
      title: 'War and Peace',
      authors: [
        { name: 'Tolstoy, Leo', birth_year: 1828, death_year: 1910 },
        { name: 'Editor, Companion', birth_year: 1835, death_year: 1905 },
      ],
      translators: [{ name: 'Maude, Louise', birth_year: 1855, death_year: 1939 }],
      subjects: ['Historical fiction', 'War stories'],
      bookshelves: ['Best Books Ever Listings', 'Category: Russian Literature'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      download_count: 5000,
    };

    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: mockTranslatedDbRow, error: null });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '2600' }),
    });

    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    expect(meta.description).toContain('Genoa and Lucca');
    const og = meta.openGraph as { type?: string; authors?: string[]; tags?: string[]; description?: string } | undefined;
    expect(og?.description).toContain('Genoa and Lucca');
    expect(og?.description).toContain('translated by Louise Maude');
    expect(og?.description).toContain('Historical');
    expect(meta.keywords).toEqual(
      expect.arrayContaining(['War and Peace', 'Leo Tolstoy', 'Louise Maude', 'Historical', 'War Stories'])
    );
    expect(meta.authors).toEqual([{ name: 'Leo Tolstoy' }, { name: 'Companion Editor' }]);

    expect(og?.type).toBe('book');
    expect(og?.authors).toEqual(['Leo Tolstoy', 'Companion Editor']);
    expect(og?.tags).toEqual(
      expect.arrayContaining(['Russian Literature', 'Historical Fiction', 'War Stories', 'Historical', 'War'])
    );
    expect(og?.tags).not.toContain('Best Books Ever Listings');

    const layoutJsx = await BookReaderLayout({
      params: Promise.resolve({ id: '2600' }),
      children: <div data-testid="translated-reader-child">Reader Content</div>,
    });
    render(layoutJsx);

    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script).toBeInTheDocument();
    const parsed = JSON.parse(script!.textContent || '{}');
    expect(parsed.identifier).toBe('gutenberg:2600');
    expect(parsed.bookFormat).toBe('https://schema.org/EBook');
    expect(parsed.sameAs).toBe('https://www.gutenberg.org/ebooks/2600');
    expect(parsed.author).toEqual([
      {
        '@type': 'Person',
        name: 'Leo Tolstoy',
        birthDate: '1828',
        deathDate: '1910',
        url: 'https://bookarium.vercel.app/authors/leo-tolstoy',
      },
      { '@type': 'Person', name: 'Companion Editor', birthDate: '1835', deathDate: '1905' },
    ]);
    expect(parsed.translator).toEqual({
      '@type': 'Person',
      name: 'Louise Maude',
      birthDate: '1855',
      deathDate: '1939',
    });
    expect(parsed.encoding).toEqual([
      { '@type': 'MediaObject', encodingFormat: 'text/plain' },
    ]);
    expect(parsed.genre).toEqual(
      expect.arrayContaining(['Russian Literature', 'Historical Fiction', 'War Stories', 'Historical', 'War'])
    );
    expect(parsed.keywords).toContain('Historical');
  });

  it('marks explicitly confirmed-missing numeric book IDs as noindex while preserving fallback UI', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '999998' }),
    });

    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it('emits robots noindex for US copyright-restricted works', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            abortSignal: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 77771,
                  title: 'Modern Protected Anthology',
                  authors: [{ name: 'Modern Author', birth_year: 1945, death_year: 2018 }],
                  translators: [],
                  subjects: ['Essays'],
                  bookshelves: [],
                  languages: ['en'],
                  copyright: true,
                  media_type: 'Text',
                  download_count: 10,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '77771' }),
    });
    expect(meta.robots).toEqual({ index: false, follow: true });

    const noIndexLayout = await BookReaderLayout({
      params: Promise.resolve({ id: '77771' }),
      children: <div data-testid="restricted-child">Restricted</div>,
    });
    render(noIndexLayout);
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(document.getElementById('reader-breadcrumb-jsonld')).toBeNull();
  });

  it('falls back gracefully without noindex when catalog query times out or fails', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const mockMaybeSingle = vi.fn().mockRejectedValue(
      new DOMException('The operation was aborted.', 'AbortError')
    );
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '999999' }),
    });

    expect(meta.title).toBeDefined();
    expect(meta.description).toBeDefined();
    expect(meta.robots).toBeUndefined();

    const layoutJsx = await BookReaderLayout({
      params: Promise.resolve({ id: '999999' }),
      children: <div data-testid="fallback-child">Fallback Content</div>,
    });

    render(layoutJsx);
    expect(screen.getByTestId('fallback-child')).toBeInTheDocument();
  });

  it('skips R2 HEAD cover verification completely when bookData is null on missing IDs', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');
    vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
    vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'r2-key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'r2-secret');

    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const r2Module = await import('@/lib/r2-client');
    const headSpy = vi.spyOn(r2Module, 'headR2CoverExists');

    const meta = await generateMetadata({
      params: Promise.resolve({ id: '999997' }),
    });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(headSpy).not.toHaveBeenCalled();

    const layoutJsx = await BookReaderLayout({
      params: Promise.resolve({ id: '999997' }),
      children: <div data-testid="missing-book-child">Fallback Child</div>,
    });
    render(layoutJsx);
    expect(headSpy).not.toHaveBeenCalled();
  });
});


