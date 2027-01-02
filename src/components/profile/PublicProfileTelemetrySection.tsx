'use client';

import React from 'react';
import { Flame, Target } from 'lucide-react';
import type { PublicReadingHabits } from './PublicProfileView';

export interface PublicProfileTelemetrySectionProps {
  showStreak: boolean;
  showChallenge: boolean;
  habits: PublicReadingHabits | null;
}

/**
 * Displays opt-in reading streak consistency metrics and annual reading challenge progress
 * on a Public Scholar Profile page.
 */
export const PublicProfileTelemetrySection: React.FC<PublicProfileTelemetrySectionProps> = ({
  showStreak,
  showChallenge,
  habits,
}) => {
  const showStreakCard = Boolean(showStreak && habits);
  const showChallengeCard = Boolean(showChallenge && habits && habits.annual_goal > 0);
  if (!showStreakCard && !showChallengeCard) {
    return null;
  }

  return (
    <section aria-label="Reading Milestones & Telemetry" className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Reading Streak Card */}
      {showStreakCard && habits && (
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
      {showChallengeCard && habits && (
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
            <div
              role="progressbar"
              aria-label={`Annual reading challenge: ${habits.completed_books_count} of ${habits.annual_goal} volumes read`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.round((habits.completed_books_count / habits.annual_goal) * 100))}
              className="w-full h-3 bg-muted rounded-full overflow-hidden border border-border"
            >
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
  );
};
