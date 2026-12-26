import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PublicProfileHeaderCard } from './PublicProfileHeaderCard';
import type { PublicScholarProfile } from '@/components/profile/PublicProfileView';

const profile: PublicScholarProfile = {
  id: 'scholar-1',
  display_name: 'Ada Lovelace',
  username: 'ada',
  bio: 'That brain of mine is something more than merely mortal.',
  bio_book_id: 1342,
  bio_book_title: 'Pride and Prejudice',
  bio_book_author: 'Jane Austen',
  is_public: true,
  show_streak: true,
  show_challenge: true,
  show_bookshelves: true,
  created_at: '2025-01-01T00:00:00Z',
};

describe('PublicProfileHeaderCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders identity, invite & share actions, error alert, and bio read link', () => {
    const onInviteCircle = vi.fn();
    const onShare = vi.fn();

    render(
      <PublicProfileHeaderCard
        profile={profile}
        displayName="Ada Lovelace"
        handle="@ada"
        initials="AL"
        memberSince="January 2025"
        isOffline={false}
        isBookOffline={() => true}
        isOtherAuthenticatedScholar={true}
        isIncomingPendingCircle={false}
        isOutgoingPendingCircle={false}
        isSubmittingCircleAction={false}
        circleActionError="Network error"
        onOpenSymposiumForBook={vi.fn()}
        onAcceptCircle={vi.fn()}
        onInviteCircle={onInviteCircle}
        onRequestConfirmAction={vi.fn()}
        onShare={onShare}
        renderBookSymposiumControl={() => null}
      />
    );

    expect(screen.getByRole('heading', { name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(screen.getByTestId('public-profile-circle-error')).toHaveTextContent('Network error');
    expect(screen.getByTestId('public-bio-read-link')).toHaveAttribute('href', '/read/1342');

    fireEvent.click(screen.getByTestId('public-profile-invite-circle-btn'));
    expect(onInviteCircle).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('public-profile-share-btn'));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('disables bio reading link when offline and book is not cached', () => {
    render(
      <PublicProfileHeaderCard
        profile={profile}
        displayName="Ada Lovelace"
        handle="@ada"
        initials="AL"
        memberSince="January 2025"
        isOffline={true}
        isBookOffline={() => false}
        isOtherAuthenticatedScholar={false}
        isIncomingPendingCircle={false}
        isOutgoingPendingCircle={false}
        isSubmittingCircleAction={false}
        circleActionError={null}
        onOpenSymposiumForBook={vi.fn()}
        onAcceptCircle={vi.fn()}
        onInviteCircle={vi.fn()}
        onRequestConfirmAction={vi.fn()}
        onShare={vi.fn()}
        renderBookSymposiumControl={() => null}
      />
    );

    expect(screen.getByTestId('public-bio-read-disabled')).toBeDisabled();
  });
});
