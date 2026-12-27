import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePublicProfileFellowshipActions } from './usePublicProfileFellowshipActions';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import type { PublicScholarProfile } from '@/components/profile/PublicProfileView';

const profile: PublicScholarProfile = {
  id: 'fellow-1',
  display_name: 'Ada Lovelace',
  username: 'ada',
  bio: 'Analytical engine notes',
  is_public: true,
  show_streak: true,
  show_challenge: true,
  show_bookshelves: true,
  created_at: '2025-01-01T00:00:00Z',
};

describe('usePublicProfileFellowshipActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useFellowshipStore.setState({ circles: [], symposiums: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('invites scholar to Reader Circle, opens/closes symposium modal, and formats confirmation copy', async () => {
    const inviteSpy = vi
      .spyOn(useFellowshipStore.getState(), 'inviteFellowByUsername')
      .mockResolvedValue({ error: null });

    const { result } = renderHook(() =>
      usePublicProfileFellowshipActions({
        profile,
        viewerUserId: 'viewer-1',
        isOffline: false,
      })
    );

    expect(result.current.isOtherAuthenticatedScholar).toBe(true);
    await act(async () => {
      await result.current.handleInviteCircle();
    });
    expect(inviteSpy).toHaveBeenCalledWith('ada');
    expect(result.current.isOutgoingPendingCircle).toBe(true);

    act(() => {
      result.current.handleOpenSymposiumForBook({ id: 1342, title: 'Pride and Prejudice' });
    });
    expect(result.current.isSymposiumModalOpen).toBe(true);
    expect(result.current.hasOpenedSymposiumModal).toBe(true);
    expect(result.current.selectedSymposiumBook?.id).toBe(1342);

    act(() => {
      result.current.closeSymposiumModal();
      result.current.setPendingConfirmAction({ type: 'decline-circle', circleId: 'c-1' });
    });
    expect(result.current.isSymposiumModalOpen).toBe(false);
    expect(result.current.confirmModalCopy?.title).toBe('Decline Circle Request');
  });
});
