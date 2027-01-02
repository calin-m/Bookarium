import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AccountSymposiumSection } from './AccountSymposiumSection';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useAuthStore } from '@/stores/useAuthStore';

let mockAccountOfflineIds: number[] = [];
vi.mock('@/hooks/useOfflineBooks', () => ({
  useOfflineBooks: () => ({
    offlineBookIds: mockAccountOfflineIds,
    isBookOffline: (id: number) => mockAccountOfflineIds.includes(id),
  }),
}));

describe('AccountSymposiumSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountOfflineIds = [];
    useFellowshipStore.getState().clearFellowshipState();
    useAuthStore.setState({
      user: { id: 'u1', email: 'austen@bookarium.test' } as any,
      profile: { id: 'u1', username: 'jane_austen', display_name: 'Jane Austen' } as any,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders un-tabbed Active Symposiums, Reader Circle, and conditional Pending Invitations simultaneously', async () => {
    useFellowshipStore.setState({
      circles: [
        {
          id: 'c-accepted',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u2',
          recipient_username: 'bronte',
          recipient_display_name: 'Charlotte Brontë',
          status: 'accepted',
          created_at: '',
          updated_at: '',
        },
        {
          id: 'c-pending',
          requester_id: 'u3',
          requester_username: 'shelley',
          requester_display_name: 'Mary Shelley',
          recipient_id: 'u1',
          recipient_username: 'jane_austen',
          recipient_display_name: 'Jane Austen',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      ],
      symposiums: [
        {
          id: 's-active',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'u1',
          host_username: 'jane_austen',
          host_display_name: 'Jane Austen',
          fellow_id: 'u2',
          fellow_username: 'bronte',
          fellow_display_name: 'Charlotte Brontë',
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

    render(<AccountSymposiumSection userId="u1" />);

    const section = screen.getByTestId('account-symposium-section');
    expect(section.innerHTML).not.toContain('border-border/60');
    expect(section.innerHTML).not.toContain('border-primary/20');
    expect(section.querySelector('.xl\\:grid-cols-12')).toBeNull();
    expect(section.querySelector('.md\\:grid-cols-2')).toBeNull();
    expect(section.querySelector('.sm\\:grid-cols-2')).toBeNull();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();

    // Symposium Pacts visible
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('35%')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('Charlotte Brontë (Sec. 5)')).toBeInTheDocument();

    // Reader Circle visible simultaneously
    expect(screen.getByText('Charlotte Brontë')).toBeInTheDocument();
    expect(screen.getByText('@bronte')).toBeInTheDocument();

    // Conditional Pending Invitations card visible with amber badge
    expect(screen.getByTestId('symposium-pending-badge')).toHaveTextContent('1');
    expect(screen.getByText(/Mary Shelley \(@shelley\)/i)).toBeInTheDocument();
    const respondCircleSpy = vi.spyOn(useFellowshipStore.getState(), 'respondToCircleInvite');
    fireEvent.click(screen.getByRole('button', { name: /Accept Fellow/i }));

    await waitFor(() => {
      expect(useFellowshipStore.getState().getAcceptedFellows('u1')).toHaveLength(2);
    });
    await act(async () => {
      await respondCircleSpy.mock.results[0]?.value;
    });
  });

  it('hides the Invitations card when pendingCount is 0 and renders clean empty states for symposiums and circle', () => {
    render(<AccountSymposiumSection userId="u1" />);

    expect(screen.getByText('No Active Literary Symposiums')).toBeInTheDocument();
    expect(screen.getByText(/No connected Fellow Scholars yet/i)).toBeInTheDocument();
    expect(screen.queryByTestId('symposium-pending-badge')).not.toBeInTheDocument();
    expect(screen.queryByText(/Pending Invitations/i)).not.toBeInTheDocument();
  });

  it('handles fellow invitation form submission with error and success banners', async () => {
    render(<AccountSymposiumSection userId="u1" />);

    const input = screen.getByLabelText(/Invite Fellow Scholar/i);
    const submitBtn = screen.getByRole('button', { name: /Send Circle Invitation/i });

    // Empty input submission does nothing
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(submitBtn);
    expect(screen.queryByText(/Fellowship invitation sent/i)).not.toBeInTheDocument();

    // Mock inviteFellowByUsername failure & success via spy so store action is restored automatically
    const inviteSpy = vi
      .spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername')
      .mockResolvedValueOnce({
        error: new Error('Scholar handle not found.'),
      })
      .mockResolvedValueOnce({
        error: null,
        circle: {
          id: 'c-new',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u9',
          recipient_username: 'woolf',
          recipient_display_name: 'Virginia Woolf',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      });

    fireEvent.change(input, { target: { value: 'unknown_scholar' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Scholar handle not found.')).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: 'woolf' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Fellowship invitation sent to @woolf\./i)).toBeInTheDocument();
    });
    expect(inviteSpy).toHaveBeenCalledTimes(2);
  });

  it('allows declining an incoming circle invitation', async () => {
    useFellowshipStore.setState({
      circles: [
        {
          id: 'c-decline',
          requester_id: 'u4',
          requester_username: 'dickens',
          requester_display_name: 'Charles Dickens',
          recipient_id: 'u1',
          recipient_username: 'jane_austen',
          recipient_display_name: 'Jane Austen',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      ],
    });

    render(<AccountSymposiumSection userId="u1" />);

    expect(screen.getByText(/Charles Dickens \(@dickens\)/i)).toBeInTheDocument();

    const declineBtn = screen.getByRole('button', { name: /^Decline$/i });
    fireEvent.click(declineBtn);

    // Confirmation modal opens first
    expect(screen.getByTestId('fellowship-confirm-dialog')).toBeInTheDocument();
    expect(
      screen.getByText(/Decline Reader Circle invitation from Charles Dickens \(@dickens\)\?/i)
    ).toBeInTheDocument();

    // Cancel keeps invitation intact
    fireEvent.click(screen.getByTestId('cancel-fellowship-action-btn'));
    expect(screen.queryByTestId('fellowship-confirm-dialog')).not.toBeInTheDocument();
    expect(useFellowshipStore.getState().circles.find((c) => c.id === 'c-decline')).toBeDefined();

    // Re-open and confirm decline
    const respondCircleSpy = vi.spyOn(useFellowshipStore.getState(), 'respondToCircleInvite');
    fireEvent.click(declineBtn);
    fireEvent.click(screen.getByTestId('confirm-fellowship-action-btn'));

    await waitFor(() => {
      expect(useFellowshipStore.getState().circles.find((c) => c.id === 'c-decline')).toBeUndefined();
    });
    await act(async () => {
      await respondCircleSpy.mock.results[0]?.value;
    });
  });

  it('renders completed companion symposium cards, opens New Symposium Pact modal, and handles leaving a symposium with confirmation', async () => {
    const leaveSpy = vi
      .spyOn(useFellowshipStore.getState(), 'leaveSymposium')
      .mockResolvedValue({ error: null });
    useFellowshipStore.setState({
      symposiums: [
        {
          id: 's-completed-fellow',
          book_id: 84,
          book_title: '',
          host_id: 'u2',
          host_username: 'shelley',
          host_display_name: '',
          fellow_id: 'u1',
          fellow_username: 'jane_austen',
          fellow_display_name: 'Jane Austen',
          status: 'completed',
          host_chapter: 9,
          host_progress: 100,
          fellow_chapter: 9,
          fellow_progress: 100,
          created_at: '',
          updated_at: '',
        },
      ],
    });

    render(<AccountSymposiumSection userId="u1" />);

    expect(screen.getByText('Completed Pact')).toBeInTheDocument();
    expect(screen.getByText('Volume #84')).toBeInTheDocument();
    expect(screen.getByText('@shelley (Sec. 10)')).toBeInTheDocument();

    // Open New Symposium Pact modal and close it
    fireEvent.click(screen.getByRole('button', { name: /New Symposium Pact/i }));
    const closeModalBtn = await screen.findByRole('button', {
      name: /^Close$/i,
    });
    fireEvent.click(closeModalBtn);

    // Leave symposium -> opens confirmation modal, cancels, then confirms
    fireEvent.click(screen.getByRole('button', { name: /Leave Symposium/i }));
    expect(screen.getByTestId('fellowship-confirm-dialog')).toBeInTheDocument();
    expect(screen.getByText(/Leave the Symposium on “Volume #84”\?/i)).toBeInTheDocument();
    expect(leaveSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('cancel-fellowship-action-btn'));
    expect(screen.queryByTestId('fellowship-confirm-dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Leave Symposium/i }));
    fireEvent.click(screen.getByTestId('confirm-fellowship-action-btn'));
    expect(leaveSpy).toHaveBeenCalledWith('s-completed-fellow');
  });

  it('supports Reader Circle fellow Symposium launch, fellow removal with confirmation, and all pending invitation actions', async () => {
    const removeFellowSpy = vi
      .spyOn(useFellowshipStore.getState(), 'removeFellow')
      .mockResolvedValue({ error: null });
    const respondSymposiumSpy = vi
      .spyOn(useFellowshipStore.getState(), 'respondToSymposiumInvite')
      .mockResolvedValue({ error: null });
    const leaveSymposiumSpy = vi
      .spyOn(useFellowshipStore.getState(), 'leaveSymposium')
      .mockResolvedValue({ error: null });

    useFellowshipStore.setState({
      circles: [
        {
          id: 'c-accepted-fellow',
          requester_id: 'u2',
          requester_username: 'bronte',
          requester_display_name: 'Charlotte Brontë',
          recipient_id: 'u1',
          recipient_username: 'jane_austen',
          recipient_display_name: 'Jane Austen',
          status: 'accepted',
          created_at: '',
          updated_at: '',
        },
        {
          id: 'c-outgoing',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u5',
          recipient_username: 'melville',
          recipient_display_name: 'Herman Melville',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      ],
      symposiums: [
        {
          id: 'sym-incoming',
          book_id: 2701,
          book_title: '',
          host_id: 'u2',
          host_username: 'bronte',
          host_display_name: 'Charlotte Brontë',
          fellow_id: 'u1',
          fellow_username: 'jane_austen',
          fellow_display_name: 'Jane Austen',
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        },
        {
          id: 'sym-outgoing',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'u1',
          host_username: 'jane_austen',
          host_display_name: 'Jane Austen',
          fellow_id: 'u2',
          fellow_username: 'bronte',
          fellow_display_name: 'Charlotte Brontë',
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        },
      ],
    });

    render(<AccountSymposiumSection userId="u1" />);

    // Trigger Symposium button + Remove button directly in Reader Circle column
    fireEvent.click(screen.getByRole('button', { name: /^Symposium$/i }));
    expect(await screen.findByTestId('symposium-invite-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Remove @bronte from Reader Circle/i }));
    expect(screen.getByTestId('fellowship-confirm-dialog')).toBeInTheDocument();
    expect(
      screen.getByText(/Remove Charlotte Brontë \(@bronte\) from your Reader Circle\?/i)
    ).toBeInTheDocument();
    expect(removeFellowSpy).not.toHaveBeenCalled();

    // Confirm fellow removal
    fireEvent.click(screen.getByTestId('confirm-fellowship-action-btn'));
    expect(removeFellowSpy).toHaveBeenCalledWith('c-accepted-fellow');

    // Pending Invitations panel rendered simultaneously above card
    expect(screen.getByText('Sent Circle Request')).toBeInTheDocument();
    expect(screen.getByText('Incoming Symposium Pact')).toBeInTheDocument();
    expect(screen.getByText('Volume #2701')).toBeInTheDocument();
    expect(screen.getByText('Sent Symposium Pact')).toBeInTheDocument();

    // Cancel outgoing circle request -> confirm in modal
    fireEvent.click(screen.getByRole('button', { name: /Cancel Request/i }));
    expect(
      screen.getByText(/Withdraw Reader Circle invitation to Herman Melville \(@melville\)\?/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-fellowship-action-btn'));
    expect(removeFellowSpy).toHaveBeenCalledWith('c-outgoing');

    // Accept and Decline incoming symposium pact
    fireEvent.click(screen.getByRole('button', { name: /Accept Pact/i }));
    expect(respondSymposiumSpy).toHaveBeenCalledWith('sym-incoming', 'accept');

    fireEvent.click(screen.getByRole('button', { name: /^Decline$/i }));
    expect(screen.getByText(/Decline Symposium pact on “Volume #2701”\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-fellowship-action-btn'));
    expect(respondSymposiumSpy).toHaveBeenCalledWith('sym-incoming', 'decline');

    // Cancel outgoing symposium pact -> confirm in modal
    fireEvent.click(screen.getByRole('button', { name: /Cancel Pact/i }));
    expect(
      screen.getByText(/Withdraw Symposium pact on “Pride and Prejudice”\?/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-fellowship-action-btn'));
    expect(leaveSymposiumSpy).toHaveBeenCalledWith('sym-outgoing');

    expect(screen.getByText('No Active Literary Symposiums')).toBeInTheDocument();
  });

  it('disables live invitation controls and enforces offline parity for uncached symposiums when offline', () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

    // 1342 is not downloaded, 84 is downloaded
    mockAccountOfflineIds = [84];

    useFellowshipStore.setState({
      symposiums: [
        {
          id: 's-uncached',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'u1',
          host_username: 'jane_austen',
          host_display_name: 'Jane Austen',
          fellow_id: 'u2',
          fellow_username: 'bronte',
          fellow_display_name: 'Charlotte Brontë',
          status: 'active',
          host_chapter: 1,
          host_progress: 10,
          fellow_chapter: 1,
          fellow_progress: 15,
          created_at: '',
          updated_at: '',
        },
        {
          id: 's-cached',
          book_id: 84,
          book_title: 'Frankenstein',
          host_id: 'u1',
          host_username: 'jane_austen',
          host_display_name: 'Jane Austen',
          fellow_id: 'u3',
          fellow_username: 'shelley',
          fellow_display_name: 'Mary Shelley',
          status: 'active',
          host_chapter: 2,
          host_progress: 25,
          fellow_chapter: 2,
          fellow_progress: 30,
          created_at: '',
          updated_at: '',
        },
        {
          id: 'sym-incoming-offline',
          book_id: 2701,
          book_title: 'Moby Dick',
          host_id: 'u4',
          host_username: 'melville',
          host_display_name: 'Herman Melville',
          fellow_id: 'u1',
          fellow_username: 'jane_austen',
          fellow_display_name: 'Jane Austen',
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        },
        {
          id: 'sym-outgoing-offline',
          book_id: 11,
          book_title: "Alice's Adventures in Wonderland",
          host_id: 'u1',
          host_username: 'jane_austen',
          host_display_name: 'Jane Austen',
          fellow_id: 'u5',
          fellow_username: 'carroll',
          fellow_display_name: 'Lewis Carroll',
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        },
      ],
      circles: [
        {
          id: 'c-active-offline',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u2',
          recipient_username: 'bronte',
          recipient_display_name: 'Charlotte Brontë',
          status: 'accepted',
          created_at: '',
          updated_at: '',
        },
        {
          id: 'c-incoming-offline',
          requester_id: 'u3',
          requester_username: 'shelley',
          requester_display_name: 'Mary Shelley',
          recipient_id: 'u1',
          recipient_username: 'jane_austen',
          recipient_display_name: 'Jane Austen',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
        {
          id: 'c-outgoing-offline',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u4',
          recipient_username: 'melville',
          recipient_display_name: 'Herman Melville',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      ],
    });

    try {
      render(<AccountSymposiumSection userId="u1" />);

      // Active Symposiums sub-tab checks
      expect(screen.getByRole('button', { name: /New Symposium Pact/i })).toBeDisabled();

      // Uncached symposium (1342) shows Not Downloaded badge & disabled Unavailable Offline button
      expect(screen.getByTestId('symposium-offline-badge-1342')).toHaveTextContent('Not Downloaded');
      expect(screen.getByTestId('symposium-read-disabled-1342')).toBeDisabled();
      expect(screen.getByTestId('symposium-read-disabled-1342')).toHaveTextContent('Unavailable Offline');

      // Cached symposium (84) does NOT show Not Downloaded badge and has active Read link
      expect(screen.queryByTestId('symposium-offline-badge-84')).toBeNull();
      expect(screen.getByRole('link', { name: /^Read$/i })).toHaveAttribute('href', '/read/84');

      // Leave symposium -> wait for buttons
      const leaveButtons = screen.getAllByRole('button', { name: /Leave Symposium/i });
      leaveButtons.forEach((btn) => expect(btn).toBeDisabled());

      // Reader Circle checks
      expect(screen.getByLabelText(/Invite Fellow Scholar/i)).toBeDisabled();
      expect(screen.getByRole('button', { name: /Send Circle Invitation/i })).toBeDisabled();
      expect(screen.getByTestId('circle-invite-offline-hint')).toHaveTextContent(
        /Inviting Fellow Scholars requires an internet connection/i
      );
      expect(screen.getByRole('button', { name: /^Symposium$/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Remove @bronte from Reader Circle/i })).toBeDisabled();

      // Invitations checks
      expect(screen.getByRole('button', { name: /Accept Fellow/i })).toBeDisabled();
      const declineButtons = screen.getAllByRole('button', { name: /^Decline$/i });
      expect(declineButtons).toHaveLength(2);
      declineButtons.forEach((btn) => expect(btn).toBeDisabled());
      expect(screen.getByRole('button', { name: /Cancel Request/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Accept Pact/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Cancel Pact/i })).toBeDisabled();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    }
  });

  it('renders Pending Invitations card when only outgoing sent invitations exist (0 incoming)', () => {
    useFellowshipStore.setState({
      circles: [
        {
          id: 'c-sent-only',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u9',
          recipient_username: 'dickens',
          recipient_display_name: 'Charles Dickens',
          recipient_is_public: true,
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      ],
      symposiums: [],
    });

    render(<AccountSymposiumSection userId="u1" />);

    expect(screen.getByText('Pending Invitations')).toBeInTheDocument();
    expect(screen.getByTestId('symposium-pending-badge')).toHaveTextContent('1');
    expect(screen.getByText('Sent Circle Request')).toBeInTheDocument();
    const scholarLink = screen.getByRole('link', { name: /Charles Dickens \(@dickens\)/i });
    expect(scholarLink).toHaveAttribute('href', '/u/dickens');
    expect(screen.getByRole('button', { name: /Cancel Request/i })).toBeInTheDocument();
  });

  it('invites a scholar directly from the Scholar Directory and surfaces error or success feedback', async () => {
    const inviteSpy = vi
      .spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername')
      .mockResolvedValueOnce({
        error: null,
        circle: {
          id: 'c-dir-1',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u8',
          recipient_username: 'homer',
          recipient_display_name: 'Homer',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      })
      .mockResolvedValueOnce({ error: new Error('Invite cooldown active') });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          scholars: [
            {
              username: 'homer',
              displayName: 'Homer',
              bioBookTitle: null,
              bioBookId: null,
              publicShelfCount: 1,
              pinnedAccoladeIds: [],
            },
          ],
          hasMore: false,
        }),
      })
    );

    try {
      const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <AccountSymposiumSection userId="u1" />
        </QueryClientProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: /Browse Scholar Directory/i }));
      const homerCard = await screen.findByTestId('directory-scholar-card-homer');
      const inviteBtn = within(homerCard).getByRole('button', { name: /^Invite$/i });
      await act(async () => {
        fireEvent.click(inviteBtn);
      });
      expect(inviteSpy).toHaveBeenCalledWith('homer');
      expect(await screen.findByText(/Fellowship invitation sent to @homer/i)).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(inviteBtn);
      });
      expect(await screen.findByText('Invite cooldown active')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      inviteSpy.mockRestore();
    }
  });
});

