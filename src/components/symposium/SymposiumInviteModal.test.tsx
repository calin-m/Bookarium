import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SymposiumInviteModal } from './SymposiumInviteModal';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';

describe('SymposiumInviteModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useFellowshipStore.getState().clearFellowshipState();
    useAuthStore.setState({
      user: { id: 'u-host', email: 'austen@bookarium.test' } as any,
      profile: { id: 'u-host', username: 'jane_austen', display_name: 'Jane Austen' } as any,
    });
    useBookshelfStore.setState({
      savedBooks: [
        { id: 1342, title: 'Pride and Prejudice', authors: [], formats: {} } as any,
        { id: 84, title: 'Frankenstein', authors: [], formats: {} } as any,
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders quick Reader Circle handle invite when no accepted fellows exist', async () => {
    const inviteSpy = vi
      .spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername')
      .mockResolvedValue({
        error: null,
        circle: {
          id: 'c1',
          requester_id: 'u-host',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u-fellow',
          recipient_username: 'shelley',
          recipient_display_name: 'Mary Shelley',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      });

    render(
      <SymposiumInviteModal
        isOpen={true}
        onClose={vi.fn()}
        bookId={1342}
        bookTitle="Pride and Prejudice"
      />
    );

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    const input = screen.getByLabelText('Scholar handle to invite');
    fireEvent.change(input, { target: { value: '@shelley' } });
    fireEvent.click(screen.getByRole('button', { name: /Invite/i }));

    await waitFor(() => {
      expect(inviteSpy).toHaveBeenCalledWith('@shelley');
      expect(
        screen.getByText(/Reader Circle invitation dispatched to @shelley/i)
      ).toBeInTheDocument();
    });
  });

  it('dispatches a Literary Symposium pact for an accepted fellow scholar', async () => {
    useFellowshipStore.setState({
      circles: [
        {
          id: 'c1',
          requester_id: 'u-host',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u-fellow',
          recipient_username: 'shelley',
          recipient_display_name: 'Mary Shelley',
          status: 'accepted',
          created_at: '',
          updated_at: '',
        },
      ],
    });
    const createSymposiumSpy = vi
      .spyOn(useFellowshipStore.getState(), 'createSymposiumInvite')
      .mockResolvedValue({ error: null });

    render(<SymposiumInviteModal isOpen={true} onClose={vi.fn()} />);

    const volumeSelect = screen.getByLabelText('Select volume for Symposium');
    fireEvent.change(volumeSelect, { target: { value: '84' } });

    fireEvent.click(screen.getByRole('button', { name: /Send Symposium Pact/i }));

    await waitFor(() => {
      expect(createSymposiumSpy).toHaveBeenCalledWith({
        bookId: 84,
        bookTitle: 'Frankenstein',
        fellowId: 'u-fellow',
        fellowUsername: 'shelley',
        fellowDisplayName: 'Mary Shelley',
      });
      expect(
        screen.getByText(/Literary Symposium invitation sent to @shelley for "Frankenstein"/i)
      ).toBeInTheDocument();
    });

    const modalContent = screen.getByTestId('symposium-invite-modal');
    expect(modalContent.innerHTML).not.toContain('border-border/80');
    expect(modalContent.innerHTML).not.toContain('border-primary/20');
    expect(modalContent.innerHTML).not.toContain('border-success/20');
  });

  it('renders preselectedFellow, falls back to #1342 when savedBooks is empty, and surfaces error alerts', async () => {
    useBookshelfStore.setState({ savedBooks: [] });
    const createSymposiumSpy = vi
      .spyOn(useFellowshipStore.getState(), 'createSymposiumInvite')
      .mockResolvedValue({
        error: new Error('Symposium pact already active for this volume.'),
      });

    render(
      <SymposiumInviteModal
        isOpen={true}
        onClose={vi.fn()}
        preselectedFellow={{
          fellowId: 'u-byron',
          username: 'lord_byron',
          displayName: 'Lord Byron',
        }}
      />
    );

    expect(screen.getByText('Pride and Prejudice (#1342)')).toBeInTheDocument();
    expect(screen.getByText('Lord Byron')).toBeInTheDocument();
    expect(screen.getByText('@lord_byron')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Send Symposium Pact/i }));

    await waitFor(() => {
      expect(createSymposiumSpy).toHaveBeenCalledWith({
        bookId: 1342,
        bookTitle: 'Volume #1342',
        fellowId: 'u-byron',
        fellowUsername: 'lord_byron',
        fellowDisplayName: 'Lord Byron',
      });
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Symposium pact already active for this volume.'
      );
    });
  });

  it('clears stale validation and handle inputs when reopened after close', async () => {
    const inviteSpy = vi
      .spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername')
      .mockResolvedValue({
        error: new Error('Scholar handle not found.'),
      });

    const { rerender } = render(
      <SymposiumInviteModal
        isOpen={true}
        onClose={vi.fn()}
        bookId={1342}
        bookTitle="Pride and Prejudice"
      />
    );

    const input = screen.getByLabelText('Scholar handle to invite') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '@stale_user' } });
    fireEvent.click(screen.getByRole('button', { name: /Invite/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Scholar handle not found/i);
    expect(inviteSpy).toHaveBeenCalledTimes(1);

    rerender(
      <SymposiumInviteModal
        isOpen={false}
        onClose={vi.fn()}
        bookId={1342}
        bookTitle="Pride and Prejudice"
      />
    );
    rerender(
      <SymposiumInviteModal
        isOpen={true}
        onClose={vi.fn()}
        bookId={1342}
        bookTitle="Pride and Prejudice"
      />
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect((screen.getByLabelText('Scholar handle to invite') as HTMLInputElement).value).toBe('');
  });

  it('merges suggestedBooks under a Fellow Public Shelves optgroup and blocks duplicate symposium creation', async () => {
    useFellowshipStore.setState({
      circles: [
        {
          id: 'c1',
          requester_id: 'u-host',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u-fellow',
          recipient_username: 'shelley',
          recipient_display_name: 'Mary Shelley',
          status: 'accepted',
          created_at: '',
          updated_at: '',
        },
      ],
      symposiums: [
        {
          id: 'sym-existing',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'u-host',
          host_username: 'jane_austen',
          host_display_name: 'Jane Austen',
          fellow_id: 'u-fellow',
          fellow_username: 'shelley',
          fellow_display_name: 'Mary Shelley',
          status: 'active',
          host_chapter: 0,
          host_progress: 10,
          fellow_chapter: 0,
          fellow_progress: 10,
          created_at: '',
          updated_at: '',
        },
      ],
    });
    const createSymposiumSpy = vi
      .spyOn(useFellowshipStore.getState(), 'createSymposiumInvite')
      .mockResolvedValue({ error: null });

    render(
      <SymposiumInviteModal
        isOpen={true}
        onClose={vi.fn()}
        preselectedFellow={{
          fellowId: 'u-fellow',
          username: 'shelley',
          displayName: 'Mary Shelley',
        }}
        suggestedBooks={[
          { id: 1342, title: 'Pride and Prejudice' },
          { id: 11, title: "Alice's Adventures in Wonderland" },
        ]}
      />
    );

    // Book 1342 defaults as first saved book and shows duplicate notice & disabled Send CTA
    expect(screen.getByTestId('symposium-existing-pact-notice')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Symposium Pact/i })).toBeDisabled();

    // Switch to the fellow's public shelf book (#11) -> Send CTA becomes enabled with resolved title
    const volumeSelect = screen.getByLabelText('Select volume for Symposium');
    expect(volumeSelect.querySelector('optgroup[label="Your Saved Books"]')).toBeInTheDocument();
    expect(volumeSelect.querySelector('optgroup[label="Fellow\'s Public Shelves"]')).toBeInTheDocument();
    fireEvent.change(volumeSelect, { target: { value: '11' } });

    expect(screen.queryByTestId('symposium-existing-pact-notice')).toBeNull();
    const sendBtn = screen.getByRole('button', { name: /Send Symposium Pact/i });
    expect(sendBtn).not.toBeDisabled();
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(createSymposiumSpy).toHaveBeenCalledWith({
        bookId: 11,
        bookTitle: "Alice's Adventures in Wonderland",
        fellowId: 'u-fellow',
        fellowUsername: 'shelley',
        fellowDisplayName: 'Mary Shelley',
      });
    });
  });
});

