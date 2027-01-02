'use client';

/**
 * @module src/components/account/SeasonalChallengesCard
 * @scope Zero-UGC quarterly seasonal reading anthology showcase (`SeasonalChallengesCard`) mounted in both the authenticated Account Habits tab and the unauthenticated Guest/Offline workspace.
 * @invariant Evaluate progress deterministically via `evaluateSeasonalChallenges` over local `useBookshelfStore` and `useReaderStore` state with zero network calls, display the active calendar season first with manual season preview tabs (`winter | spring | summer | autumn`), and link every curated classic strictly to internal `ROUTES.READ(id)` and `ROUTES.COMPENDIUM_BOOK(id)` routes.
 * @rationale Keeping seasonal reading anthologies 100% client-side and curated eliminates UGC moderation liability and server quota while giving both guest and signed-in scholars engaging Milestone 13 goals.
 * @adr ADR-027, ADR-033, ADR-097
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Award, BookOpen, CheckCircle2, Compass, Sparkles } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  resolveActiveSeason,
  type SeasonKey,
} from '@/config/challenges-config';
import { ROUTES } from '@/config/routes';
import { evaluateSeasonalChallenges } from '@/lib/challenges-engine';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';

const SEASON_LABELS: Record<SeasonKey, string> = {
  winter: 'Winter',
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
};

const SEASON_ORDER: readonly SeasonKey[] = ['winter', 'spring', 'summer', 'autumn'];

export interface SeasonalChallengesCardProps {
  className?: string;
}

export const SeasonalChallengesCard: React.FC<SeasonalChallengesCardProps> = ({
  className = '',
}) => {
  const activeSeason = useMemo(() => resolveActiveSeason(), []);
  const [selectedSeason, setSelectedSeason] = useState<SeasonKey>(activeSeason);

  const bookshelf = useBookshelfStore(
    useShallow((s) => ({
      savedBooks: s.savedBooks,
      bookStatuses: s.bookStatuses,
    }))
  );
  const readingProgress = useReaderStore((s) => s.readingProgress);

  const summary = useMemo(
    () =>
      evaluateSeasonalChallenges({
        savedBooks: bookshelf.savedBooks,
        bookStatuses: bookshelf.bookStatuses,
        readingProgress,
      }),
    [bookshelf.savedBooks, bookshelf.bookStatuses, readingProgress]
  );

  const selectedEntry = useMemo(
    () =>
      summary.challenges.find((item) => item.challenge.season === selectedSeason) ??
      summary.challenges[0],
    [summary.challenges, selectedSeason]
  );

  const { challenge, completedBookIds, inProgressBookIds, completedCount, targetCount, percent, isCompleted, isActiveSeason } =
    selectedEntry;

  const completedSet = useMemo(() => new Set(completedBookIds), [completedBookIds]);
  const inProgressSet = useMemo(() => new Set(inProgressBookIds), [inProgressBookIds]);

  return (
    <section
      data-testid="seasonal-challenges-card"
      aria-label="Seasonal Reading Anthologies"
      className={`bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs space-y-5 ${className}`.trim()}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-primary/10 border border-border text-primary flex items-center justify-center shadow-xs shrink-0">
              <Compass className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-serif font-bold text-foreground">
              Seasonal Reading Anthologies
            </h2>
            {summary.completedChallengesCount > 0 && (
              <span
                data-testid="seasonal-anthologist-badge"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 sepia:text-amber-300 border border-border whitespace-nowrap"
              >
                <Award className="w-3 h-3" aria-hidden="true" />
                <span>Seasonal Anthologist</span>
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground font-sans max-w-2xl">
            Curated public-domain reading challenges evaluated locally on your device. Finish any 3 matching volumes in an anthology to unlock the{' '}
            <span className="font-medium text-foreground">Seasonal Anthologist</span> Ex-Libris bookplate.
          </p>
        </div>

        {/* Season Tabs */}
        <div
          role="tablist"
          aria-label="Anthology seasons"
          onKeyDown={(event) => {
            const currentIndex = SEASON_ORDER.indexOf(selectedSeason);
            let nextIndex = currentIndex === -1 ? 0 : currentIndex;
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              nextIndex = (nextIndex + 1) % SEASON_ORDER.length;
            } else if (event.key === 'ArrowLeft') {
              event.preventDefault();
              nextIndex = (nextIndex - 1 + SEASON_ORDER.length) % SEASON_ORDER.length;
            } else if (event.key === 'Home') {
              event.preventDefault();
              nextIndex = 0;
            } else if (event.key === 'End') {
              event.preventDefault();
              nextIndex = SEASON_ORDER.length - 1;
            } else {
              return;
            }
            const nextSeason = SEASON_ORDER[nextIndex];
            setSelectedSeason(nextSeason);
            const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
            tabs[nextIndex]?.focus();
          }}
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/40 border border-border self-start sm:self-center shrink-0"
        >
          {SEASON_ORDER.map((season) => {
            const isSelected = selectedSeason === season;
            const entry = summary.challenges.find((item) => item.challenge.season === season);
            return (
              <button
                key={season}
                id={`seasonal-tab-${season}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls="seasonal-anthology-panel"
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setSelectedSeason(season)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  isSelected
                    ? 'bg-card text-foreground shadow-xs border border-border'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <span>{SEASON_LABELS[season]}</span>
                {entry?.isCompleted && (
                  <CheckCircle2 className="w-3 h-3 text-success shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Anthology Banner */}
      <div
        id="seasonal-anthology-panel"
        role="tabpanel"
        aria-labelledby={`seasonal-tab-${selectedSeason}`}
        className="p-4 sm:p-5 rounded-2xl border border-border bg-muted/20 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-primary/10 text-primary border border-border">
                <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                <span>
                  {isActiveSeason ? `Current Season · ${challenge.monthsLabel}` : `${SEASON_LABELS[challenge.season]} · ${challenge.monthsLabel}`}
                </span>
              </span>
              <span className="text-[11px] font-serif italic text-muted-foreground">
                “{challenge.latinMotto}”
              </span>
            </div>
            <h3 className="text-lg font-serif font-bold text-foreground">
              {challenge.title}
            </h3>
            <p className="text-xs text-muted-foreground font-sans">
              {challenge.subtitle}
            </p>
          </div>

          <div className="shrink-0 text-left sm:text-right space-y-0.5">
            <span
              data-testid="seasonal-challenge-progress-text"
              className="text-sm font-mono font-bold text-foreground block"
            >
              {Math.min(completedCount, targetCount)} / {targetCount} volumes
            </span>
            <span className="text-[11px] font-mono text-muted-foreground block">
              {isCompleted ? 'Anthology Completed' : `${percent}% complete`}
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${challenge.title} progress`}
          className="h-2 rounded-full bg-muted overflow-hidden border border-border"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isCompleted ? 'bg-success' : 'bg-primary'
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>

        {/* Curated Public-Domain Picks */}
        <div className="space-y-2">
          <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
            Curated Classics (or any matching volume in your library)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {challenge.picks.map((pick) => {
              const isDone = completedSet.has(pick.id);
              const isReading = !isDone && inProgressSet.has(pick.id);

              return (
                <div
                  key={pick.id}
                  data-testid={`seasonal-pick-${pick.id}`}
                  className="p-3 rounded-xl border border-border bg-card flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-serif font-bold text-foreground leading-snug line-clamp-2">
                        {pick.title}
                      </span>
                      {isDone && (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-success shrink-0 mt-0.5"
                          aria-label="Completed"
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground font-sans truncate">
                      {pick.author}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border">
                    <Link
                      href={ROUTES.READ(pick.id)}
                      prefetch={false}
                      aria-label={`${isDone ? 'Re-read' : isReading ? 'Continue' : 'Read'} ${pick.title}`}
                      className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-primary hover:underline underline-offset-2"
                    >
                      <BookOpen className="w-3 h-3" aria-hidden="true" />
                      <span>{isDone ? 'Re-read' : isReading ? 'Continue' : 'Read'}</span>
                    </Link>
                    <Link
                      href={ROUTES.COMPENDIUM_BOOK(pick.id)}
                      prefetch={false}
                      aria-label={`View dossier for ${pick.title}`}
                      className="text-[11px] font-mono text-muted-foreground hover:text-foreground hover:underline underline-offset-2"
                    >
                      Dossier
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
