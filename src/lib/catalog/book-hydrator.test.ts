import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearClientCatalogHydrationCache,
  fetchCatalogBooksByIds,
  fetchCatalogBooksByIdsEdgeFirst,
  warmBookMetadataCache,
} from './book-hydrator';
import { CATALOG_METADATA_COLUMNS } from './catalog-mappers';
import { getSharedBookMetadataCache } from '@/lib/bounded-lru';

describe('book-hydrator', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearClientCatalogHydrationCache();
    getSharedBookMetadataCache().clear();
  });

  it('hydrates via primary-key chunking, warms shared metadata cache, and falls back to FEATURED_HERO_BOOKS', async () => {
    const selectSpy = vi.fn().mockReturnValue({
      in: vi.fn().mockResolvedValue({
        data: [
          {
            id: 84,
            title: 'Frankenstein',
            authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
            translators: [],
            subjects: ['Gothic fiction'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            download_count: 25000,
          },
        ],
        error: null,
      }),
    });
    const mockClient = {
      from: vi.fn().mockReturnValue({ select: selectSpy }),
    } as never;

    expect((await fetchCatalogBooksByIds(mockClient, [0, -5])).size).toBe(0);
    expect(selectSpy).not.toHaveBeenCalled();

    const hydrated = await fetchCatalogBooksByIds(mockClient, [84, 84, 1342]);
    expect(selectSpy).toHaveBeenCalledWith(CATALOG_METADATA_COLUMNS);
    expect(hydrated.get(84)?.title).toBe('Frankenstein');
    expect(hydrated.get(1342)?.title).toBe('Pride and Prejudice');
    expect(getSharedBookMetadataCache().get(84)?.book.title).toBe('Frankenstein');

    warmBookMetadataCache([hydrated.get(1342)!]);
    expect(getSharedBookMetadataCache().get(1342)?.book.title).toBe('Pride and Prejudice');
  });

  it('resolves localMap and LRU cache hits ahead of /api/books Edge CDN chunks and falls back cleanly on error', async () => {
    vi.stubGlobal('window', {});
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [
            {
              id: 2701,
              title: 'Moby-Dick',
              authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
              translators: [],
              subjects: [],
              bookshelves: [],
              languages: ['en'],
              copyright: false,
              media_type: 'Text',
              formats: {},
              download_count: 15000,
            },
          ],
        }),
      } as unknown as Response)
      .mockResolvedValueOnce({ ok: false } as unknown as Response);

    const mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockResolvedValue({
            data: [
              {
                id: 98,
                title: 'A Tale of Two Cities',
                authors: [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }],
                translators: [],
                subjects: [],
                bookshelves: [],
                languages: ['en'],
                copyright: false,
                download_count: 18000,
              },
            ],
            error: null,
          }),
        }),
      }),
    } as never;

    const first = await fetchCatalogBooksByIdsEdgeFirst(mockSupabase, [2701]);
    expect(first.get(2701)?.title).toBe('Moby-Dick');
    expect(fetchSpy).toHaveBeenCalledWith('/api/books?ids=2701&include_restricted_metadata=true');

    // Warm LRU hit skips network
    fetchSpy.mockClear();
    const cached = await fetchCatalogBooksByIdsEdgeFirst(mockSupabase, [2701]);
    expect(cached.get(2701)?.title).toBe('Moby-Dick');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Non-OK Edge response falls back to direct Supabase primary-key lookup
    const fallback = await fetchCatalogBooksByIdsEdgeFirst(mockSupabase, [98]);
    expect(fallback.get(98)?.title).toBe('A Tale of Two Cities');
  });
});
