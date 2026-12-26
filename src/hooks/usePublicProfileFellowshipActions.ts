'use client';

/**
 * @module src/hooks/usePublicProfileFellowshipActions
 * @scope Reader Circle & Literary Symposium action controller for `PublicProfileView` managing `useFellowshipStore` mutations, invite/accept/decline/cancel states, symposium invite modal open/book selection state, and confirmation modal copy/execution.
 * @invariant Call unconditionally before `PublicProfileView`'s `!profile.is_public` early return (Rules of Hooks), disable network mutations when `isOffline` is true, and clear `circleActionError` before each new action.
 * @rationale Separating ~170 lines of Fellowship mutation state from `PublicProfileView` keeps the profile sanctuary layout concise and directly unit-testable.
 * @adr ADR-033, ADR-055, ADR-080
 */

import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import type {
  PublicProfileConfirmAction,
  PublicScholarProfile,
} from '@/components/profile/PublicProfileView';

export interface UsePublicProfileFellowshipActionsOptions {
  profile: PublicScholarProfile;
  viewerUserId: string | null;
  isOffline: boolean;
}

export function usePublicProfileFellowshipActions({
  profile,
  viewerUserId,
  isOffline,
}: UsePublicProfileFellowshipActionsOptions) {
  const [circleSent, setCircleSent] = useState(false);
  const [circleActionError, setCircleActionError] = useState<string | null>(null);
  const [isSubmittingCircleAction, setIsSubmittingCircleAction] = useState(false);
  const [isSymposiumModalOpen, setIsSymposiumModalOpen] = useState(false);
  const [hasOpenedSymposiumModal, setHasOpenedSymposiumModal] = useState(false);
  const [selectedSymposiumBook, setSelectedSymposiumBook] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const [pendingConfirmAction, setPendingConfirmAction] =
    useState<PublicProfileConfirmAction | null>(null);

  const {
    circles,
    symposiums,
    inviteFellowByUsername,
    respondToCircleInvite,
    removeFellow,
    respondToSymposiumInvite,
    leaveSymposium,
  } = useFellowshipStore(
    useShallow((s) => ({
      circles: s.circles,
      symposiums: s.symposiums,
      inviteFellowByUsername: s.inviteFellowByUsername,
      respondToCircleInvite: s.respondToCircleInvite,
      removeFellow: s.removeFellow,
      respondToSymposiumInvite: s.respondToSymposiumInvite,
      leaveSymposium: s.leaveSymposium,
    }))
  );

  const isOtherAuthenticatedScholar = Boolean(
    viewerUserId && viewerUserId !== profile.id && profile.username
  );
  const existingCircle = circles.find(
    (c) =>
      (c.requester_id === profile.id || c.recipient_id === profile.id) &&
      (c.status === 'accepted' || c.status === 'pending')
  );
  const isIncomingPendingCircle = Boolean(
    existingCircle?.status === 'pending' && existingCircle.requester_id === profile.id
  );
  const isOutgoingPendingCircle = Boolean(
    (existingCircle?.status === 'pending' && !isIncomingPendingCircle) || circleSent
  );
  const sharedSymposiums =
    isOtherAuthenticatedScholar && existingCircle?.status === 'accepted'
      ? symposiums.filter((s) => s.host_id === profile.id || s.fellow_id === profile.id)
      : [];

  const handleInviteCircle = async () => {
    if (!profile.username || isOffline || isSubmittingCircleAction) return;
    setCircleActionError(null);
    setIsSubmittingCircleAction(true);
    const res = await inviteFellowByUsername(profile.username);
    setIsSubmittingCircleAction(false);
    if (res.error) {
      setCircleActionError(res.error.message);
    } else {
      setCircleSent(true);
    }
  };

  const handleAcceptCircle = async () => {
    if (!existingCircle || isOffline || isSubmittingCircleAction) return;
    setCircleActionError(null);
    setIsSubmittingCircleAction(true);
    const res = await respondToCircleInvite(existingCircle.id, 'accept');
    setIsSubmittingCircleAction(false);
    if (res.error) {
      setCircleActionError(res.error.message);
    }
  };

  const handleAcceptSymposium = async (sessionId: string) => {
    if (isOffline) return;
    setCircleActionError(null);
    const res = await respondToSymposiumInvite(sessionId, 'accept');
    if (res.error) {
      setCircleActionError(res.error.message);
    }
  };

  const handleOpenSymposiumForBook = (book?: { id: number; title: string }) => {
    setSelectedSymposiumBook(book || null);
    setHasOpenedSymposiumModal(true);
    setIsSymposiumModalOpen(true);
  };

  const closeSymposiumModal = () => {
    setIsSymposiumModalOpen(false);
    setSelectedSymposiumBook(null);
  };

  const confirmModalCopy = (() => {
    if (!pendingConfirmAction) return null;
    const scholarHandle = profile.username ? `@${profile.username}` : 'this scholar';
    switch (pendingConfirmAction.type) {
      case 'decline-circle':
        return {
          title: 'Decline Circle Request',
          heading: `Decline Reader Circle invitation from ${scholarHandle}?`,
          description:
            'This will decline their incoming Reader Circle invitation. They can send a new invitation later.',
          confirmLabel: 'Decline Request',
        };
      case 'cancel-circle':
        return {
          title: 'Cancel Circle Request',
          heading: `Withdraw Reader Circle invitation to ${scholarHandle}?`,
          description: 'This will cancel your pending Reader Circle request to this scholar.',
          confirmLabel: 'Withdraw Request',
        };
      case 'decline-symposium':
        return {
          title: 'Decline Symposium Pact',
          heading: `Decline Symposium pact on “${pendingConfirmAction.bookTitle}”?`,
          description: `This will decline the incoming Literary Symposium invitation from ${scholarHandle}.`,
          confirmLabel: 'Decline Pact',
        };
      case 'cancel-symposium':
        return {
          title: 'Cancel Symposium Pact',
          heading: `Withdraw Symposium pact on “${pendingConfirmAction.bookTitle}”?`,
          description: `This will cancel your pending Literary Symposium invitation sent to ${scholarHandle}.`,
          confirmLabel: 'Withdraw Pact',
        };
    }
  })();

  const handleConfirmPendingAction = async () => {
    if (!pendingConfirmAction) return;
    const action = pendingConfirmAction;
    setPendingConfirmAction(null);
    setCircleActionError(null);
    if (action.type === 'decline-circle') {
      const res = await respondToCircleInvite(action.circleId, 'decline');
      if (res.error) setCircleActionError(res.error.message);
    } else if (action.type === 'cancel-circle') {
      const res = await removeFellow(action.circleId);
      if (res.error) {
        setCircleActionError(res.error.message);
      } else {
        setCircleSent(false);
      }
    } else if (action.type === 'decline-symposium') {
      const res = await respondToSymposiumInvite(action.sessionId, 'decline');
      if (res.error) setCircleActionError(res.error.message);
    } else {
      const res = await leaveSymposium(action.sessionId);
      if (res.error) setCircleActionError(res.error.message);
    }
  };

  return {
    circleActionError,
    isSubmittingCircleAction,
    isSymposiumModalOpen,
    hasOpenedSymposiumModal,
    selectedSymposiumBook,
    pendingConfirmAction,
    setPendingConfirmAction,
    isOtherAuthenticatedScholar,
    existingCircle,
    isIncomingPendingCircle,
    isOutgoingPendingCircle,
    sharedSymposiums,
    handleInviteCircle,
    handleAcceptCircle,
    handleAcceptSymposium,
    handleOpenSymposiumForBook,
    closeSymposiumModal,
    confirmModalCopy,
    handleConfirmPendingAction,
  };
}
