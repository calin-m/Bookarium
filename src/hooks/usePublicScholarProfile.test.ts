import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  usePublicScholarProfile,
  clearPublicScholarProfileCache,
  PUBLIC_PROFILE_CACHE_TTL_MS,
} from './usePublicScholarProfile';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAccoladesStore } from '@/stores/useAccoladesStore';
import { useHabitsStore } from '@/stores/useHabitsStore';

const mockFrom = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
  }),
}));

describe('usePublicScholarProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPublicScholarProfileCache();
    useAuthStore.setState({ user: null, profile: null });
    useBookshelfStore.setState({
      bookStatuses: {},
      cloudBookshelves: [],
      cloudBookshelfItems: [],
      savedBooks: [],
      favoriteBooks: [],
      recentBooks: [],
    });
    vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    useReaderStore.setState({
      readingProgress: {},
    });
    vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    useHabitsStore.setState({
      activeDates: [],
      annualGoal: 12,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects malformed handles immediately and sets not-found title without querying Supabase', async () => {
    const { result } = renderHook(() => usePublicScholarProfile('bad handle!'));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.profile).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
    expect(document.title).toContain('Scholar Sanctuary Not Found');
  });

  it('hydrates public profile, pinned accolades, and shelves for a public scholar handle', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-jane',
                    username: 'Jane_Austen',
                    display_name: 'Jane Austen',
                    bio: 'Reading classics',
                    is_public: true,
                    show_streak: true,
                    show_challenge: true,
                    show_bookshelves: true,
                    show_saved_books: true,
                    show_custom_shelves: true,
                    created_at: '2025-01-01T00:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'user_accolades') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [{ accolade_id: 'seven-day-sage', unlocked_at: '2025-02-01T00:00:00Z', is_pinned: true }],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'user_reading_habits') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { annual_goal: 20, active_dates: [], completed_books_count: 4 },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'bookshelves') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [{ id: 's1', name: 'General', is_default: true, is_public: true }],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const { result } = renderHook(() => usePublicScholarProfile('jane_austen'));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.profile?.username).toBe('Jane_Austen');
    expect(result.current.pinnedAccolades).toHaveLength(1);
    expect(result.current.effectiveHabits?.annual_goal).toBe(20);
    expect(result.current.bookshelves).toEqual([{ id: 's1', name: 'General', items: [] }]);
    expect(document.title).toContain('Jane Austen');
  });

  it('uses local own-profile fallback for accolades, saved books, and reactive habits when remote queries are empty', async () => {
    useAuthStore.setState({
      user: { id: 'u-self' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      profile: {
        id: 'u-self',
        username: 'self_reader',
        display_name: 'Self Reader',
        bio: null,
        is_public: true,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        show_saved_books: true,
        show_custom_shelves: true,
        created_at: '2025-01-01T00:00:00Z',
      } as unknown as ReturnType<typeof useAuthStore.getState>['profile'],
    });
    useAccoladesStore.setState({
      pinnedAccoladeIds: ['seven-day-sage'],
      unlockedAccolades: {
        'seven-day-sage': { id: 'seven-day-sage', unlockedAt: '2025-02-01T00:00:00Z', isPinned: true },
      } as unknown as ReturnType<typeof useAccoladesStore.getState>['unlockedAccolades'],
    });
    useBookshelfStore.setState({
      savedBooks: [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: { 'image/jpeg': '/covers/1342.jpg' },
          download_count: 1000,
        },
      ],
      cloudBookshelves: [],
      cloudBookshelfItems: [],
      bookStatuses: { 1342: 'finished' },
    });
    vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'user_accolades') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'user_reading_habits') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      if (table === 'bookshelves') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const { result } = renderHook(() => usePublicScholarProfile('self_reader'));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.profile?.id).toBe('u-self');
    expect(result.current.pinnedAccolades).toHaveLength(1);
    expect(result.current.bookshelves).toHaveLength(1);
    expect(result.current.bookshelves[0]?.items[0]?.book_title).toBe('Pride and Prejudice');
    expect(result.current.effectiveHabits?.completed_books_count).toBe(1);
  });

  it('triggers coalesced fetchFellowshipData when an authenticated visitor views another scholar profile online', async () => {
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    const fetchFellowshipSpy = vi
      .spyOn(useFellowshipStore.getState(), 'fetchFellowshipData')
      .mockResolvedValue(undefined);

    useAuthStore.setState({
      user: { id: 'visitor-u2' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      profile: { id: 'visitor-u2', username: 'visitor' } as unknown as ReturnType<
        typeof useAuthStore.getState
      >['profile'],
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-jane',
                    username: 'jane_austen',
                    display_name: 'Jane Austen',
                    bio: null,
                    is_public: true,
                    show_streak: false,
                    show_challenge: false,
                    show_bookshelves: false,
                    show_saved_books: false,
                    show_custom_shelves: false,
                    created_at: '2025-01-01T00:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'user_accolades') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const { result } = renderHook(() => usePublicScholarProfile('jane_austen'));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(PUBLIC_PROFILE_CACHE_TTL_MS).toBe(120_000);
    expect(fetchFellowshipSpy).toHaveBeenCalledWith('visitor-u2', {
      minSyncIntervalMs: 120_000,
    });
  });

  it('caches non-own public profiles for 2 minutes and reuses hydrated own cloudBookshelves without direct shelf queries', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-cached',
                    username: 'cached_scholar',
                    display_name: 'Cached Scholar',
                    bio: null,
                    is_public: true,
                    show_streak: false,
                    show_challenge: false,
                    show_bookshelves: true,
                    show_saved_books: true,
                    show_custom_shelves: true,
                    created_at: '2025-01-01T00:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'user_accolades') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'bookshelves') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });

    const first = renderHook(() => usePublicScholarProfile('cached_scholar'));
    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    expect(first.result.current.profile?.username).toBe('cached_scholar');
    const callsAfterFirst = mockFrom.mock.calls.length;
    first.unmount();

    // Repeat non-own visit hits the 2-minute cache with 0 Supabase queries
    const second = renderHook(() => usePublicScholarProfile('cached_scholar'));
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));
    expect(second.result.current.profile?.username).toBe('cached_scholar');
    expect(mockFrom.mock.calls.length).toBe(callsAfterFirst);
    second.unmount();

    // Own profile with hydrated cloudBookshelves skips direct bookshelves query
    clearPublicScholarProfileCache();
    mockFrom.mockClear();
    useAuthStore.setState({ user: { id: 'u-cached' } as never });
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', name: 'Favorites', is_default: false, is_public: true } as never,
      ],
      cloudBookshelfItems: [
        { bookshelf_id: 'shelf-1', book_id: 1342 } as never,
      ],
      savedBooks: [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Jane Austen' }],
        } as never,
      ],
    });
    const own = renderHook(() => usePublicScholarProfile('cached_scholar'));
    await waitFor(() => expect(own.result.current.isLoading).toBe(false));
    expect(mockFrom.mock.calls.some(([table]) => table === 'bookshelves')).toBe(false);
    expect(own.result.current.bookshelves).toHaveLength(1);
    expect(own.result.current.bookshelves[0].items[0].book_title).toBe('Pride and Prejudice');
  });
});
