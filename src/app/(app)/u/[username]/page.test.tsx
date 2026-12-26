import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PublicScholarProfilePage from './page';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAccoladesStore } from '@/stores/useAccoladesStore';
import { useHabitsStore } from '@/stores/useHabitsStore';
import { clearPublicScholarProfileCache } from '@/hooks/usePublicScholarProfile';

const mockPush = vi.fn();
let mockParams = { username: 'jane_austen' };

vi.mock('next/navigation', () => ({
  useParams: () => mockParams,
  useRouter: () => ({
    push: mockPush,
  }),
  usePathname: () => `/u/${mockParams.username}`,
}));

vi.mock('@/components/presentation/Footer', () => ({
  Footer: () => <footer data-testid="footer-mock">Bookarium Footer</footer>,
}));

const mockFrom = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
  }),
}));

describe('PublicScholarProfilePage (/u/[username])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPublicScholarProfileCache();
    mockParams = { username: 'jane_austen' };
    useAuthStore.setState({ user: null, profile: null });
    useBookshelfStore.setState({
      bookStatuses: {},
      cloudBookshelves: [],
      cloudBookshelfItems: [],
      savedBooks: [],
    });
    vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    useReaderStore.setState({
      readingProgress: {},
    });
    vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders public scholar profile with habits, accolades, and bookshelves', async () => {
    const mockProfile = {
      id: 'user-scholar-1',
      display_name: 'Jane Austen',
      username: 'jane_austen',
      bio: 'Classical novelist of the Regency era.',
      is_public: true,
      show_streak: true,
      show_challenge: true,
      show_bookshelves: true,
      created_at: '2025-01-01T00:00:00.000Z',
    };

    const mockAccolades = [
      {
        accolade_id: 'streak-bronze',
        unlocked_at: '2025-02-01T00:00:00.000Z',
        is_pinned: true,
      },
    ];

    const mockHabits = {
      current_streak: 7,
      longest_streak: 14,
      active_dates: ['2025-02-01', '2025-02-02'],
      annual_goal: 20,
      completed_books_count: 5,
    };

    const mockShelves = [
      {
        id: 'shelf-1',
        name: 'Regency Classics',
        description: 'Selected 19th-century works',
      },
    ];

    const mockItems = [
      {
        bookshelf_id: 'shelf-1',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        book_authors: ['Jane Austen'],
      },
      {
        bookshelf_id: 'shelf-1',
        book_id: 84,
        book_title: 'Frankenstein',
        book_authors: [{ name: 'Mary Shelley' }, {}],
      },
      {
        bookshelf_id: 'shelf-1',
        book_id: 2701,
        book_title: 'Moby Dick',
        book_authors: null,
      },
    ];

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: mockProfile, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'user_accolades') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: mockAccolades, error: null }),
            }),
          }),
        };
      }
      if (table === 'user_reading_habits') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: mockHabits, error: null }),
            }),
          }),
        };
      }
      if (table === 'bookshelves') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: mockShelves, error: null }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({ data: mockItems, error: null }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });

    render(<PublicScholarProfilePage />);

    expect(screen.getByRole('status', { name: /loading scholar sanctuary/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Jane Austen' })).toBeInTheDocument();
    });

    expect(screen.getByText('@jane_austen')).toBeInTheDocument();
    expect(screen.getByText('Classical novelist of the Regency era.', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Reading Consistency')).toBeInTheDocument();
    expect(screen.getByText('Regency Classics')).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('renders PrivateProfileNotice when profile does not exist in Supabase', async () => {
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        ilike: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    });

    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    });

    expect(screen.queryByText('@jane_austen')).not.toBeInTheDocument();
  });

  it('renders PrivateProfileNotice when profile has is_public = false', async () => {
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        ilike: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'u-private',
                display_name: 'Private Reader',
                username: 'jane_austen',
                is_public: false,
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    });

    expect(screen.queryByText('@jane_austen')).not.toBeInTheDocument();
  });

  it('resolves authenticated user profile from local store fallback when viewing own public profile', async () => {
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        ilike: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    });

    useAuthStore.setState({
      user: { id: 'u-auth-self' } as any,
      profile: {
        id: 'u-auth-self',
        display_name: 'Local Scholar Self',
        username: 'jane_austen',
        bio: 'Local fallback bio',
        bio_book_id: 1342,
        bio_book_title: 'Pride and Prejudice',
        bio_book_author: 'Jane Austen',
        is_public: true,
        show_streak: false,
        show_challenge: false,
        show_bookshelves: false,
        created_at: '2026-01-01T00:00:00Z',
      } as any,
    });

    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Local Scholar Self' })).toBeInTheDocument();
    });
    expect(screen.getByTestId('public-bio-read-link')).toHaveAttribute('href', '/read/1342');
  });

  it('filters out private bookshelves and respects show_saved_books and show_custom_shelves toggles', async () => {
    const mockProfile = {
      id: 'user-scholar-1',
      display_name: 'Jane Austen',
      username: 'jane_austen',
      is_public: true,
      show_streak: false,
      show_challenge: false,
      show_bookshelves: true,
      show_saved_books: false, // General shelf should be hidden
      show_custom_shelves: true, // Custom shelves allowed
      created_at: '2025-01-01T00:00:00.000Z',
    };

    const mockShelves = [
      { id: 'shelf-gen', name: 'General', is_default: true, is_public: true },
      { id: 'shelf-pub', name: 'Public Classics', is_default: false, is_public: true },
      { id: 'shelf-priv', name: 'Private Notes', is_default: false, is_public: false },
    ];

    const mockItems = [
      { bookshelf_id: 'shelf-pub', book_id: 1342, book_title: 'Pride and Prejudice', book_authors: ['Jane Austen'] },
    ];

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: mockProfile, error: null }),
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
              order: vi.fn().mockResolvedValue({ data: mockShelves, error: null }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({ data: mockItems, error: null }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });

    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Public Classics')).toBeInTheDocument();
    });

    // General shelf is hidden because show_saved_books = false
    expect(screen.queryByText('General')).not.toBeInTheDocument();
    // Private shelf is hidden because is_public = false
    expect(screen.queryByText('Private Notes')).not.toBeInTheDocument();
  });

  it('handles empty username parameter and Navbar view navigation cleanly', async () => {
    mockParams = { username: '' };
    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    });

    const bookshelfNavBtn = screen.getByRole('button', { name: /^Bookshelf$/i });
    bookshelfNavBtn.click();
    expect(mockPush).toHaveBeenCalledWith('/bookshelf');
  });

  it('resolves array username parameter, computes streak fallbacks from active_dates, and uses local store shelf fallbacks when viewing own profile', async () => {
    mockParams = { username: ['jane_austen'] as unknown as string };
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');

    useAuthStore.setState({
      user: { id: 'u-self-1' } as any,
      profile: null,
    });

    useBookshelfStore.setState({
      savedBooks: [
        {
          id: 1342,
          title: 'Emma',
          authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 1000,
        },
      ],
      cloudBookshelves: [
        {
          id: 'local-shelf-1',
          user_id: 'u-self-1',
          name: 'Local Classics',
          is_default: false,
          is_public: true,
          created_at: '',
          updated_at: '',
        },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'local-shelf-1',
          user_id: 'u-self-1',
          book_id: 1342,
          created_at: '',
        },
      ],
      syncWithCloud: vi.fn().mockResolvedValue(undefined),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-self-1',
                    display_name: '',
                    username: 'jane_austen',
                    is_public: true,
                    show_streak: true,
                    show_challenge: false,
                    show_bookshelves: true,
                    created_at: '2025-01-01T00:00:00.000Z',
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
                data: [{ accolade_id: 'unknown-accolade', unlocked_at: '', is_pinned: true }],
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
                data: {
                  active_dates: 'invalid-non-array',
                  annual_goal: 0,
                },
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

    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Local Classics')).toBeInTheDocument();
    });
    expect(screen.getByText('Emma')).toBeInTheDocument();
  });

  it('falls back to savedBooks General shelf when viewing own profile with no cloud shelves and handles Supabase query exceptions cleanly', async () => {
    mockParams = { username: 'mary_shelley' };
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    useAuthStore.setState({
      user: { id: 'u-self-2' } as any,
      profile: null,
    });
    useBookshelfStore.setState({
      cloudBookshelves: [],
      cloudBookshelfItems: [],
      savedBooks: [
        {
          id: 84,
          title: 'Frankenstein',
          authors: [{ name: 'Mary Shelley', birth_year: 1797, death_year: 1851 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 100,
        },
      ],
      syncWithCloud: vi.fn().mockResolvedValue(undefined),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-self-2',
                    display_name: 'Mary Shelley',
                    username: 'mary_shelley',
                    is_public: true,
                    show_streak: false,
                    show_challenge: false,
                    show_bookshelves: true,
                    created_at: '2025-01-01T00:00:00.000Z',
                  },
                  error: null,
                }),
              }),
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
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      };
    });

    const { unmount } = render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Frankenstein')).toBeInTheDocument();
    });
    unmount();

    // Verify exception catch fallback sets PrivateProfileNotice
    mockFrom.mockImplementation(() => {
      throw new Error('Supabase connection error');
    });

    render(<PublicScholarProfilePage />);
    await waitFor(() => {
      expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    });
  });

  it('falls back to local auth, accolades, habits, and bookshelf stores when offline query throws or errors', async () => {
    mockParams = { username: 'jane_austen' };

    useAuthStore.setState({
      user: { id: 'u-self-offline', email: 'jane@bookarium.test' } as any,
      profile: {
        id: 'u-self-offline',
        username: 'jane_austen',
        display_name: 'Jane Austen Local',
        bio: 'Local offline sanctuary',
        is_public: true,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        created_at: '2025-01-01T00:00:00.000Z',
      } as any,
    });

    useAccoladesStore.setState({
      pinnedAccoladeIds: ['seven-day-sage'],
      unlockedAccolades: {
        'seven-day-sage': {
          id: 'seven-day-sage',
          unlockedAt: '2025-02-01T00:00:00.000Z',
        } as any,
      } as unknown as Record<string, any>,
    });

    useHabitsStore.setState({
      annualGoal: 20,
      activeDates: ['2025-02-01', '2025-02-02'],
    });
    useBookshelfStore.setState({
      bookStatuses: { 1342: 'finished', 84: 'currently_reading' },
    });
    useReaderStore.setState({
      readingProgress: { 84: 100, 2701: 100 },
    });

    // Remote query returns network error (offline)
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: new Error('Failed to fetch (offline)'),
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: null, error: new Error('Network error') }),
            order: vi.fn().mockResolvedValue({ data: null, error: new Error('Network error') }),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: new Error('Network error') }),
          }),
        }),
      };
    });

    render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Jane Austen Local')).toBeInTheDocument();
      expect(screen.getByText(/Local offline sanctuary/i)).toBeInTheDocument();
    });

    expect(screen.getByText('3 / 20')).toBeInTheDocument();
    expect(screen.getByText('15%')).toBeInTheDocument();
  });

  it('rejects wildcard handles (%) without querying Supabase and enforces exact case-insensitive handle equality against SQL _ wildcard matches', async () => {
    mockParams = { username: 'admin%25' };
    const { unmount } = render(<PublicScholarProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    });
    expect(mockFrom).not.toHaveBeenCalled();
    unmount();

    // Verify SQL _ wildcard mismatch (e.g. "janexausten" returned for "/u/jane_austen") is rejected
    mockParams = { username: 'jane_austen' };
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'user-wildcard-mismatch',
                    display_name: 'Jane X Austen',
                    username: 'janexausten',
                    is_public: true,
                    created_at: '2025-01-01T00:00:00.000Z',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    render(<PublicScholarProfilePage />);
    await waitFor(() => {
      expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    });
  });

  it('hydrates normalized bookshelf_items from public.books in one batch and falls back cleanly for withdrawn IDs', async () => {
    mockParams = { username: 'reader_hydrated' };
    const booksInSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 84,
          title: 'Frankenstein',
          authors: [{ name: 'Mary Shelley', birth_year: 1797, death_year: 1851 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 5000,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-hydrated-1',
                    display_name: 'Mary Reader',
                    username: 'reader_hydrated',
                    is_public: true,
                    show_streak: false,
                    show_challenge: false,
                    show_bookshelves: true,
                    show_saved_books: true,
                    show_custom_shelves: true,
                    created_at: '2025-01-01T00:00:00.000Z',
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
              order: vi.fn().mockResolvedValue({
                data: [{ id: 'shelf-pub-1', name: 'Gothic Favorites', is_default: false, is_public: true }],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({
              data: [
                { bookshelf_id: 'shelf-pub-1', book_id: 84 },
                { bookshelf_id: 'shelf-pub-1', book_id: 999999 },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'books') {
        return {
          select: vi.fn().mockReturnValue({
            in: booksInSpy,
          }),
        };
      }
      return { select: vi.fn() };
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [
          {
            id: 84,
            title: 'Frankenstein',
            authors: [{ name: 'Mary Shelley', birth_year: 1797, death_year: 1851 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'image/jpeg': '/api/books/content?id=84&type=cover' },
            download_count: 5000,
          },
        ],
      }),
    } as Response);

    const { clearClientCatalogHydrationCache } = await import('@/lib/catalog/supabase-provider');
    clearClientCatalogHydrationCache();

    try {
      render(<PublicScholarProfilePage />);

      await waitFor(() => {
        expect(screen.getByText('Frankenstein')).toBeInTheDocument();
      });
      expect(screen.getByText('Volume #999999')).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/books?ids=84,999999&include_restricted_metadata=true'
      );
      expect(booksInSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      clearClientCatalogHydrationCache();
    }
  });

  it('falls back to direct public.books hydration when Edge /api/books fails and uses local books for own profile', async () => {
    const { clearClientCatalogHydrationCache } = await import('@/lib/catalog/supabase-provider');
    clearClientCatalogHydrationCache();

    mockParams = { username: 'reader_fallback' };
    const booksInSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 84,
          title: 'Frankenstein Fallback',
          authors: [{ name: 'Mary Shelley', birth_year: 1797, death_year: 1851 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 5000,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'u-fallback-1',
                    display_name: 'Fallback Reader',
                    username: 'reader_fallback',
                    is_public: true,
                    show_streak: false,
                    show_challenge: false,
                    show_bookshelves: true,
                    show_saved_books: true,
                    show_custom_shelves: true,
                    created_at: '2025-01-01T00:00:00.000Z',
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
              order: vi.fn().mockResolvedValue({
                data: [{ id: 'shelf-fb-1', name: 'Gothic Classics', is_default: false, is_public: true }],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({
              data: [{ bookshelf_id: 'shelf-fb-1', book_id: 84 }],
              error: null,
            }),
          }),
        };
      }
      if (table === 'books') {
        return {
          select: vi.fn().mockReturnValue({
            in: booksInSpy,
          }),
        };
      }
      return { select: vi.fn() };
    });

    const failingFetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response);

    try {
      render(<PublicScholarProfilePage />);

      await waitFor(() => {
        expect(screen.getByText('Frankenstein Fallback')).toBeInTheDocument();
      });
      expect(booksInSpy).toHaveBeenCalledWith('id', [84]);
    } finally {
      failingFetchSpy.mockRestore();
      clearClientCatalogHydrationCache();
    }
  });

  it('renders full-width layout-matched sanctuary skeleton while profile query is pending', async () => {
    let resolveProfile: (value: { data: null; error: null }) => void = () => {};
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        ilike: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockImplementation(
              () =>
                new Promise((resolve) => {
                  resolveProfile = resolve;
                })
            ),
          }),
        }),
      }),
    });

    render(<PublicScholarProfilePage />);

    const skeleton = screen.getByTestId('public-profile-skeleton');
    expect(skeleton).toBeInTheDocument();
    expect(skeleton).toHaveClass('max-w-7xl');

    await act(async () => {
      resolveProfile({ data: null, error: null });
    });

    await waitFor(() => {
      expect(screen.queryByTestId('public-profile-skeleton')).not.toBeInTheDocument();
    });
  });
});

