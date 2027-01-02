'use client';

/**
 * @module src/components/account/symposium/ScholarDirectorySubTab
 * @scope Lazy, collapsed-by-default double-opt-in Public Scholar Directory panel inside `AccountSymposiumSection` displaying non-bio opted-in scholar cards, pinned Ex-Libris bookplate badges, public shelf counts, 1-click Reader Circle invitations, and bounded `1..10` pagination.
 * @invariant Keep directory collapsed (`isExpanded = false`) on mount so Account Hub emits zero directory network requests until the scholar clicks `"Browse Scholar Directory"`, never render free-text bios on grid cards, disable invite buttons for self/connected/pending/offline rows, and preserve bounded pagination (`1..10`).
 * @rationale Lazy expansion plus Edge-cached non-bio cards prevents cold Account Hub quota spikes and protects opted-in scholars from unmoderated text scraping.
 * @adr ADR-033, ADR-097
 */

import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Library,
  Loader2,
  UserPlus,
} from 'lucide-react';
import { useScholarDirectory } from '@/hooks/queries/useScholarDirectory';
import { getAccoladeById } from '@/lib/accolades-engine';
import type { AccoladeId } from '@/types/accolades.types';
import { ScholarIdentityLink } from '@/components/profile/ScholarIdentityLink';
import { Button } from '@/components/ui/Button';

export interface ScholarDirectorySubTabProps {
  currentUsername?: string | null;
  connectedUsernames: readonly string[];
  pendingUsernames: readonly string[];
  isOffline: boolean;
  onInviteScholar: (username: string) => Promise<void> | void;
}

export const ScholarDirectorySubTab: React.FC<ScholarDirectorySubTabProps> = ({
  currentUsername,
  connectedUsernames,
  pendingUsernames,
  isOffline,
  onInviteScholar,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [invitingHandle, setInvitingHandle] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useScholarDirectory({
    page,
    enabled: isExpanded,
  });

  const normalizedSelf = (currentUsername || '').trim().toLowerCase();
  const connectedSet = React.useMemo(
    () => new Set(connectedUsernames.map((u) => u.trim().toLowerCase())),
    [connectedUsernames]
  );
  const pendingSet = React.useMemo(
    () => new Set(pendingUsernames.map((u) => u.trim().toLowerCase())),
    [pendingUsernames]
  );

  const handleInvite = async (username: string) => {
    setInvitingHandle(username);
    try {
      await onInviteScholar(username);
    } finally {
      setInvitingHandle(null);
    }
  };

  const scholars = data?.scholars ?? [];
  const totalPages = data?.totalPages ?? 0;

  return (
    <div
      data-testid="scholar-directory-section"
      className="pt-6 border-t border-border space-y-4"
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="scholar-directory-panel"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full p-4 rounded-xl border border-border bg-muted/20 hover:bg-muted/35 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-border text-primary flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-serif font-bold text-foreground">
              Browse Scholar Directory
            </span>
            <span className="block text-xs text-muted-foreground font-sans">
              Discover opted-in fellow scholars who chose to be listed publicly (bio omitted).
            </span>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200 ${
            isExpanded ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isExpanded && (
        <div id="scholar-directory-panel" className="space-y-4 animate-in fade-in duration-150">
          {isOffline ? (
            <div className="p-6 rounded-xl border border-dashed border-border text-center text-xs font-mono text-muted-foreground">
              Browsing the Public Scholar Directory requires an internet connection.
            </div>
          ) : isLoading ? (
            <div role="status" aria-live="polite" className="p-6 rounded-xl border border-border bg-muted/10 flex items-center justify-center gap-2 text-xs font-mono text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none text-primary" aria-hidden="true" />
              <span>Loading opted-in scholars…</span>
            </div>
          ) : isError ? (
            <div role="alert" className="p-6 rounded-xl border border-dashed border-border text-center space-y-2">
              <p className="text-xs font-mono text-destructive">
                Unable to load the Scholar Directory right now.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                className="font-mono text-xs"
              >
                Retry
              </Button>
            </div>
          ) : scholars.length === 0 ? (
            <div role="status" aria-live="polite" className="p-6 rounded-xl border border-dashed border-border text-center text-xs font-mono text-muted-foreground">
              No scholars have opted into the public directory yet. Opt in under Scholar Profile Settings to appear here.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {scholars.map((scholar) => {
                  const normalizedHandle = scholar.username.toLowerCase();
                  const isSelf = Boolean(normalizedSelf && normalizedHandle === normalizedSelf);
                  const isConnected = connectedSet.has(normalizedHandle);
                  const isPending = pendingSet.has(normalizedHandle);
                  const isSending = invitingHandle === scholar.username;

                  return (
                    <article
                      key={scholar.username}
                      data-testid={`directory-scholar-card-${scholar.username}`}
                      className="p-4 rounded-xl border border-border bg-card flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <ScholarIdentityLink
                              username={scholar.username}
                              isPublic
                              openInNewTab
                              className="text-sm font-serif font-bold text-foreground truncate block"
                              linkClassName="hover:text-primary hover:underline underline-offset-2 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                            >
                              {scholar.displayName}
                            </ScholarIdentityLink>
                            <p className="text-xs font-mono text-muted-foreground truncate">
                              @{scholar.username}
                            </p>
                          </div>

                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted border border-border text-[10px] font-mono text-muted-foreground shrink-0">
                            <Library className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {scholar.publicShelfCount}{' '}
                              {scholar.publicShelfCount === 1 ? 'shelf' : 'shelves'}
                            </span>
                          </span>
                        </div>

                        {scholar.bioBookTitle && (
                          <p className="text-xs text-muted-foreground font-sans flex items-center gap-1.5 min-w-0">
                            <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              Favorite: <span className="text-foreground font-medium">{scholar.bioBookTitle}</span>
                              {scholar.bioBookAuthor ? ` — ${scholar.bioBookAuthor}` : ''}
                            </span>
                          </p>
                        )}

                        {scholar.pinnedAccoladeIds.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {scholar.pinnedAccoladeIds.map((accoladeId) => {
                              const def = getAccoladeById(accoladeId as AccoladeId);
                              return (
                                <span
                                  key={accoladeId}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-border text-[10px] font-mono text-foreground"
                                >
                                  <Award className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 sepia:text-amber-300" aria-hidden="true" />
                                  <span>{def?.title || accoladeId}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-end pt-2 border-t border-border">
                        <Button
                          type="button"
                          variant={isConnected || isPending || isSelf ? 'outline' : 'primary'}
                          size="sm"
                          disabled={isOffline || isSelf || isConnected || isPending || isSending}
                          onClick={() => void handleInvite(scholar.username)}
                          className="font-mono text-xs"
                        >
                          <UserPlus className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                          <span>
                            {isSelf
                              ? 'You'
                              : isConnected
                                ? 'In Circle'
                                : isPending
                                  ? 'Invited'
                                  : isSending
                                    ? 'Inviting…'
                                    : 'Invite'}
                          </span>
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                    className="font-mono text-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                    <span>Previous</span>
                  </Button>
                  <span className="text-xs font-mono text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages || !data?.hasNextPage}
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                    className="font-mono text-xs"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5 ml-1" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
