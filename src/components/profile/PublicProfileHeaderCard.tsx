'use client';

/**
 * @module src/components/profile/PublicProfileHeaderCard
 * @scope Identity header card (`<header>`) for `PublicProfileView` displaying monogram seal, zero-PII display name/handle, verification meta strip, Reader Circle/Symposium/Share action row, error alert, and Scholar Bio/Motto attribution with offline-aware reading link.
 * @invariant Never display raw email addresses, preserve `public-profile-*` and `public-bio-*` `data-testid` attributes, and gate offline reading links behind `isOffline && !isBookOffline(bioBookId)`.
 * @rationale Moving ~245 lines of header presentation out of `PublicProfileView` leaves the sanctuary root orchestrating privacy guarding, telemetry, bookshelves, and lazy modals cleanly.
 * @adr ADR-033, ADR-080
 */

import React from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  Globe,
  Handshake,
  Share2,
  Shield,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import type {
  PublicProfileConfirmAction,
  PublicScholarProfile,
} from '@/components/profile/PublicProfileView';

export interface PublicProfileHeaderCardProps {
  profile: PublicScholarProfile;
  displayName: string;
  handle: string | null;
  initials: string;
  memberSince: string;
  isOffline: boolean;
  isBookOffline: (bookId: number) => boolean;
  isOtherAuthenticatedScholar: boolean;
  existingCircle?: { id: string; status: string };
  isIncomingPendingCircle: boolean;
  isOutgoingPendingCircle: boolean;
  isSubmittingCircleAction: boolean;
  circleActionError: string | null;
  onOpenSymposiumForBook: (book?: { id: number; title: string }) => void;
  onAcceptCircle: () => void;
  onInviteCircle: () => void;
  onRequestConfirmAction: (action: PublicProfileConfirmAction) => void;
  onShare: () => void;
  renderBookSymposiumControl: (
    bookId: number,
    bookTitle: string,
    testIdPrefix: string
  ) => React.ReactNode;
}

export const PublicProfileHeaderCard: React.FC<PublicProfileHeaderCardProps> = ({
  profile,
  displayName,
  handle,
  initials,
  memberSince,
  isOffline,
  isBookOffline,
  isOtherAuthenticatedScholar,
  existingCircle,
  isIncomingPendingCircle,
  isOutgoingPendingCircle,
  isSubmittingCircleAction,
  circleActionError,
  onOpenSymposiumForBook,
  onAcceptCircle,
  onInviteCircle,
  onRequestConfirmAction,
  onShare,
  renderBookSymposiumControl,
}) => {
  return (
    <header className="bg-card border border-border rounded-3xl p-5 sm:p-8 shadow-booksaw relative overflow-hidden">
      <AmbientSanctuaryGlow tone="warm" scale="card" />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
        {/* Avatar & Core Metadata (Single-DOM Responsive Grid Lockup) */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 sm:gap-x-6 gap-y-3 sm:gap-y-1.5 min-w-0">
          <div className="w-14 h-14 sm:w-20 sm:h-20 sm:row-span-2 sm:self-center rounded-2xl bg-gradient-to-br from-amber-500/20 via-primary/15 to-muted/40 border border-border text-primary flex items-center justify-center font-serif font-bold text-lg sm:text-2xl shadow-inner shrink-0 select-none">
            {initials}
          </div>

          <div className="min-w-0 space-y-0.5 sm:space-y-1">
            <h1
              className="text-xl sm:text-3xl font-serif font-bold text-foreground truncate"
              title={displayName}
            >
              {displayName}
            </h1>
            {handle && (
              <p className="text-xs font-mono font-bold text-primary truncate">{handle}</p>
            )}
          </div>

          <div
            data-testid="public-profile-meta-strip"
            className="col-span-2 sm:col-span-1 sm:col-start-2 flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1.5 text-xs font-mono text-muted-foreground"
          >
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-primary/10 text-primary border border-border whitespace-nowrap">
              <Globe className="w-3 h-3 shrink-0" />
              <span>Public Scholar</span>
            </div>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Scholar since {memberSince}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground/80 whitespace-nowrap">
              <Shield className="w-3 h-3 text-success shrink-0" />
              <span>Verified Domain</span>
            </span>
            {isOtherAuthenticatedScholar && existingCircle?.status === 'accepted' && (
              <span
                data-testid="public-profile-in-circle-badge"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 sepia:text-emerald-300 border border-emerald-500/30 whitespace-nowrap"
              >
                <UserCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>In Your Circle</span>
              </span>
            )}
          </div>
        </div>

        {/* Share & Fellowship Actions */}
        <div
          data-testid="public-profile-actions-row"
          className="flex flex-wrap items-center gap-2.5 w-full md:w-auto shrink-0 md:self-center"
        >
          {isOtherAuthenticatedScholar && (
            <>
              {existingCircle?.status === 'accepted' ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isOffline}
                  onClick={() => onOpenSymposiumForBook()}
                  data-testid="public-profile-start-symposium-btn"
                  className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5"
                >
                  <Handshake className="w-3.5 h-3.5 shrink-0" />
                  <span>Start Symposium</span>
                </Button>
              ) : isIncomingPendingCircle && existingCircle ? (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isOffline || isSubmittingCircleAction}
                    onClick={onAcceptCircle}
                    data-testid="public-profile-accept-circle-btn"
                    className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Accept Fellow</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isOffline || isSubmittingCircleAction}
                    onClick={() =>
                      onRequestConfirmAction({
                        type: 'decline-circle',
                        circleId: existingCircle.id,
                      })
                    }
                    data-testid="public-profile-decline-circle-btn"
                    className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5"
                  >
                    <X className="w-3.5 h-3.5 shrink-0" />
                    <span>Decline</span>
                  </Button>
                </>
              ) : isOutgoingPendingCircle ? (
                <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled
                    data-testid="public-profile-circle-pending-btn"
                    className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5 opacity-80"
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 sepia:text-amber-300 shrink-0" />
                    <span>Request Sent</span>
                  </Button>
                  {existingCircle && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isOffline || isSubmittingCircleAction}
                      onClick={() =>
                        onRequestConfirmAction({
                          type: 'cancel-circle',
                          circleId: existingCircle.id,
                        })
                      }
                      data-testid="public-profile-cancel-circle-btn"
                      aria-label="Cancel pending Reader Circle request"
                      className="font-mono text-xs uppercase text-muted-foreground hover:text-destructive shrink-0"
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isOffline || isSubmittingCircleAction}
                  onClick={onInviteCircle}
                  data-testid="public-profile-invite-circle-btn"
                  className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span>Invite to Reader Circle</span>
                </Button>
              )}
            </>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={onShare}
            aria-label="Share scholar profile"
            aria-haspopup={profile.username?.trim() ? 'dialog' : undefined}
            data-testid="public-profile-share-btn"
            className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Share Profile</span>
          </Button>
        </div>
      </div>

      {circleActionError && (
        <Alert
          variant="error"
          data-testid="public-profile-circle-error"
          className="relative z-10 mt-4 rounded-xl"
        >
          {circleActionError}
        </Alert>
      )}

      {/* Scholar Bio / Motto */}
      {profile.bio && (
        <div className="relative z-10 mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-border space-y-3">
          <p className="font-serif italic text-sm sm:text-base text-foreground/90 max-w-3xl leading-relaxed">
            &ldquo;{profile.bio}&rdquo;
          </p>
          {typeof profile.bio_book_id === 'number' &&
            Number.isInteger(profile.bio_book_id) &&
            profile.bio_book_id > 0 && (() => {
              const bioBookId = profile.bio_book_id;
              const isBioBookUnavailableOffline = isOffline && !isBookOffline(bioBookId);
              const sourceTitle = profile.bio_book_title?.trim() || `Volume #${bioBookId}`;
              const sourceAuthor = profile.bio_book_author?.trim() || null;

              return (
                <div
                  data-testid="public-profile-bio-attribution"
                  className="flex flex-wrap items-center justify-between gap-3 pt-1"
                >
                  <p className="text-xs font-sans text-muted-foreground min-w-0">
                    —{' '}
                    <span className="font-serif font-semibold text-foreground">
                      {sourceTitle}
                    </span>
                    {sourceAuthor ? `, ${sourceAuthor}` : ''}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {renderBookSymposiumControl(bioBookId, sourceTitle, 'public-bio')}
                    {isBioBookUnavailableOffline ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled
                        data-testid="public-bio-read-disabled"
                        className="inline-flex items-center gap-1.5 text-xs font-mono opacity-60 cursor-not-allowed shrink-0"
                      >
                        <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unavailable Offline</span>
                      </Button>
                    ) : (
                      <Link
                        href={ROUTES.READ(bioBookId)}
                        prefetch={false}
                        data-testid="public-bio-read-link"
                        className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-mono bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Read Book</span>
                      </Link>
                    )}
                  </div>
                </div>
              );
            })()}
        </div>
      )}
    </header>
  );
};
