'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Globe,
  Share2,
  Check,
  Calendar,
  Flame,
  Target,
  BookOpen,
  Library,
  BookMarked,
  Shield,
  Users,
  Handshake,
  WifiOff,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { Button } from '@/components/ui/Button';
import {
  CopyBookLinkIndicator,
  CopyBookLinkBlock,
} from '@/components/ui/CursorTooltip';
import { OfflineUnavailableNotice } from '@/components/presentation/OfflineUnavailableNotice';
import { PrivateProfileNotice } from '@/components/profile/PrivateProfileNotice';
import { PinnedAccoladesShelf, type PinnedBookplateItem } from '@/components/profile/PinnedAccoladesShelf';
import { useAuthStore } from '@/stores/useAuthStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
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

export const PublicProfileView: React.FC<PublicProfileViewProps> = ({
  profile,
  pinnedAccolades = [],
  habits = null,
  bookshelves = [],
}) => {
  const [circleSent, setCircleSent] = useState(false);
  const [isSymposiumModalOpen, setIsSymposiumModalOpen] = useState(false);
  const [hasOpenedSymposiumModal, setHasOpenedSymposiumModal] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  const user = useAuthStore((s) => s.user);
  const circles = useFellowshipStore((s) => s.circles);
  const inviteFellowByUsername = useFellowshipStore((s) => s.inviteFellowByUsername);
  const { isOffline } = useNetworkStatus();
  const { isBookOffline } = useOfflineBooks();

  // Strict Opt-In Protection: If not public, render classical Private Sanctuary
  if (!profile.is_public) {
    return <PrivateProfileNotice username={profile.username || undefined} />;
  }

  const isOtherAuthenticatedScholar = Boolean(user && user.id !== profile.id && profile.username);
  const existingCircle = circles.find(
    (c) =>
      (c.requester_id === profile.id || c.recipient_id === profile.id) &&
      (c.status === 'accepted' || c.status === 'pending')
  );

  const handleInviteCircle = async () => {
    if (!profile.username || isOffline) return;
    const res = await inviteFellowByUsername(profile.username);
    if (!res.error) {
      setCircleSent(true);
    }
  };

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

  const hasTelemetry =
    (profile.show_streak && habits && habits.current_streak >= 0) ||
    (profile.show_challenge && habits && habits.annual_goal > 0);

  return (
    <article
      aria-label={`${displayName} Public Scholar Profile`}
      className="max-w-7xl mx-auto py-6 sm:py-8 px-4 sm:px-6 lg:px-8 space-y-8"
    >
      {/* Scholar Identity Header Card */}
      <header className="bg-card border border-border rounded-3xl p-5 sm:p-8 shadow-booksaw relative overflow-hidden">
        {/* Subtle illuminated accent glows */}
        <AmbientSanctuaryGlow tone="warm" scale="card" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
          {/* Avatar & Core Metadata (Single-DOM Responsive Grid Lockup) */}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 sm:gap-x-6 gap-y-3 sm:gap-y-1.5 min-w-0">
            {/* Monogram Seal Avatar */}
            <div className="w-14 h-14 sm:w-20 sm:h-20 sm:row-span-2 sm:self-center rounded-2xl bg-gradient-to-br from-amber-500/20 via-primary/15 to-muted/40 border border-border text-primary flex items-center justify-center font-serif font-bold text-lg sm:text-2xl shadow-inner shrink-0 select-none">
              {initials}
            </div>

            {/* Name & Handle Pair beside Monogram */}
            <div className="min-w-0 space-y-0.5 sm:space-y-1">
              <h1
                className="text-xl sm:text-3xl font-serif font-bold text-foreground truncate"
                title={displayName}
              >
                {displayName}
              </h1>
              {handle && (
                <p className="text-xs font-mono font-bold text-primary truncate">
                  {handle}
                </p>
              )}
            </div>

            {/* Trust Badges & Membership Metadata (Full Width on < sm, Column-Aligned on sm+) */}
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
                    onClick={() => {
                      setHasOpenedSymposiumModal(true);
                      setIsSymposiumModalOpen(true);
                    }}
                    data-testid="public-profile-start-symposium-btn"
                    className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5"
                  >
                    <Handshake className="w-3.5 h-3.5 shrink-0" />
                    <span>Start Symposium</span>
                  </Button>
                ) : existingCircle?.status === 'pending' || circleSent ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled
                    data-testid="public-profile-circle-pending-btn"
                    className="flex-1 sm:flex-initial justify-center font-mono text-xs uppercase flex items-center gap-1.5 opacity-75"
                  >
                    <Check className="w-3.5 h-3.5 text-success shrink-0" />
                    <span>Invitation Pending</span>
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isOffline}
                    onClick={handleInviteCircle}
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
              onClick={handleShare}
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
                        data-testid="public-bio-read-link"
                        className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-mono bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Read Book</span>
                      </Link>
                    )}
                  </div>
                );
              })()}
          </div>
        )}
      </header>

      {hasOpenedSymposiumModal && profile.username && (
        <SymposiumInviteModal
          isOpen={isSymposiumModalOpen}
          onClose={() => setIsSymposiumModalOpen(false)}
          preselectedFellow={{
            fellowId: profile.id,
            username: profile.username,
            displayName: profile.display_name || profile.username,
          }}
        />
      )}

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
      {hasTelemetry && (
        <section aria-label="Reading Milestones & Telemetry" className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Reading Streak Card */}
          {profile.show_streak && habits && (
            <div className="bg-card border border-border rounded-2xl p-6 shadow-booksaw space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-border text-amber-600 dark:text-amber-400 sepia:text-amber-400 flex items-center justify-center">
                    <Flame className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-serif font-bold text-foreground">
                    Reading Consistency
                  </h2>
                </div>
                <span className="text-xs font-mono text-muted-foreground">Habit Tracking</span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center pt-2">
                <div className="bg-muted/30 border border-border rounded-xl p-3">
                  <p className="text-2xl font-serif font-bold text-amber-600 dark:text-amber-400 sepia:text-amber-400">
                    {habits.current_streak}
                  </p>
                  <p className="text-[10px] font-mono text-muted-foreground uppercase mt-1">
                    Current Streak
                  </p>
                </div>
                <div className="bg-muted/30 border border-border rounded-xl p-3">
                  <p className="text-2xl font-serif font-bold text-foreground">
                    {habits.longest_streak}
                  </p>
                  <p className="text-[10px] font-mono text-muted-foreground uppercase mt-1">
                    Longest Streak
                  </p>
                </div>
                <div className="bg-muted/30 border border-border rounded-xl p-3">
                  <p className="text-2xl font-serif font-bold text-foreground">
                    {habits.active_days}
                  </p>
                  <p className="text-[10px] font-mono text-muted-foreground uppercase mt-1">
                    Active Days
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Annual Reading Goal Card */}
          {profile.show_challenge && habits && habits.annual_goal > 0 && (
            <div className="bg-card border border-border rounded-2xl p-6 shadow-booksaw space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-border text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400 flex items-center justify-center">
                    <Target className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-serif font-bold text-foreground">
                    Annual Reading Challenge
                  </h2>
                </div>
                <span className="text-xs font-mono font-bold text-primary">
                  {Math.min(100, Math.round((habits.completed_books_count / habits.annual_goal) * 100))}%
                </span>
              </div>

              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-muted-foreground">Volumes Read</span>
                  <span className="font-bold text-foreground">
                    {habits.completed_books_count} / {habits.annual_goal}
                  </span>
                </div>
                <div className="w-full h-3 bg-muted rounded-full overflow-hidden border border-border">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 to-primary rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.round((habits.completed_books_count / habits.annual_goal) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Pinned Accolades Shelf Showcase */}
      <PinnedAccoladesShelf pinnedItems={pinnedAccolades} />

      {/* Curated Public Bookshelves (Controlled by show_bookshelves) */}
      {profile.show_bookshelves && (
        <section aria-label="Curated Public Bookshelves" className="space-y-6">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-border text-primary flex items-center justify-center shadow-xs">
                <Library className="w-4 h-4" />
              </div>
              <h2 className="text-xl font-serif font-bold text-foreground">
                Public Bookshelves & Preserved Works
              </h2>
            </div>
            <span className="text-xs font-mono text-muted-foreground">
              {bookshelves.length} {bookshelves.length === 1 ? 'Shelf' : 'Shelves'}
            </span>
          </div>

          {bookshelves.length > 0 ? (
            <div className="space-y-6">
              {bookshelves.map((shelf) => (
                <div
                  key={shelf.id}
                  className="bg-card border border-border rounded-2xl p-6 shadow-booksaw space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <h3 className="text-lg font-serif font-bold text-foreground flex items-center gap-2">
                        <BookMarked className="w-4 h-4 text-primary" />
                        <span>{shelf.name}</span>
                      </h3>
                      {shelf.description && (
                        <p className="text-xs text-muted-foreground font-sans">{shelf.description}</p>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-muted-foreground px-2 py-0.5 rounded-md bg-muted border border-border">
                      {shelf.items.length} {shelf.items.length === 1 ? 'book' : 'books'}
                    </span>
                  </div>

                  {shelf.items.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pt-2">
                      {shelf.items.map((item) => {
                        const isBookCached = isBookOffline(item.book_id);
                        const isUnavailableOffline = isOffline && !isBookCached;

                        return (
                          <div
                            key={`item-${shelf.id}-${item.book_id}`}
                            className={`group border border-border rounded-xl p-4 bg-muted/20 hover:bg-card hover:shadow-booksaw-hover transition-all flex flex-col justify-between space-y-3 ${
                              isUnavailableOffline ? 'opacity-75 border-dashed' : ''
                            }`}
                          >
                            <CopyBookLinkBlock
                              bookId={item.book_id}
                              testId={`public-shelf-copy-meta-${item.book_id}`}
                              tooltipText={`${item.book_title} — by ${item.book_authors.length > 0 ? item.book_authors.join(', ') : 'Anonymous'}`}
                              ariaLabel={`Copy link to ${item.book_title} by ${item.book_authors.length > 0 ? item.book_authors.join(', ') : 'Anonymous'}`}
                              className="space-y-1 min-w-0 rounded-md -mx-1 px-1 py-0.5 hover:bg-muted/50"
                            >
                              <div className="flex items-start justify-between gap-1.5">
                                <h4 className="font-serif font-bold text-sm text-foreground group-hover:text-primary group-hover/copy:text-primary transition-colors line-clamp-2">
                                  {item.book_title}
                                </h4>
                                {isUnavailableOffline && (
                                  <OfflineUnavailableNotice
                                    variant="badge"
                                    testId={`public-shelf-offline-badge-${item.book_id}`}
                                    className="px-1.5 rounded font-bold shrink-0 normal-case text-amber-600 dark:text-amber-400 sepia:text-amber-400"
                                  />
                                )}
                              </div>
                              <p className="text-xs font-sans text-muted-foreground flex items-center min-w-0">
                                <span className="truncate">
                                  {item.book_authors.length > 0 ? item.book_authors.join(', ') : 'Anonymous'}
                                </span>
                                <CopyBookLinkIndicator bookId={item.book_id} />
                              </p>
                            </CopyBookLinkBlock>

                            {isUnavailableOffline ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled
                                data-testid={`public-shelf-read-disabled-${item.book_id}`}
                                className="w-full text-xs font-mono opacity-50 cursor-not-allowed justify-center"
                              >
                                Unavailable Offline
                              </Button>
                            ) : (
                              <Link
                                href={ROUTES.READ(item.book_id)}
                                className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 px-3 rounded-lg text-xs font-mono bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>Read Work</span>
                              </Link>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs font-serif italic text-muted-foreground pt-2">
                      This shelf contains no public volumes yet.
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center bg-muted/10">
              <p className="text-sm font-serif italic text-muted-foreground">
                No public bookshelves published by this scholar yet.
              </p>
            </div>
          )}
        </section>
      )}
    </article>
  );
};

