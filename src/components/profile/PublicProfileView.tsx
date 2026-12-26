'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Check, Clock, Handshake } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { PrivateProfileNotice } from '@/components/profile/PrivateProfileNotice';
import { PinnedAccoladesShelf, type PinnedBookplateItem } from '@/components/profile/PinnedAccoladesShelf';
import { PublicProfileHeaderCard } from '@/components/profile/PublicProfileHeaderCard';
import { PublicProfileSymposiumsSection } from '@/components/profile/PublicProfileSymposiumsSection';
import { PublicProfileTelemetrySection } from '@/components/profile/PublicProfileTelemetrySection';
import { PublicProfileBookshelvesSection } from '@/components/profile/PublicProfileBookshelvesSection';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePublicProfileFellowshipActions } from '@/hooks/usePublicProfileFellowshipActions';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import {
  buildProfileCardStatPills,
  resolveScholarInitials,
} from '@/lib/profile-card-export';

const SymposiumInviteModal = dynamic(
  () => import('@/components/symposium/SymposiumInviteModal').then((mod) => mod.SymposiumInviteModal),
  { ssr: false }
);

const ProfileShareModal = dynamic(
  () => import('@/components/profile/ProfileShareModal').then((mod) => mod.ProfileShareModal),
  { ssr: false }
);

export interface PublicScholarProfile {
  id: string;
  display_name: string | null;
  username: string | null;
  bio: string | null;
  bio_book_id?: number | null;
  bio_book_title?: string | null;
  bio_book_author?: string | null;
  is_public: boolean;
  show_streak: boolean;
  show_challenge: boolean;
  show_bookshelves: boolean;
  show_saved_books?: boolean;
  show_custom_shelves?: boolean;
  created_at: string;
}

export interface PublicReadingHabits {
  current_streak: number;
  longest_streak: number;
  active_days: number;
  annual_goal: number;
  completed_books_count: number;
}

export interface PublicBookshelfItem {
  book_id: number;
  book_title: string;
  book_authors: string[];
  cover_url?: string;
}

export interface PublicBookshelfWithItems {
  id: string;
  name: string;
  description?: string | null;
  items: PublicBookshelfItem[];
}

export interface PublicProfileViewProps {
  profile: PublicScholarProfile;
  pinnedAccolades?: PinnedBookplateItem[];
  habits?: PublicReadingHabits | null;
  bookshelves?: PublicBookshelfWithItems[];
}

export type PublicProfileConfirmAction =
  | { type: 'decline-circle'; circleId: string }
  | { type: 'cancel-circle'; circleId: string }
  | { type: 'decline-symposium'; sessionId: string; bookTitle: string }
  | { type: 'cancel-symposium'; sessionId: string; bookTitle: string };

export const PublicProfileView: React.FC<PublicProfileViewProps> = ({
  profile,
  pinnedAccolades = [],
  habits = null,
  bookshelves = [],
}) => {
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  const user = useAuthStore((s) => s.user);
  const { isOffline } = useNetworkStatus();
  const { isBookOffline } = useOfflineBooks();
  const {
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
  } = usePublicProfileFellowshipActions({
    profile,
    viewerUserId: user?.id ?? null,
    isOffline,
  });

  // Strict Opt-In Protection: If not public, render classical Private Sanctuary
  if (!profile.is_public) {
    return <PrivateProfileNotice username={profile.username || undefined} />;
  }

  // Safe zero-PII display name resolution (never display an email)
  const displayName = profile.display_name?.trim() || (profile.username ? `@${profile.username}` : 'Bookarium Scholar');
  const handle = profile.username ? `@${profile.username}` : null;

  // Format member-since date
  const memberSince = (() => {
    try {
      const date = new Date(profile.created_at);
      return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    } catch {
      return 'Ancient Scholar';
    }
  })();

  // Generate Monogram Initials
  const initials = resolveScholarInitials(profile.display_name, profile.username);

  const hasValidBioBook =
    typeof profile.bio_book_id === 'number' &&
    Number.isInteger(profile.bio_book_id) &&
    profile.bio_book_id > 0;
  const resolvedBioBookTitle = hasValidBioBook
    ? profile.bio_book_title?.trim() || `Volume #${profile.bio_book_id}`
    : null;
  const resolvedBioBookAuthor = hasValidBioBook ? profile.bio_book_author?.trim() || null : null;

  const profileCardStatsPills = buildProfileCardStatPills({
    showStreak: Boolean(profile.show_streak),
    showChallenge: Boolean(profile.show_challenge),
    showBookshelves: Boolean(profile.show_bookshelves),
    currentStreak: habits?.current_streak ?? null,
    annualGoal: habits?.annual_goal ?? null,
    completedBooksCount: habits?.completed_books_count ?? null,
    pinnedAccoladesCount: pinnedAccolades.length,
    publicShelvesCount: bookshelves.length,
  });

  const handleShare = () => {
    if (profile.username?.trim()) {
      setIsShareModalOpen(true);
      return;
    }
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(window.location.href);
  };

  const suggestedShelfBooks: Array<{ id: number; title: string }> = [];
  const seenSuggestedBookIds = new Set<number>();
  if (hasValidBioBook && profile.bio_book_id && resolvedBioBookTitle) {
    seenSuggestedBookIds.add(profile.bio_book_id);
    suggestedShelfBooks.push({ id: profile.bio_book_id, title: resolvedBioBookTitle });
  }
  for (const shelf of bookshelves) {
    for (const item of shelf.items) {
      if (!seenSuggestedBookIds.has(item.book_id)) {
        seenSuggestedBookIds.add(item.book_id);
        suggestedShelfBooks.push({ id: item.book_id, title: item.book_title });
      }
    }
  }

  const renderBookSymposiumControl = (
    bookId: number,
    bookTitle: string,
    testIdPrefix: string
  ) => {
    if (!isOtherAuthenticatedScholar || existingCircle?.status !== 'accepted') {
      return null;
    }
    const matchingSym = sharedSymposiums.find((s) => s.book_id === bookId);
    if (matchingSym?.status === 'active' || matchingSym?.status === 'completed') {
      return (
        <span
          data-testid={`${testIdPrefix}-in-symposium-${bookId}`}
          className="inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg text-[11px] font-mono font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 sepia:text-amber-300 border border-amber-500/30 shrink-0"
        >
          <Handshake className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>In Symposium</span>
        </span>
      );
    }
    if (matchingSym?.status === 'pending') {
      const isIncomingSym = matchingSym.host_id === profile.id;
      if (isIncomingSym) {
        return (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isOffline}
            onClick={() => void handleAcceptSymposium(matchingSym.id)}
            data-testid={`${testIdPrefix}-accept-symposium-btn-${bookId}`}
            className="font-mono text-xs shrink-0"
          >
            <Check className="w-3 h-3 mr-1" />
            <span>Accept Pact</span>
          </Button>
        );
      }
      return (
        <span
          data-testid={`${testIdPrefix}-pending-symposium-${bookId}`}
          className="inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg text-[11px] font-mono font-bold bg-muted text-muted-foreground border border-border shrink-0"
        >
          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Pact Pending</span>
        </span>
      );
    }
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isOffline}
        onClick={() => handleOpenSymposiumForBook({ id: bookId, title: bookTitle })}
        data-testid={`${testIdPrefix}-symposium-btn-${bookId}`}
        title={isOffline ? 'Connect to invite to a Symposium' : `Start Literary Symposium on ${bookTitle}`}
        className="font-mono text-xs inline-flex items-center gap-1 shrink-0"
      >
        <Handshake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Symposium</span>
      </Button>
    );
  };

  return (
    <article
      aria-label={`${displayName} Public Scholar Profile`}
      className="max-w-7xl mx-auto py-6 sm:py-8 px-4 sm:px-6 lg:px-8 space-y-8"
    >
      <PublicProfileHeaderCard
        profile={profile}
        displayName={displayName}
        handle={handle}
        initials={initials}
        memberSince={memberSince}
        isOffline={isOffline}
        isBookOffline={isBookOffline}
        isOtherAuthenticatedScholar={isOtherAuthenticatedScholar}
        existingCircle={existingCircle}
        isIncomingPendingCircle={isIncomingPendingCircle}
        isOutgoingPendingCircle={isOutgoingPendingCircle}
        isSubmittingCircleAction={isSubmittingCircleAction}
        circleActionError={circleActionError}
        onOpenSymposiumForBook={handleOpenSymposiumForBook}
        onAcceptCircle={handleAcceptCircle}
        onInviteCircle={handleInviteCircle}
        onRequestConfirmAction={setPendingConfirmAction}
        onShare={handleShare}
        renderBookSymposiumControl={renderBookSymposiumControl}
      />

      {/* Shared Literary Symposiums Strip (Visible to Accepted Fellows with Shared Pacts) */}
      {isOtherAuthenticatedScholar && existingCircle?.status === 'accepted' && (
        <PublicProfileSymposiumsSection
          profileId={profile.id}
          viewerUserId={user?.id ?? null}
          sharedSymposiums={sharedSymposiums}
          isOffline={isOffline}
          isBookOffline={isBookOffline}
          onAcceptSymposium={handleAcceptSymposium}
          onRequestConfirmAction={setPendingConfirmAction}
        />
      )}

      {hasOpenedSymposiumModal && profile.username && (
        <SymposiumInviteModal
          isOpen={isSymposiumModalOpen}
          onClose={closeSymposiumModal}
          bookId={selectedSymposiumBook?.id}
          bookTitle={selectedSymposiumBook?.title}
          suggestedBooks={suggestedShelfBooks}
          preselectedFellow={{
            fellowId: profile.id,
            username: profile.username,
            displayName: profile.display_name || profile.username,
          }}
        />
      )}

      <ConfirmActionModal
        isOpen={pendingConfirmAction !== null && confirmModalCopy !== null}
        onClose={() => setPendingConfirmAction(null)}
        onConfirm={() => void handleConfirmPendingAction()}
        title={confirmModalCopy?.title || 'Confirm Action'}
        heading={confirmModalCopy?.heading || ''}
        description={confirmModalCopy?.description || ''}
        confirmLabel={confirmModalCopy?.confirmLabel || 'Confirm'}
        modalTestId="public-profile-confirm-modal"
        dialogTestId="public-profile-confirm-dialog"
        cancelTestId="cancel-public-profile-action-btn"
        confirmTestId="confirm-public-profile-action-btn"
      />

      {isShareModalOpen && profile.username && (
        <ProfileShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          username={profile.username}
          displayName={displayName}
          initials={initials}
          memberSince={memberSince}
          bio={profile.bio}
          bioBookTitle={resolvedBioBookTitle}
          bioBookAuthor={resolvedBioBookAuthor}
          statsPills={profileCardStatsPills}
        />
      )}

      {/* Reading Telemetry & Milestone Progress (Controlled by Privacy Toggles) */}
      <PublicProfileTelemetrySection
        showStreak={Boolean(profile.show_streak)}
        showChallenge={Boolean(profile.show_challenge)}
        habits={habits}
      />

      {/* Pinned Accolades Shelf Showcase */}
      <PinnedAccoladesShelf pinnedItems={pinnedAccolades} />

      {/* Curated Public Bookshelves (Controlled by show_bookshelves) */}
      {profile.show_bookshelves && (
        <PublicProfileBookshelvesSection
          bookshelves={bookshelves}
          isOffline={isOffline}
          isBookOffline={isBookOffline}
          renderBookSymposiumControl={renderBookSymposiumControl}
        />
      )}
    </article>
  );
};

