import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReaderCircleSubTab } from './ReaderCircleSubTab';

describe('ReaderCircleSubTab', () => {
  it('submits scholar invitation handle and triggers symposium and circle removal callbacks', () => {
    const onInviteHandleChange = vi.fn();
    const onInviteSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onOpenSymposiumWithFellow = vi.fn();
    const onRequestRemoveFellow = vi.fn();

    render(
      <ReaderCircleSubTab
        acceptedFellows={[
          {
            circleId: 'circle-1',
            fellowId: 'user-2',
            username: 'shelley',
            displayName: 'Mary Shelley',
          },
        ]}
        isOffline={false}
        inviteHandle="@byron"
        onInviteHandleChange={onInviteHandleChange}
        isInviting={false}
        inviteError={null}
        inviteSuccess={null}
        onInviteSubmit={onInviteSubmit}
        onOpenSymposiumWithFellow={onOpenSymposiumWithFellow}
        onRequestRemoveFellow={onRequestRemoveFellow}
      />
    );

    fireEvent.change(
      screen.getByLabelText(/Invite Fellow Scholar by @username Handle/i),
      {
        target: { value: '@keats' },
      }
    );
    expect(onInviteHandleChange).toHaveBeenCalledWith('@keats');

    fireEvent.click(
      screen.getByRole('button', { name: /Send Circle Invitation/i })
    );
    expect(onInviteSubmit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Symposium/i }));
    expect(onOpenSymposiumWithFellow).toHaveBeenCalledWith({
      fellowId: 'user-2',
      username: 'shelley',
      displayName: 'Mary Shelley',
    });

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Remove @shelley from Reader Circle',
      })
    );
    expect(onRequestRemoveFellow).toHaveBeenCalledWith({
      circleId: 'circle-1',
      fellowLabel: 'Mary Shelley (@shelley)',
    });
    // Guidance accurately reflects invite_scholar_by_username & reader_circles RLS
    expect(
      screen.getByText(
        /Your sanctuary can remain Private to send invitations, but your companion's sanctuary must be set to Public Scholar Profile to be found by @username\./i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        /Works even if your or your companion's sanctuary is set to Private Sanctuary\./i
      )
    ).not.toBeInTheDocument();
    // Private fellow defaults to non-clickable span text (zero broken 404 link)
    expect(screen.queryByRole('link', { name: 'Mary Shelley' })).not.toBeInTheDocument();
  });

  it('links fellow name to /u/[username] strictly when isPublic is true', () => {
    render(
      <ReaderCircleSubTab
        acceptedFellows={[
          {
            circleId: 'circle-pub',
            fellowId: 'user-pub',
            username: 'bronte',
            displayName: 'Charlotte Brontë',
            isPublic: true,
          },
          {
            circleId: 'circle-priv',
            fellowId: 'user-priv',
            username: 'secret_reader',
            displayName: 'Secret Reader',
            isPublic: false,
          },
        ]}
        isOffline={false}
        inviteHandle=""
        onInviteHandleChange={vi.fn()}
        isInviting={false}
        inviteError={null}
        inviteSuccess={null}
        onInviteSubmit={vi.fn()}
        onOpenSymposiumWithFellow={vi.fn()}
        onRequestRemoveFellow={vi.fn()}
      />
    );

    expect(screen.getByRole('link', { name: 'Charlotte Brontë' })).toHaveAttribute(
      'href',
      '/u/bronte'
    );
    expect(screen.getByText('Secret Reader').tagName).toBe('SPAN');
    expect(screen.queryByRole('link', { name: 'Secret Reader' })).not.toBeInTheDocument();
  });

  it('renders Share Your Sanctuary Link callout only when owner sanctuary is public with a handle', () => {
    const { rerender } = render(
      <ReaderCircleSubTab
        acceptedFellows={[]}
        ownerUsername="jane_austen"
        ownerIsPublic={false}
        isOffline={false}
        inviteHandle=""
        onInviteHandleChange={vi.fn()}
        isInviting={false}
        inviteError={null}
        inviteSuccess={null}
        onInviteSubmit={vi.fn()}
        onOpenSymposiumWithFellow={vi.fn()}
        onRequestRemoveFellow={vi.fn()}
      />
    );
    expect(screen.queryByTestId('share-sanctuary-callout')).not.toBeInTheDocument();

    rerender(
      <ReaderCircleSubTab
        acceptedFellows={[]}
        ownerUsername="jane_austen"
        ownerIsPublic={true}
        isOffline={false}
        inviteHandle=""
        onInviteHandleChange={vi.fn()}
        isInviting={false}
        inviteError={null}
        inviteSuccess={null}
        onInviteSubmit={vi.fn()}
        onOpenSymposiumWithFellow={vi.fn()}
        onRequestRemoveFellow={vi.fn()}
      />
    );
    expect(screen.getByTestId('share-sanctuary-callout')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy \/u\/@jane_austen/i })).toBeInTheDocument();
  });
});
