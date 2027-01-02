import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  PublicProfileView,
  type PublicScholarProfile,
  type PublicReadingHabits,
  type PublicBookshelfWithItems,
} from './PublicProfileView';

let mockProfileOfflineIds: number[] = [];
vi.mock('@/hooks/useOfflineBooks', () => ({
  useOfflineBooks: () => ({
    offlineBookIds: mockProfileOfflineIds,
    isBookOffline: (id: number) => mockProfileOfflineIds.includes(id),
  }),
}));

const mockProfile: PublicScholarProfile = {
  id: 'user-scholar-1',
  display_name: 'Jane Austen',
  username: 'jane_austen',
  bio: 'A quiet observer of human manners and classical literature.',
  is_public: true,
  show_streak: true,
  show_challenge: true,
  show_bookshelves: true,
  created_at: '2025-06-15T00:00:00.000Z',
};

const mockHabits: PublicReadingHabits = {
  current_streak: 14,
  longest_streak: 30,
  active_days: 42,
  annual_goal: 25,
  completed_books_count: 10,
};

const mockBookshelves: PublicBookshelfWithItems[] = [
  {
    id: 'shelf-1',
    name: 'Victorian Favorites',
    description: 'Cherished classics from the 19th century',
    items: [
      {
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        book_authors: ['Jane Austen'],
      },
    ],
  },
];

describe('PublicProfileView', () => {
  let writeTextMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockProfileOfflineIds = [];
    writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders public scholar view with profile info, telemetry, and bookshelves', () => {
    render(
      <PublicProfileView
        profile={mockProfile}
        habits={mockHabits}
        bookshelves={mockBookshelves}
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Jane Austen' })).toBeInTheDocument();
    expect(screen.getByText('@jane_austen')).toBeInTheDocument();
    expect(screen.getByText(/scholar since june 2025/i)).toBeInTheDocument();
    expect(
      screen.getByText(/a quiet observer of human manners and classical literature/i)
    ).toBeInTheDocument();

    // Telemetry
    expect(screen.getByText('Reading Consistency')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('Annual Reading Challenge')).toBeInTheDocument();
    expect(screen.getByText('10 / 25')).toBeInTheDocument();

    // Bookshelves
    expect(screen.getByText('Victorian Favorites')).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read Pride and Prejudice' })).toHaveAttribute('href', '/read/1342');
  });

  it('renders PrivateProfileNotice when is_public is false', () => {
    render(
      <PublicProfileView
        profile={{ ...mockProfile, is_public: false }}
        habits={mockHabits}
      />
    );

    expect(screen.getByRole('region', { name: /scholar sanctuary not found/i })).toBeInTheDocument();
    expect(screen.queryByText('Reading Consistency')).not.toBeInTheDocument();
  });

  it('enforces strict Zero-PII guarantee (no email or sensitive fields)', () => {
    const { container } = render(
      <PublicProfileView
        profile={mockProfile}
        habits={mockHabits}
        bookshelves={mockBookshelves}
      />
    );

    // Verify no email pattern is rendered
    expect(container.textContent).not.toMatch(/[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/);
    expect(screen.queryByText(/user-scholar-1/i)).not.toBeInTheDocument();
  });

  it('respects granular privacy toggles by omitting telemetry and bookshelves', () => {
    render(
      <PublicProfileView
        profile={{
          ...mockProfile,
          show_streak: false,
          show_challenge: false,
          show_bookshelves: false,
        }}
        habits={mockHabits}
        bookshelves={mockBookshelves}
      />
    );

    expect(screen.queryByText('Reading Consistency')).not.toBeInTheDocument();
    expect(screen.queryByText('Annual Reading Challenge')).not.toBeInTheDocument();
    expect(screen.queryByText('Public Bookshelves & Preserved Works')).not.toBeInTheDocument();
    expect(screen.queryByText('Victorian Favorites')).not.toBeInTheDocument();
  });

  it('falls back to username handle when display_name is missing', () => {
    render(
      <PublicProfileView
        profile={{ ...mockProfile, display_name: null }}
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: '@jane_austen' })).toBeInTheDocument();
  });

  it('falls back to Bookarium Scholar when both display_name and username are missing', () => {
    render(
      <PublicProfileView
        profile={{ ...mockProfile, display_name: null, username: null }}
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Bookarium Scholar' })).toBeInTheDocument();
  });

  it('opens the Scholar Share Canvas modal when Share Profile is clicked and copies the canonical profile link', async () => {
    render(
      <PublicProfileView
        profile={mockProfile}
        habits={mockHabits}
        bookshelves={mockBookshelves}
      />
    );

    const shareBtn = screen.getByTestId('public-profile-share-btn');
    await act(async () => {
      fireEvent.click(shareBtn);
    });

    const modal = await screen.findByTestId('profile-share-modal');
    expect(modal).toBeInTheDocument();
    expect(screen.getByTestId('profile-card-canvas')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('share-copy-link-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/u\/jane_austen\?s=[A-Za-z0-9_-]+$/)
    );
    expect(screen.getByText('Link Copied!')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('profile-share-backdrop'));
    await waitFor(() => {
      expect(screen.queryByTestId('profile-share-modal')).toBeNull();
    });
  });

  it('renders Invite to Reader Circle button for authenticated visitor and dispatches invite', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    let sendInviteMock!: ReturnType<typeof vi.spyOn>;
    act(() => {
      sendInviteMock = vi
        .spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername')
        .mockResolvedValue({ error: null });
      useAuthStore.setState({
        user: { id: 'visitor-user-2', email: 'visitor@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useFellowshipStore.setState({
        circles: [],
      });
    });

    render(<PublicProfileView profile={mockProfile} />);

    const inviteBtn = screen.getByTestId('public-profile-invite-circle-btn');
    expect(inviteBtn).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(inviteBtn);
    });

    await waitFor(() => {
      expect(sendInviteMock).toHaveBeenCalledWith('jane_austen');
      expect(screen.getByTestId('public-profile-circle-pending-btn')).toBeInTheDocument();
    });

    act(() => {
      useAuthStore.setState({ user: null });
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('renders Start Symposium button when visitor is already an accepted Fellow Scholar and closes modal', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    act(() => {
      useAuthStore.setState({
        user: { id: 'visitor-user-2', email: 'visitor@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useFellowshipStore.setState({
        circles: [
          {
            id: 'circle-1',
            requester_id: 'visitor-user-2',
            requester_username: 'visitor_scholar',
            requester_display_name: 'Visitor Scholar',
            recipient_id: 'user-scholar-1',
            recipient_username: 'jane_austen',
            recipient_display_name: 'Jane Austen',
            status: 'accepted',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
      });
    });

    render(<PublicProfileView profile={mockProfile} />);

    const symposiumBtn = screen.getByTestId('public-profile-start-symposium-btn');
    expect(symposiumBtn).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(symposiumBtn);
    });

    const modal = await screen.findByTestId('symposium-invite-modal');
    expect(modal).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /Close modal/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByTestId('symposium-invite-modal')).not.toBeInTheDocument();

    act(() => {
      useAuthStore.setState({ user: null });
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('renders empty bookshelves message, empty shelf items, and anonymous author fallback', () => {
    const { rerender } = render(
      <PublicProfileView
        profile={{ ...mockProfile, display_name: 'Plato' }}
        bookshelves={[]}
      />
    );
    expect(screen.getByText('PL')).toBeInTheDocument();
    expect(
      screen.getByText('No public bookshelves published by this scholar yet.')
    ).toBeInTheDocument();

    rerender(
      <PublicProfileView
        profile={mockProfile}
        bookshelves={[
          {
            id: 'empty-shelf',
            name: 'Empty Shelf',
            items: [],
          },
          {
            id: 'anon-shelf',
            name: 'Anonymous Shelf',
            items: [
              {
                book_id: 999,
                book_title: 'Beowulf',
                book_authors: [],
              },
              {
                book_id: 1000,
                book_title: 'Sir Gawain',
                book_authors: ['Pearl Poet'],
              },
            ],
          },
        ]}
      />
    );

    expect(
      screen.getByText('This shelf contains no public volumes yet.')
    ).toBeInTheDocument();
    expect(screen.getByText('Anonymous')).toBeInTheDocument();
    expect(screen.getByText('2 books')).toBeInTheDocument();
  });

  it('uses solid border-border across header, telemetry tiles, and bookshelf items without fractional border-border/* or hover:border-primary/40', () => {
    const { container } = render(
      <PublicProfileView
        profile={mockProfile}
        habits={mockHabits}
        bookshelves={mockBookshelves}
      />
    );

    const html = container.innerHTML;
    expect(html).not.toContain('border-border/60');
    expect(html).not.toContain('border-border/80');
    expect(html).not.toContain('border-primary/20');
    expect(html).not.toContain('hover:border-primary/40');
    expect(html).toContain('hover:shadow-booksaw-hover');
  });

  it('enforces offline parity: disables fellowship actions and uncached bookshelf items when offline', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');

    // Book 84 is downloaded; book 1342 is NOT downloaded
    mockProfileOfflineIds = [84];

    act(() => {
      useAuthStore.setState({
        user: { id: 'visitor-user-2', email: 'visitor@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useFellowshipStore.setState({
        circles: [],
      });
    });

    const multiItemShelves: PublicBookshelfWithItems[] = [
      {
        id: 'mixed-shelf',
        name: 'Classical Collection',
        description: 'Classics shelf',
        items: [
          {
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            book_authors: ['Jane Austen'],
          },
          {
            book_id: 84,
            book_title: 'Frankenstein',
            book_authors: ['Mary Shelley'],
          },
        ],
      },
    ];

    try {
      render(
        <PublicProfileView
          profile={mockProfile}
          habits={mockHabits}
          bookshelves={multiItemShelves}
        />
      );

      // Social / fellowship action is disabled when offline
      const inviteBtn = screen.getByTestId('public-profile-invite-circle-btn');
      expect(inviteBtn).toBeDisabled();

      // Uncached item (1342) shows Not Downloaded badge and disabled Unavailable Offline button
      expect(screen.getByTestId('public-shelf-offline-badge-1342')).toHaveTextContent('Not Downloaded');
      const disabledReadBtn = screen.getByTestId('public-shelf-read-disabled-1342');
      expect(disabledReadBtn).toBeDisabled();
      expect(disabledReadBtn).toHaveTextContent('Unavailable Offline');

      // Cached item (84) does NOT show Not Downloaded badge and has active Read Work link
      expect(screen.queryByTestId('public-shelf-offline-badge-84')).toBeNull();
      const readLinks = screen.getAllByRole('link', { name: 'Read Frankenstein' });
      expect(readLinks).toHaveLength(1);
      expect(readLinks[0]).toHaveAttribute('href', '/read/84');

      // Clicking unified Title + Author block copies the book link
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: writeTextMock },
      });
      const copyBlock = screen.getByTestId('public-shelf-copy-meta-84');
      fireEvent.click(copyBlock);
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/84$/));
      expect(screen.getByTestId('copy-book-link-indicator-84')).toHaveTextContent('Copied!');
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
      act(() => {
        useAuthStore.setState({ user: null });
        useFellowshipStore.getState().clearFellowshipState();
      });
    }
  });

  it('displays Read Book link with offline parity exclusively when bio originates from a highlight', () => {
    // 1. Custom prose bio omits Read Book attribution CTA
    const { rerender } = render(
      <PublicProfileView
        profile={{
          ...mockProfile,
          bio_book_id: null,
          bio_book_title: null,
          bio_book_author: null,
        }}
      />
    );
    expect(screen.queryByTestId('public-profile-bio-attribution')).toBeNull();
    expect(screen.queryByRole('link', { name: /read book/i })).toBeNull();

    // 2. Highlighted motto shows attribution + Read Book link online
    rerender(
      <PublicProfileView
        profile={{
          ...mockProfile,
          bio: 'It is a truth universally acknowledged.',
          bio_book_id: 1342,
          bio_book_title: 'Pride and Prejudice',
          bio_book_author: 'Jane Austen',
        }}
      />
    );

    const attrRow = screen.getByTestId('public-profile-bio-attribution');
    expect(attrRow).toHaveTextContent('Pride and Prejudice, Jane Austen');
    expect(screen.getByTestId('public-bio-read-link')).toHaveAttribute('href', '/read/1342');

    // 3. Offline parity: uncached volume disables CTA; cached volume remains readable
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    mockProfileOfflineIds = [];
    try {
      rerender(
        <PublicProfileView
          profile={{
            ...mockProfile,
            bio: 'It is a truth universally acknowledged.',
            bio_book_id: 1342,
            bio_book_title: 'Pride and Prejudice',
            bio_book_author: null,
          }}
        />
      );
      expect(screen.getByTestId('public-bio-read-disabled')).toBeDisabled();
      expect(screen.getByTestId('public-bio-read-disabled')).toHaveTextContent(
        'Unavailable Offline'
      );

      mockProfileOfflineIds = [1342];
      rerender(
        <PublicProfileView
          profile={{
            ...mockProfile,
            bio: 'It is a truth universally acknowledged.',
            bio_book_id: 1342,
            bio_book_title: null,
            bio_book_author: null,
          }}
        />
      );
      expect(screen.getByTestId('public-profile-bio-attribution')).toHaveTextContent('Volume #1342');
      expect(screen.getByTestId('public-bio-read-link')).toHaveAttribute('href', '/read/1342');
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    }
  });

  it('uses single-DOM responsive header grid so trust pills span cleanly without wrapping mid-date and renders AmbientSanctuaryGlow', () => {
    render(
      <PublicProfileView
        profile={mockProfile}
        habits={mockHabits}
        bookshelves={mockBookshelves}
      />
    );

    expect(screen.getByTestId('ambient-sanctuary-glow')).toHaveAttribute('data-tone', 'warm');

    // Single DOM occurrences across breakpoints (no duplicate hidden nodes)
    expect(screen.getAllByText('Public Scholar')).toHaveLength(1);
    expect(screen.getAllByText('Verified Domain')).toHaveLength(1);
    expect(screen.getAllByText(/scholar since june 2025/i)).toHaveLength(1);

    const metaStrip = screen.getByTestId('public-profile-meta-strip');
    expect(metaStrip).toHaveClass('col-span-2', 'sm:col-span-1', 'sm:col-start-2');
    expect(screen.getByText(/scholar since june 2025/i).parentElement).toHaveClass('whitespace-nowrap');
    expect(screen.getByText('Verified Domain').parentElement).toHaveClass('whitespace-nowrap');

    const actionsRow = screen.getByTestId('public-profile-actions-row');
    expect(actionsRow).toHaveClass('w-full', 'md:w-auto');
    expect(screen.getByTestId('public-profile-share-btn')).toHaveClass('flex-1', 'sm:flex-initial', 'justify-center');
  });

  it('supports incoming circle Accept/Decline, outgoing Cancel with confirmation, and invite error display', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    let respondSpy!: ReturnType<typeof vi.spyOn>;
    let removeSpy!: ReturnType<typeof vi.spyOn>;

    // 1. Incoming pending circle invite from profile owner
    act(() => {
      respondSpy = vi
        .spyOn(useFellowshipStore.getState(), 'respondToCircleInvite')
        .mockResolvedValue({ error: null });
      removeSpy = vi
        .spyOn(useFellowshipStore.getState(), 'removeFellow')
        .mockResolvedValue({ error: null });
      vi.spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername').mockResolvedValue({
        error: new Error('Rate limit reached'),
      });
      useAuthStore.setState({
        user: { id: 'visitor-user-2', email: 'visitor@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-in-1',
            requester_id: 'user-scholar-1',
            requester_username: 'jane_austen',
            requester_display_name: 'Jane Austen',
            recipient_id: 'visitor-user-2',
            recipient_username: 'visitor_scholar',
            recipient_display_name: 'Visitor Scholar',
            status: 'pending',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
      });
    });

    const { rerender } = render(<PublicProfileView profile={mockProfile} />);
    fireEvent.click(screen.getByTestId('public-profile-accept-circle-btn'));
    await waitFor(() => expect(respondSpy).toHaveBeenCalledWith('c-in-1', 'accept'));

    fireEvent.click(screen.getByTestId('public-profile-decline-circle-btn'));
    expect(screen.getByTestId('public-profile-confirm-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-public-profile-action-btn'));
    await waitFor(() => expect(respondSpy).toHaveBeenCalledWith('c-in-1', 'decline'));

    // 2. Outgoing pending invite shows Request Sent + Cancel with confirmation
    act(() => {
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-out-1',
            requester_id: 'visitor-user-2',
            requester_username: 'visitor_scholar',
            requester_display_name: 'Visitor Scholar',
            recipient_id: 'user-scholar-1',
            recipient_username: 'jane_austen',
            recipient_display_name: 'Jane Austen',
            status: 'pending',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
      });
    });
    rerender(<PublicProfileView profile={mockProfile} />);
    expect(screen.getByTestId('public-profile-circle-pending-btn')).toHaveTextContent('Request Sent');
    fireEvent.click(screen.getByTestId('public-profile-cancel-circle-btn'));
    fireEvent.click(screen.getByTestId('confirm-public-profile-action-btn'));
    await waitFor(() => expect(removeSpy).toHaveBeenCalledWith('c-out-1'));

    // 3. Invite failure surfaces inline error alert instead of showing Request Sent
    act(() => {
      useFellowshipStore.setState({ circles: [] });
    });
    rerender(<PublicProfileView profile={mockProfile} />);
    fireEvent.click(screen.getByTestId('public-profile-invite-circle-btn'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Rate limit reached'
    );

    act(() => {
      useAuthStore.setState({ user: null });
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('renders In Your Circle badge, Shared Symposiums strip, and per-book shelf Symposium triggers for accepted fellows', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    act(() => {
      vi.spyOn(useFellowshipStore.getState(), 'respondToSymposiumInvite').mockResolvedValue({
        error: null,
      });
      useAuthStore.setState({
        user: { id: 'visitor-user-2', email: 'visitor@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-acc',
            requester_id: 'visitor-user-2',
            requester_username: 'visitor_scholar',
            requester_display_name: 'Visitor Scholar',
            recipient_id: 'user-scholar-1',
            recipient_username: 'jane_austen',
            recipient_display_name: 'Jane Austen',
            status: 'accepted',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
        symposiums: [
          {
            id: 'sym-active-1342',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'visitor-user-2',
            host_username: 'visitor_scholar',
            host_display_name: 'Visitor Scholar',
            fellow_id: 'user-scholar-1',
            fellow_username: 'jane_austen',
            fellow_display_name: 'Jane Austen',
            status: 'active',
            host_chapter: 2,
            host_progress: 35,
            fellow_chapter: 4,
            fellow_progress: 60,
            created_at: '',
            updated_at: '',
          },
        ],
      });
    });

    render(
      <PublicProfileView
        profile={mockProfile}
        bookshelves={[
          {
            ...mockBookshelves[0],
            items: [
              ...mockBookshelves[0].items,
              {
                book_id: 84,
                book_title: 'Frankenstein',
                book_authors: ['Mary Shelley'],
              },
            ],
          },
        ]}
      />
    );

    expect(screen.getByTestId('public-profile-in-circle-badge')).toHaveTextContent(
      'In Your Circle'
    );
    expect(screen.getByTestId('public-profile-shared-symposiums')).toBeInTheDocument();
    expect(screen.getByTestId('public-profile-shared-symposium-1342')).toHaveTextContent(
      'You 35% · Fellow 60%'
    );
    // Book 1342 already has an active symposium -> shows In Symposium badge
    expect(screen.getByTestId('public-shelf-in-symposium-1342')).toHaveTextContent('In Symposium');
    // Book 84 does not have a symposium yet -> opens modal prefilled for that book
    fireEvent.click(screen.getByTestId('public-shelf-symposium-btn-84'));

    const modal = await screen.findByTestId('symposium-invite-modal');
    expect(modal).toHaveTextContent('Frankenstein');

    act(() => {
      useAuthStore.setState({ user: null });
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('covers incoming/outgoing pending symposium pact accept/decline/cancel confirmations, error alerts, and username-less share fallback', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');

    // 1. Share button falls back to copying window.location.href when username is missing
    const { rerender } = render(
      <PublicProfileView profile={{ ...mockProfile, username: null }} bookshelves={[]} />
    );
    fireEvent.click(screen.getByTestId('public-profile-share-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);

    // 2. Circle accept / decline / cancel error alerts surface inline error banner
    act(() => {
      vi.spyOn(useFellowshipStore.getState(), 'respondToCircleInvite')
        .mockResolvedValueOnce({ error: new Error('Circle accept error') })
        .mockResolvedValueOnce({ error: new Error('Circle decline error') });
      vi.spyOn(useFellowshipStore.getState(), 'removeFellow').mockResolvedValueOnce({
        error: new Error('Circle cancel error'),
      });
      useAuthStore.setState({
        user: { id: 'visitor-user-2', email: 'visitor@bookarium.test' } as never,
      });
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-in-err',
            requester_id: 'user-scholar-1',
            requester_username: 'jane_austen',
            requester_display_name: 'Jane Austen',
            recipient_id: 'visitor-user-2',
            recipient_username: 'visitor_scholar',
            recipient_display_name: 'Visitor Scholar',
            status: 'pending',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
      });
    });

    rerender(<PublicProfileView profile={mockProfile} bookshelves={[]} />);
    fireEvent.click(screen.getByTestId('public-profile-accept-circle-btn'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Circle accept error'
    );

    fireEvent.click(screen.getByTestId('public-profile-decline-circle-btn'));
    fireEvent.click(screen.getByTestId('confirm-public-profile-action-btn'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Circle decline error'
    );

    act(() => {
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-out-err',
            requester_id: 'visitor-user-2',
            requester_username: 'visitor_scholar',
            requester_display_name: 'Visitor Scholar',
            recipient_id: 'user-scholar-1',
            recipient_username: 'jane_austen',
            recipient_display_name: 'Jane Austen',
            status: 'pending',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
      });
    });
    rerender(<PublicProfileView profile={mockProfile} bookshelves={[]} />);
    fireEvent.click(screen.getByTestId('public-profile-cancel-circle-btn'));
    fireEvent.click(screen.getByTestId('confirm-public-profile-action-btn'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Circle cancel error'
    );

    // 3. Pending incoming & outgoing symposiums on shared shelf and strip (accept, decline, cancel)
    let symRespondSpy!: ReturnType<typeof vi.spyOn>;
    let leaveSymSpy!: ReturnType<typeof vi.spyOn>;
    act(() => {
      symRespondSpy = vi
        .spyOn(useFellowshipStore.getState(), 'respondToSymposiumInvite')
        .mockResolvedValueOnce({ error: new Error('Symposium accept error') })
        .mockResolvedValueOnce({ error: new Error('Symposium decline error') });
      leaveSymSpy = vi
        .spyOn(useFellowshipStore.getState(), 'leaveSymposium')
        .mockResolvedValueOnce({ error: new Error('Symposium leave error') });
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-acc-2',
            requester_id: 'visitor-user-2',
            requester_username: 'visitor_scholar',
            requester_display_name: 'Visitor Scholar',
            recipient_id: 'user-scholar-1',
            recipient_username: 'jane_austen',
            recipient_display_name: 'Jane Austen',
            status: 'accepted',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
        symposiums: [
          {
            id: 'sym-in-1342',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'user-scholar-1',
            host_username: 'jane_austen',
            host_display_name: 'Jane Austen',
            fellow_id: 'visitor-user-2',
            fellow_username: 'visitor_scholar',
            fellow_display_name: 'Visitor Scholar',
            status: 'pending',
            host_chapter: 1,
            host_progress: 0,
            fellow_chapter: 1,
            fellow_progress: 0,
            created_at: '',
            updated_at: '',
          },
          {
            id: 'sym-out-84',
            book_id: 84,
            book_title: 'Frankenstein',
            host_id: 'visitor-user-2',
            host_username: 'visitor_scholar',
            host_display_name: 'Visitor Scholar',
            fellow_id: 'user-scholar-1',
            fellow_username: 'jane_austen',
            fellow_display_name: 'Jane Austen',
            status: 'pending',
            host_chapter: 1,
            host_progress: 0,
            fellow_chapter: 1,
            fellow_progress: 0,
            created_at: '',
            updated_at: '',
          },
        ],
      });
    });

    rerender(
      <PublicProfileView
        profile={mockProfile}
        bookshelves={[
          {
            ...mockBookshelves[0],
            items: [
              ...mockBookshelves[0].items,
              {
                book_id: 84,
                book_title: 'Frankenstein',
                book_authors: ['Mary Shelley'],
              },
            ],
          },
        ]}
      />
    );

    expect(screen.getByTestId('public-shelf-pending-symposium-84')).toHaveTextContent(
      'Pact Pending'
    );
    fireEvent.click(screen.getByTestId('public-shelf-accept-symposium-btn-1342'));
    await waitFor(() => expect(symRespondSpy).toHaveBeenCalledWith('sym-in-1342', 'accept'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Symposium accept error'
    );

    // Trigger decline on incoming symposium via strip Decline button
    const stripCard = screen.getByTestId('public-profile-shared-symposium-1342');
    const declineBtn = Array.from(stripCard.querySelectorAll('button')).find((b) =>
      /decline/i.test(b.textContent || '')
    );
    expect(declineBtn).toBeDefined();
    fireEvent.click(declineBtn!);
    fireEvent.click(screen.getByTestId('confirm-public-profile-action-btn'));
    await waitFor(() => expect(symRespondSpy).toHaveBeenCalledWith('sym-in-1342', 'decline'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Symposium decline error'
    );

    // Trigger cancel on outgoing symposium via strip Cancel Pact button
    fireEvent.click(screen.getByTestId('shared-symposium-cancel-btn-84'));
    fireEvent.click(screen.getByTestId('confirm-public-profile-action-btn'));
    await waitFor(() => expect(leaveSymSpy).toHaveBeenCalledWith('sym-out-84'));
    expect(await screen.findByTestId('public-profile-circle-error')).toHaveTextContent(
      'Symposium leave error'
    );

    act(() => {
      useAuthStore.setState({ user: null });
      useFellowshipStore.getState().clearFellowshipState();
    });
  });
});
