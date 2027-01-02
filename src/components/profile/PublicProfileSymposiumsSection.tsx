'use client';

import React from 'react';
import Link from 'next/link';
import { Handshake, WifiOff, ArrowUpRight } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { Button } from '@/components/ui/Button';
import type { SymposiumSessionRow } from '@/types/database.types';
import type { PublicProfileConfirmAction } from './PublicProfileView';

export interface PublicProfileSymposiumsSectionProps {
  profileId: string;
  viewerUserId: string | null;
  sharedSymposiums: SymposiumSessionRow[];
  isOffline: boolean;
  isBookOffline: (bookId: number) => boolean;
  onAcceptSymposium: (sessionId: string) => void | Promise<void>;
  onRequestConfirmAction: (action: PublicProfileConfirmAction) => void;
}

/**
 * Displays accepted fellows' active, completed, and pending shared Literary Symposium pacts
 * directly on a Scholar's Public Profile page.
 */
export const PublicProfileSymposiumsSection: React.FC<PublicProfileSymposiumsSectionProps> = ({
  profileId,
  viewerUserId,
  sharedSymposiums,
  isOffline,
  isBookOffline,
  onAcceptSymposium,
  onRequestConfirmAction,
}) => {
  if (sharedSymposiums.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Shared Literary Symposiums"
      data-testid="public-profile-shared-symposiums"
      className="bg-card border border-amber-500/30 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Handshake className="w-4 h-4 text-amber-600 dark:text-amber-400 sepia:text-amber-300 shrink-0" />
          <h2 className="text-sm font-serif font-bold text-foreground">
            Shared Literary Symposiums
          </h2>
        </div>
        <span className="text-[11px] font-mono text-muted-foreground">
          {sharedSymposiums.length} {sharedSymposiums.length === 1 ? 'Pact' : 'Pacts'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {sharedSymposiums.map((sym) => {
          const isIncomingSym = sym.status === 'pending' && sym.host_id === profileId;
          const isHostViewer = viewerUserId ? sym.host_id === viewerUserId : false;
          const myProgress = isHostViewer ? sym.host_progress : sym.fellow_progress;
          const fellowProgress = isHostViewer ? sym.fellow_progress : sym.host_progress;
          const symTitle = sym.book_title || `Volume #${sym.book_id}`;
          const isSymUnavailableOffline = isOffline && !isBookOffline(sym.book_id);

          return (
            <div
              key={sym.id}
              data-testid={`public-profile-shared-symposium-${sym.book_id}`}
              className="p-3.5 rounded-xl border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 sepia:text-amber-300 font-bold">
                    {sym.status === 'completed'
                      ? 'Completed Pact'
                      : sym.status === 'active'
                        ? 'Active Symposium'
                        : isIncomingSym
                          ? 'Incoming Pact'
                          : 'Pact Sent'}
                  </span>
                  {sym.status !== 'pending' && (
                    <span className="text-[11px] font-mono text-muted-foreground">
                      You {myProgress}% · Fellow {fellowProgress}%
                    </span>
                  )}
                </div>
                <p className="text-sm font-serif font-bold text-foreground truncate" title={symTitle}>
                  {!isOffline ? (
                    <Link
                      href={ROUTES.COMPENDIUM_BOOK(sym.book_id)}
                      prefetch={false}
                      className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                    >
                      {symTitle}
                    </Link>
                  ) : (
                    symTitle
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {sym.status === 'pending' ? (
                  isIncomingSym ? (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={isOffline}
                        onClick={() => void onAcceptSymposium(sym.id)}
                        data-testid={`shared-symposium-accept-btn-${sym.book_id}`}
                        className="font-mono text-xs"
                      >
                        Accept Pact
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isOffline}
                        onClick={() =>
                          onRequestConfirmAction({
                            type: 'decline-symposium',
                            sessionId: sym.id,
                            bookTitle: symTitle,
                          })
                        }
                        className="font-mono text-xs"
                      >
                        Decline
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isOffline}
                      onClick={() =>
                        onRequestConfirmAction({
                          type: 'cancel-symposium',
                          sessionId: sym.id,
                          bookTitle: symTitle,
                        })
                      }
                      data-testid={`shared-symposium-cancel-btn-${sym.book_id}`}
                      className="font-mono text-xs"
                    >
                      Cancel Pact
                    </Button>
                  )
                ) : isSymUnavailableOffline ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled
                    className="font-mono text-xs opacity-60"
                  >
                    <WifiOff className="w-3.5 h-3.5 mr-1" />
                    <span>Offline</span>
                  </Button>
                ) : (
                  <Link
                    href={ROUTES.READ(sym.book_id)}
                    prefetch={false}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-mono font-bold text-primary shrink-0"
                  >
                    <span>Continue</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
