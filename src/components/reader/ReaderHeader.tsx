'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  Globe,
  List,
  Search,
  Sliders,
  Share2,
  Headphones,
  Highlighter,
  type LucideIcon,
} from 'lucide-react';
import { ThemeIcon } from '@/components/ui/ThemeIcon';

const SymposiumInviteModal = dynamic(
  () => import('@/components/symposium/SymposiumInviteModal').then((mod) => mod.SymposiumInviteModal),
  { ssr: false }
);

interface ReaderHeaderToolAction {
  id: string;
  label: string;
  icon: LucideIcon;
  ariaLabel: string;
  title?: string;
  isOpen: boolean;
  onClick: () => void;
  desktopTestId?: string;
  desktopBadge?: React.ReactNode;
}
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme, NEXT_READER_THEME } from '@/config/reader-themes';
import { ROUTES } from '@/config/routes';
import { BOOKMARK_DRAWER_TOKEN } from '@/config/annotation-tokens';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import type { BookTranslationOption } from '@/hooks/queries/useBookTranslations';
import { GutenbergInfoModal } from './GutenbergInfoModal';
import { ReaderShareModal } from './ReaderShareModal';
import {
  CopyBookLinkIndicator,
  CopyBookLinkBlock,
} from '@/components/ui/CursorTooltip';
import {
  ReaderSubHeaderRibbon,
  type SymposiumCompanionProgress,
  type SymposiumMilestoneNoticeData,
} from './ReaderSubHeaderRibbon';

export interface ResumeNoticeData {
  chapterTitle: string;
  page: number;
  row?: number;
}

export interface ReaderHeaderProps {
  title: string;
  author: string;
  bookId: string | number;
  progress: number;
  onBack: () => void;
  isTocOpen: boolean;
  onToggleToc: () => void;
  isSearchOpen?: boolean;
  onToggleSearch?: () => void;
  isControlsOpen: boolean;
  onToggleControls: () => void;
  isTranslationsOpen?: boolean;
  onToggleTranslations?: () => void;
  isSpeechOpen?: boolean;
  onToggleSpeech?: () => void;
  isAnnotationsOpen?: boolean;
  onToggleAnnotations?: () => void;
  annotationsCount?: number;
  hasPinnedBookmark?: boolean;
  theme?: ReaderTheme;
  totalChapters?: number;
  currentChapterIndex?: number;
  onThemeChange?: (theme: ReaderTheme) => void;
  resumeNotice?: ResumeNoticeData | null;
  onRestart?: () => void;
  onDismissResume?: () => void;
  translations?: BookTranslationOption[];
  isTranslationsLoading?: boolean;
  onSelectTranslation?: (bookId: number) => void;
  symposiumCompanion?: SymposiumCompanionProgress | null;
  symposiumMilestoneNotice?: SymposiumMilestoneNoticeData | null;
  onDismissSymposiumMilestone?: () => void;
  isHidden?: boolean;
}

export const ReaderHeader: React.FC<ReaderHeaderProps> = ({
  title,
  author,
  bookId,
  progress,
  onBack,
  isTocOpen,
  onToggleToc,
  isSearchOpen = false,
  onToggleSearch,
  isControlsOpen,
  onToggleControls,
  isTranslationsOpen = false,
  onToggleTranslations,
  isSpeechOpen = false,
  onToggleSpeech,
  isAnnotationsOpen = false,
  onToggleAnnotations,
  annotationsCount = 0,
  hasPinnedBookmark = false,
  theme = 'light',
  totalChapters = 1,
  currentChapterIndex = 0,
  onThemeChange,
  resumeNotice,
  onRestart,
  onDismissResume,
  translations,
  isTranslationsLoading: _isTranslationsLoading,
  onSelectTranslation: _onSelectTranslation,
  symposiumCompanion,
  symposiumMilestoneNotice,
  onDismissSymposiumMilestone,
  isHidden = false,
}) => {
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isInfoCardOpen, setIsInfoCardOpen] = useState(false);
  const [isSymposiumModalOpen, setIsSymposiumModalOpen] = useState(false);
  const [hasOpenedSymposiumModal, setHasOpenedSymposiumModal] = useState(false);
  const activeTheme = getReaderTheme(theme);

  const currentBookLang =
    translations?.find((t) => t.isCurrent)?.languageCode.toUpperCase() || 'EN';
  const languageButtonLabel = currentBookLang;
  const languageButtonTitle = `Language Editions (${currentBookLang})`;

  const handleShare = () => {
    setIsShareModalOpen((prev) => !prev);
  };

  const numericId = typeof bookId === 'number' ? bookId : parseInt(String(bookId), 10);
  const featuredFixture = !isNaN(numericId) && numericId > 0
    ? FEATURED_HERO_BOOKS.find((f) => f.id === numericId)
    : undefined;

  const displayTitle = (
    title ||
    featuredFixture?.title ||
    (bookId ? `Volume #${bookId}` : 'Public Domain Classic')
  )
    .replace(/\s+/g, ' ')
    .trim();

  const resolvedAuthor = (!isPlaceholderAuthor(author) ? author : '') || featuredFixture?.author || '';
  const displayAuthor = resolvedAuthor.replace(/\s+/g, ' ').trim();

  const toolActions: ReaderHeaderToolAction[] = [
    {
      id: 'toc',
      label: 'Contents',
      icon: List,
      ariaLabel: 'Table of Contents',
      isOpen: isTocOpen,
      onClick: onToggleToc,
      desktopBadge:
        totalChapters > 1 ? (
          <span className="text-[10px] opacity-70">
            ({currentChapterIndex + 1}/{totalChapters})
          </span>
        ) : undefined,
    },
    ...(onToggleSearch
      ? [
          {
            id: 'search',
            label: 'Search',
            icon: Search,
            ariaLabel: 'Search in Book',
            title: 'Search phrase, character, or quote (Ctrl+F)',
            isOpen: isSearchOpen,
            onClick: onToggleSearch,
          },
        ]
      : []),
    ...(onToggleSpeech
      ? [
          {
            id: 'speech',
            label: 'Listen',
            icon: Headphones,
            ariaLabel: 'Read Aloud Narration',
            title: 'Listen to book with Read Aloud text-to-speech',
            isOpen: isSpeechOpen,
            onClick: onToggleSpeech,
          },
        ]
      : []),
    ...(onToggleAnnotations
      ? [
          {
            id: 'annotations',
            label: 'Notes',
            icon: Highlighter,
            ariaLabel: 'Notes & Highlights',
            title: hasPinnedBookmark
              ? 'View notes, highlights, and pinned bookmark'
              : 'View notes and highlighted passages',
            isOpen: isAnnotationsOpen,
            onClick: onToggleAnnotations,
            desktopTestId: 'reader-annotations-toggle-btn',
            desktopBadge:
              annotationsCount > 0 || hasPinnedBookmark ? (
                <span className="inline-flex items-center gap-1">
                  {annotationsCount > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                        theme === 'sepia'
                          ? isAnnotationsOpen
                            ? 'bg-[#2b1d16]/20 text-[#2b1d16]'
                            : 'bg-amber-500/20 text-amber-400'
                          : isAnnotationsOpen
                          ? 'bg-primary-foreground/20 text-inherit'
                          : 'bg-primary/10 text-primary'
                      }`}
                    >
                      {annotationsCount}
                    </span>
                  )}
                  {hasPinnedBookmark && (
                    <span
                      data-testid="reader-annotations-bookmark-dot"
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full ${
                        theme === 'sepia' && isAnnotationsOpen
                          ? 'bg-[#2b1d16]'
                          : BOOKMARK_DRAWER_TOKEN.dotClass
                      }`}
                    />
                  )}
                </span>
              ) : undefined,
          },
        ]
      : []),
    {
      id: 'controls',
      label: 'Aa',
      icon: Sliders,
      ariaLabel: 'Typography & Theme Controls',
      isOpen: isControlsOpen,
      onClick: onToggleControls,
    },
  ];

  return (
    <>
      <header
        data-bars-hidden={isHidden ? 'true' : 'false'}
        aria-hidden={isHidden || undefined}
        inert={isHidden || undefined}
        className={`fixed top-0 inset-x-0 z-[10000] shrink-0 pt-[env(safe-area-inset-top,0px)] border-b transition-[transform,opacity,background-color,border-color,color] duration-300 ease-in-out ${activeTheme.header} ${
          isHidden ? '-translate-y-full opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
        }`}
      >
        {/* Main Header Bar: Title, Author, Navigation & Global Controls */}
        <div className="w-full px-4 sm:px-6 md:px-8 py-2.5 min-h-[3.5rem] flex items-center justify-between gap-3 sm:gap-4 relative">
          
          {/* Left: Back Button & Book Title / Author with Subtle Trailing Fade */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
            <Link
              href={ROUTES.HOME}
              prefetch={false}
              onClick={(e) => {
                if (onBack) {
                  e.preventDefault();
                  onBack();
                }
              }}
              className={`p-2 rounded-lg border shrink-0 transition-all cursor-pointer active:scale-95 shadow-2xs ${activeTheme.button}`}
              aria-label="Back to Catalog"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <CopyBookLinkBlock
              bookId={bookId}
              testId={`reader-header-copy-meta-${bookId}`}
              tooltipText={
                displayAuthor ? `${displayTitle} — by ${displayAuthor}` : displayTitle
              }
              ariaLabel={`Copy link to ${displayTitle}${displayAuthor ? ` by ${displayAuthor}` : ''}`}
              className="relative min-w-0 flex-1 flex flex-col justify-center overflow-hidden select-text pr-2 rounded-md -mx-1 px-1 py-0.5 hover:bg-muted/40"
            >
              <p className="text-sm font-serif font-bold truncate text-foreground group-hover/copy:text-primary transition-colors leading-tight select-text">
                {displayTitle}
              </p>
              <div className="flex items-center min-w-0">
                {displayAuthor && (
                  <span className={`text-xs font-mono truncate select-text ${activeTheme.textMuted}`}>
                    by {displayAuthor}
                  </span>
                )}
                <CopyBookLinkIndicator bookId={bookId} />
              </div>
            </CopyBookLinkBlock>
          </div>

          {/* Right: Desktop Direct Tool Row (Hidden on mobile & tablet screens < 1024px) */}
          <div className="hidden lg:flex items-center gap-1.5 sm:gap-2 shrink-0">
            
            {/* Standard Tool Drawer Toggles */}
            {toolActions.map((action) => (
              <button
                key={action.id}
                type="button"
                data-testid={action.desktopTestId}
                onClick={action.onClick}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer active:scale-95 ${
                  action.isOpen ? activeTheme.activePill : activeTheme.button
                }`}
                aria-label={action.ariaLabel}
                aria-expanded={action.isOpen}
                title={action.title}
              >
                <action.icon className="w-3.5 h-3.5" />
                <span className="inline">{action.label}</span>
                {action.desktopBadge}
              </button>
            ))}

            {/* Language & Translations Drawer Trigger */}
            {translations && translations.length > 0 && onToggleTranslations && (
              <button
                type="button"
                onClick={onToggleTranslations}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer active:scale-95 ${
                  isTranslationsOpen ? activeTheme.activePill : activeTheme.button
                }`}
                aria-label="Language Editions & Translations"
                aria-expanded={isTranslationsOpen}
                title={languageButtonTitle}
                data-testid="lang-dropdown-button"
              >
                <div className="relative flex items-center justify-center">
                  <Globe
                    className={`w-3.5 h-3.5 shrink-0 ${
                      theme === 'sepia'
                        ? isTranslationsOpen
                          ? 'text-[#2b1d16]'
                          : 'text-amber-500'
                        : 'text-primary'
                    }`}
                  />
                </div>
                <span className="inline font-bold">
                  {languageButtonLabel}
                </span>
                {translations.length > 1 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold border transition-colors ${
                      theme === 'sepia'
                        ? isTranslationsOpen
                          ? 'bg-[#2b1d16]/20 text-[#2b1d16] border-transparent'
                          : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                        : isTranslationsOpen
                        ? 'bg-primary-foreground/20 text-inherit border-transparent'
                        : 'bg-primary/10 text-primary border-primary/20'
                    }`}
                  >
                    {translations.length}
                  </span>
                )}
              </button>
            )}

            {/* 3-Way Universal Theme Switcher (Light -> Sepia -> Dark) */}
            {onThemeChange && (
              <button
                type="button"
                onClick={() => onThemeChange(NEXT_READER_THEME[theme])}
                aria-label={`Current theme: ${theme}. Click to switch theme.`}
                title={`Current theme: ${theme === 'light' ? 'Light' : theme === 'sepia' ? 'Sepia' : 'Dark'}. Click to cycle theme.`}
                className={`p-2 rounded-lg border shrink-0 transition-colors cursor-pointer active:scale-95 shadow-2xs ${activeTheme.button}`}
              >
                <ThemeIcon theme={theme} className="w-4 h-4" tone="cycle" />
              </button>
            )}

            {/* Share Book & Reading Card Modal Trigger */}
            <button
              type="button"
              onClick={handleShare}
              className={`p-2 rounded-lg border shrink-0 transition-colors cursor-pointer active:scale-95 shadow-2xs ${
                isShareModalOpen ? activeTheme.activePill : activeTheme.button
              }`}
              aria-label="Share Book & Reading Card"
              aria-haspopup="dialog"
              aria-expanded={isShareModalOpen}
              title="Share Book & Reading Card"
              data-testid="reader-share-button"
            >
              <Share2 className="w-4 h-4" />
            </button>

          </div>

          {/* Right: Mobile & Tablet Share Action (< 1024px — Opens Share & Reading Card Sheet) */}
          <div className="lg:hidden flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleShare}
              className={`p-2 rounded-lg border shrink-0 transition-all cursor-pointer active:scale-95 shadow-2xs ${
                isShareModalOpen ? activeTheme.activePill : activeTheme.button
              }`}
              aria-label="Share Book & Reading Card"
              aria-haspopup="dialog"
              aria-expanded={isShareModalOpen}
              title="Share Book & Reading Card"
              data-testid="mobile-reader-share-btn"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>

        </div>

        {/* Sub-Header Ribbon: Integrated Resume Notice or Default Metadata Ribbon */}
        <ReaderSubHeaderRibbon
          bookId={bookId}
          progress={progress}
          totalChapters={totalChapters}
          currentChapterIndex={currentChapterIndex}
          theme={theme}
          resumeNotice={resumeNotice}
          onRestart={onRestart}
          onDismissResume={onDismissResume}
          onOpenInfoModal={() => setIsInfoCardOpen(true)}
          symposiumCompanion={symposiumCompanion}
          symposiumMilestoneNotice={symposiumMilestoneNotice}
          onDismissSymposiumMilestone={onDismissSymposiumMilestone}
        />
      </header>

      {/* Gutenberg Archive Metadata Modal */}
      <GutenbergInfoModal
        isOpen={isInfoCardOpen}
        onClose={() => setIsInfoCardOpen(false)}
        bookId={bookId}
        title={displayTitle}
        author={displayAuthor}
        theme={theme}
      />

      {/* Social Share & Reading Card Export Modal */}
      <ReaderShareModal
        key={isShareModalOpen ? `share-open-${theme}` : 'share-closed'}
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        bookId={bookId}
        title={displayTitle}
        author={displayAuthor}
        theme={theme}
        progress={progress}
        currentChapterIndex={currentChapterIndex}
        totalChapters={totalChapters}
        symposiumCompanion={symposiumCompanion}
        onOpenSymposiumModal={() => {
          setIsShareModalOpen(false);
          setHasOpenedSymposiumModal(true);
          setIsSymposiumModalOpen(true);
        }}
      />

      {hasOpenedSymposiumModal && !isNaN(numericId) && numericId > 0 && (
        <SymposiumInviteModal
          isOpen={isSymposiumModalOpen}
          onClose={() => setIsSymposiumModalOpen(false)}
          bookId={numericId}
          bookTitle={displayTitle}
        />
      )}
    </>
  );
};
