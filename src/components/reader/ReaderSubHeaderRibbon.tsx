'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Info, BookOpen, Sparkles, RotateCcw, ScrollText, Handshake } from 'lucide-react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { motionTokens } from '@/components/motion/motion-config';
import { getReaderTheme } from '@/config/reader-themes';
import { formatFellowScholarLabel, isPlaceholderUsername } from '@/stores/useFellowshipStore';
import { ScholarIdentityLink } from '@/components/profile/ScholarIdentityLink';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';

export interface ResumeNoticeData {
  chapterTitle: string;
  page: number;
  row?: number;
}

export interface SymposiumCompanionProgress {
  username: string;
  displayName: string;
  isPublic?: boolean;
  progress: number;
  currentChapterIndex: number;
}

export interface SymposiumMilestoneNoticeData {
  username: string;
  displayName: string;
  isPublic?: boolean;
  chapterIndex: number;
  progress: number;
}

export interface ReaderSubHeaderRibbonProps {
  bookId?: string | number;
  progress: number;
  totalChapters: number;
  currentChapterIndex: number;
  theme?: ReaderTheme;
  resumeNotice?: ResumeNoticeData | null;
  onRestart?: () => void;
  onDismissResume?: () => void;
  onOpenInfoModal?: () => void;
  symposiumCompanion?: SymposiumCompanionProgress | null;
  symposiumMilestoneNotice?: SymposiumMilestoneNoticeData | null;
  onDismissSymposiumMilestone?: () => void;
}

/**
 * Sub-header ribbon component rendering either the transient session resume notification,
 * a Literary Symposium milestone dispatch banner, or the default archival volume info,
 * section counter, progress pill, and companion progress micro-pill.
 */
export const ReaderSubHeaderRibbon: React.FC<ReaderSubHeaderRibbonProps> = ({
  bookId,
  progress,
  totalChapters,
  currentChapterIndex,
  theme = 'light',
  resumeNotice,
  onRestart,
  onDismissResume,
  onOpenInfoModal,
  symposiumCompanion,
  symposiumMilestoneNotice,
  onDismissSymposiumMilestone,
}) => {
  const activeTheme = getReaderTheme(theme);
  const [isRestartConfirmOpen, setIsRestartConfirmOpen] = useState(false);

  const resumeText = resumeNotice
    ? resumeNotice.chapterTitle.includes('Completed')
      ? `${resumeNotice.chapterTitle} • Page ${resumeNotice.page}`
      : `Resumed at ${resumeNotice.chapterTitle}, Page ${resumeNotice.page}${
          resumeNotice.row && resumeNotice.row > 1 ? ` • Line ${resumeNotice.row}` : ''
        }`
    : null;

  const milestoneText =
    !resumeNotice && symposiumMilestoneNotice
      ? `${symposiumMilestoneNotice.displayName || `@${symposiumMilestoneNotice.username}`} reached Section ${symposiumMilestoneNotice.chapterIndex + 1} (${Math.round(symposiumMilestoneNotice.progress)}%) in this Symposium`
      : null;

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {resumeNotice && resumeText ? (
          <motion.div
            key="resume-notice"
            role="status"
            aria-live="polite"
            data-testid="resume-notice"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
            className="w-full px-4 sm:px-6 md:px-8 py-1.5 border-t border-primary-500/30 flex items-center justify-between gap-3 text-xs font-mono bg-primary-500/10 text-foreground"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-primary-500 animate-pulse motion-reduce:animate-none shrink-0" />
              <span className="truncate font-medium" title={resumeText}>
                {resumeText}
              </span>
            </div>
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              {onRestart && (
                <button
                  type="button"
                  onClick={() => setIsRestartConfirmOpen(true)}
                  className="min-h-6 inline-flex items-center text-primary-600 dark:text-primary-400 sepia:text-amber-400 hover:underline font-mono text-[11px] uppercase tracking-wider font-bold cursor-pointer"
                >
                  Restart
                </button>
              )}
              {onDismissResume && (
                <button
                  type="button"
                  onClick={onDismissResume}
                  aria-label="Dismiss resume notice"
                  className="min-w-6 min-h-6 inline-flex items-center justify-center text-muted-foreground hover:text-foreground font-bold p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </motion.div>
        ) : symposiumMilestoneNotice && milestoneText ? (
          <motion.div
            key="symposium-milestone-banner"
            role="status"
            aria-live="polite"
            data-testid="symposium-milestone-banner"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
            className="w-full px-4 sm:px-6 md:px-8 py-1.5 border-t border-amber-500/30 flex items-center justify-between gap-3 text-xs font-mono bg-amber-500/10 text-foreground"
          >
            <div className="flex items-center gap-2 min-w-0">
              <ScrollText
                className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 sepia:text-amber-300 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate font-medium" title={milestoneText}>
                {milestoneText}
              </span>
            </div>
            {onDismissSymposiumMilestone && (
              <button
                type="button"
                onClick={onDismissSymposiumMilestone}
                aria-label="Dismiss symposium milestone notice"
                data-testid="dismiss-symposium-milestone-btn"
                className="min-w-6 min-h-6 inline-flex items-center justify-center text-muted-foreground hover:text-foreground font-bold p-1 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="default-ribbon"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: motionTokens.ease.fade }}
            className={`w-full px-4 sm:px-6 md:px-8 py-1.5 border-t ${activeTheme.border} flex items-center justify-center text-[10px] font-mono transition-colors duration-theme ${activeTheme.header}`}
          >
            <div className="flex items-center justify-center gap-2 min-w-0 flex-nowrap whitespace-nowrap">
              {bookId && (
                <button
                  type="button"
                  onClick={onOpenInfoModal}
                  className={`min-h-6 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shadow-xs transition-all cursor-pointer select-none active:scale-95 shrink-0 ${
                    theme === 'sepia'
                      ? 'border border-amber-500/30 text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 hover:border-amber-500/50'
                      : 'border border-primary-500/30 dark:border-primary-500/40 text-primary-600 dark:text-primary-400 bg-primary-500/10 hover:bg-primary-500/20 hover:border-primary-500/60'
                  }`}
                  title="View Gutenberg Public Domain Archive Information"
                  aria-label="View Gutenberg Archive Volume Info"
                >
                  <Info className="w-3 h-3 opacity-80 shrink-0" />
                  <span className="hidden sm:inline">Gutenberg </span>
                  <span>#{bookId}</span>
                </button>
              )}

              <span className={`opacity-40 shrink-0 ${activeTheme.textMuted}`}>•</span>

              {/* Section Micro-Pill */}
              <div
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono shrink-0 ${activeTheme.pill}`}
                title={`Current Section: Chapter ${currentChapterIndex + 1} of ${totalChapters}`}
              >
                <BookOpen className="w-3 h-3 opacity-75 shrink-0" />
                <span className="hidden sm:inline">Section </span>
                <span>
                  {currentChapterIndex + 1}/{totalChapters}
                </span>
              </div>

              <span className={`opacity-40 shrink-0 ${activeTheme.textMuted}`}>•</span>

              {/* Progress Micro-Pill */}
              <div
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono shrink-0 ${activeTheme.pill}`}
                title={`Overall Volume Progress: ${Math.round(progress)}%`}
              >
                <Sparkles
                  className={`w-3 h-3 shrink-0 ${
                    theme === 'sepia' ? 'text-amber-500' : 'text-primary-500'
                  }`}
                />
                <span>{Math.round(progress)}%</span>
                <span className="hidden sm:inline"> Progress</span>
              </div>

              {/* Companion Progress Micro-Pill (Dual Reading Symposium) */}
              {symposiumCompanion && (
                <>
                  <span className={`opacity-40 shrink-0 ${activeTheme.textMuted}`}>•</span>
                  <div
                    data-testid="symposium-companion-pill"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 sepia:text-amber-300 text-[10px] font-mono font-bold shrink-0"
                    title={`Symposium Fellow ${formatFellowScholarLabel(symposiumCompanion.displayName, symposiumCompanion.username)}: Section ${symposiumCompanion.currentChapterIndex + 1}, ${Math.round(symposiumCompanion.progress)}%`}
                  >
                    <Handshake className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">{Math.round(symposiumCompanion.progress)}%</span>
                    <span className="hidden sm:inline">
                      <ScholarIdentityLink
                        username={symposiumCompanion.username}
                        isPublic={symposiumCompanion.isPublic}
                        openInNewTab
                        testId="symposium-companion-profile-link"
                      >
                        {symposiumCompanion.displayName?.trim() || (!isPlaceholderUsername(symposiumCompanion.username) ? `@${symposiumCompanion.username}` : 'Fellow Scholar')}
                      </ScholarIdentityLink>
                      : Sec. {symposiumCompanion.currentChapterIndex + 1} ({Math.round(symposiumCompanion.progress)}%)
                    </span>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmActionModal
        isOpen={isRestartConfirmOpen}
        onClose={() => setIsRestartConfirmOpen(false)}
        onConfirm={() => {
          setIsRestartConfirmOpen(false);
          onRestart?.();
        }}
        title="Restart Volume"
        heading="Restart this volume from Page 1?"
        description="This will reset your current reading position back to the beginning of the book (0%). Your saved highlights and personal notes will remain untouched."
        confirmLabel="Restart Book"
        icon={<RotateCcw className="w-5 h-5" />}
        modalTestId="restart-volume-modal"
        dialogTestId="restart-volume-dialog"
        cancelTestId="cancel-restart-volume-btn"
        confirmTestId="confirm-restart-volume-btn"
      />
    </>
  );
};

