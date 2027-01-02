'use client';

/**
 * @module src/components/reader/ReaderOverlaysHost
 * @scope Lazy `next/dynamic` secondary drawer and modal host for the Focus Reader (`ReaderControls`, `ReaderTocDrawer`, `ReaderSearchDrawer`, `ReaderLanguageDrawer`, `ReaderSpeechBar`, `TextHighlightPopover`, `ReaderAnnotationsDrawer`, `DeleteAnnotationModal`, `VolumeCompletionModal`, `ReaderExitBookmarkModal`, and quote-mode `ReaderShareModal`) plus `preloadReaderDrawers()` chunk pre-warming.
 * @invariant Keep all 11 secondary drawers/modals behind `next/dynamic(..., { ssr: false })` with render-phase open-latch `mountedDrawers` state so closed overlays incur zero initial hydration cost while preserving exit animations and state once opened; expose `preloadReaderDrawers()` for online idle and offline download pre-warming so offline reading never throws chunk load errors.
 * @rationale Isolating the 10-flag `mountedDrawers` latch and lazy overlay tree from `BookReaderClient` keeps the primary reading shell lighter and avoids re-rendering overlay orchestration boilerplate in the root workspace file.
 * @adr ADR-012, ADR-018, ADR-058, ADR-068, ADR-089, ADR-090
 */

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import type {
  ReaderTheme,
  ReaderFontFamily,
  ReaderPageLayout,
  ReaderPageTransition,
} from '@/stores/useReaderStore';
import type { Annotation, FellowAnnotation, HighlightColor } from '@/stores/useAnnotationStore';
import type { ChapterSection } from '@/lib/gutenberg-parser';
import type { BookSearchMatch } from '@/lib/in-book-search';
import type { BookTranslationOption } from '@/hooks/queries/useBookTranslations';
import type { UseReaderSpeechReturn } from '@/hooks/reader/useReaderSpeech';
import type { PerformanceTier } from '@/hooks/usePerformanceTier';
import type { ReaderDrawerType } from '@/hooks/reader/useReaderDrawers';
import type { DrawerPinnedBookmark } from '@/components/reader/ReaderAnnotationsDrawer';

const loadReaderTocDrawer = () =>
  import('@/components/reader/ReaderTocDrawer').then((mod) => mod.ReaderTocDrawer);
const loadReaderSearchDrawer = () =>
  import('@/components/reader/ReaderSearchDrawer').then((mod) => mod.ReaderSearchDrawer);
const loadReaderControls = () =>
  import('@/components/reader/ReaderControls').then((mod) => mod.ReaderControls);
const loadReaderLanguageDrawer = () =>
  import('@/components/reader/ReaderLanguageDrawer').then((mod) => mod.ReaderLanguageDrawer);
const loadReaderSpeechBar = () =>
  import('@/components/reader/ReaderSpeechBar').then((mod) => mod.ReaderSpeechBar);
const loadTextHighlightPopover = () =>
  import('@/components/reader/TextHighlightPopover').then((mod) => mod.TextHighlightPopover);
const loadReaderAnnotationsDrawer = () =>
  import('@/components/reader/ReaderAnnotationsDrawer').then((mod) => mod.ReaderAnnotationsDrawer);
const loadDeleteAnnotationModal = () =>
  import('@/components/reader/DeleteAnnotationModal').then((mod) => mod.DeleteAnnotationModal);
const loadVolumeCompletionModal = () =>
  import('@/components/reader/VolumeCompletionModal').then((mod) => mod.VolumeCompletionModal);
const loadReaderExitBookmarkModal = () =>
  import('@/components/reader/ReaderExitBookmarkModal').then((mod) => mod.ReaderExitBookmarkModal);
const loadReaderShareModal = () =>
  import('@/components/reader/ReaderShareModal').then((mod) => mod.ReaderShareModal);

const ReaderTocDrawer = dynamic(loadReaderTocDrawer, { ssr: false });
const ReaderSearchDrawer = dynamic(loadReaderSearchDrawer, { ssr: false });
const ReaderControls = dynamic(loadReaderControls, { ssr: false });
const ReaderLanguageDrawer = dynamic(loadReaderLanguageDrawer, { ssr: false });
const ReaderSpeechBar = dynamic(loadReaderSpeechBar, { ssr: false });
const TextHighlightPopover = dynamic(loadTextHighlightPopover, { ssr: false });
const ReaderAnnotationsDrawer = dynamic(loadReaderAnnotationsDrawer, { ssr: false });
const DeleteAnnotationModal = dynamic(loadDeleteAnnotationModal, { ssr: false });
const VolumeCompletionModal = dynamic(loadVolumeCompletionModal, { ssr: false });
const ReaderExitBookmarkModal = dynamic(loadReaderExitBookmarkModal, { ssr: false });
const ReaderShareModal = dynamic(loadReaderShareModal, { ssr: false });

/**
 * Pre-warms all secondary lazy-loaded reader drawer and modal chunks so offline
 * reading never fails with a chunk load error after downloading or opening online.
 */
export async function preloadReaderDrawers(): Promise<void> {
  await Promise.allSettled([
    loadReaderTocDrawer(),
    loadReaderSearchDrawer(),
    loadReaderControls(),
    loadReaderLanguageDrawer(),
    loadReaderSpeechBar(),
    loadTextHighlightPopover(),
    loadReaderAnnotationsDrawer(),
    loadDeleteAnnotationModal(),
    loadVolumeCompletionModal(),
    loadReaderExitBookmarkModal(),
  ]);
}

export interface ReaderOverlaysHostProps {
  activeDrawer: ReaderDrawerType | null;
  isControlsOpen: boolean;
  isTocOpen: boolean;
  isSearchOpen: boolean;
  isTranslationsOpen: boolean;
  isSpeechOpen: boolean;
  isAnnotationsOpen: boolean;
  isCompletionModalOpen: boolean;
  isExitModalOpen: boolean;
  closeDrawer: () => void;

  // Appearance & defaults
  fontSize: number;
  lineHeight: number;
  fontFamily: ReaderFontFamily;
  theme: ReaderTheme;
  brightness: number;
  readingMode: 'paginated' | 'scroll';
  columnWidth: 'narrow' | 'normal' | 'wide';
  pageTransition: ReaderPageTransition;
  pageLayout?: ReaderPageLayout;
  isSpreadViewport?: boolean;
  isSpreadActive?: boolean;
  isRichMode?: boolean;
  onFontSizeChange: (value: number) => void;
  onLineHeightChange: (value: number) => void;
  onFontFamilyChange: (value: ReaderFontFamily) => void;
  onThemeChange: (value: ReaderTheme) => void;
  onBrightnessChange: (value: number) => void;
  onReadingModeChange: (value: 'paginated' | 'scroll') => void;
  onColumnWidthChange: (value: 'narrow' | 'normal' | 'wide') => void;
  onPageTransitionChange: (value: ReaderPageTransition) => void;
  onPageLayoutChange?: (value: ReaderPageLayout) => void;
  hasCustomDefaults: boolean;
  isAtReaderCustomDefaults: boolean;
  isAtReaderFactoryDefaults: boolean;
  performanceTier: PerformanceTier;
  onRevertToCustomDefaults: () => void;
  onResetToFactoryDefaults: () => void;
  exitBookmarkReminderEnabled: boolean;
  onExitBookmarkReminderChange: (value: boolean) => void;
  singleKeyShortcutsEnabled?: boolean;
  onSingleKeyShortcutsChange?: (value: boolean) => void;

  // Navigation, search & editions
  chaptersWithPagination: ChapterSection[];
  activeChapterIndex: number;
  bookTitle: string;
  bookId?: string | number;
  bookAuthor?: string;
  bookLanguage?: string;
  onSelectChapter: (index: number) => void;
  onSelectSearchMatch: (chapterIndex: number, page: number) => void;
  onSelectSearchMatchDetail?: (match: BookSearchMatch, query: string) => void;
  translations: BookTranslationOption[];
  isTranslationsLoading: boolean;
  onSelectTranslation: (targetBookId: number) => void;

  // Read Aloud narration
  speech: UseReaderSpeechReturn;
  onPlaySpeech: () => void;
  onCloseSpeech: () => void;
  remoteBookmarkPage?: number;
  onStartFromRemoteBookmark: () => void;
  currentChapterPage: number;
  activeChapterPageCount: number;
  currentGlobalPage: number;
  isPrevDisabled: boolean;
  isNextDisabled: boolean;

  // Selection popover, annotations & bookmarks
  selectionPopover: {
    isOpen: boolean;
    selectedText: string;
    position: { top: number; left: number; bottom?: number } | null;
    activeAnnotation: Annotation | null;
    fellowAnnotation: FellowAnnotation | null;
    isFellowOnly: boolean;
  };
  canAdjustActivePopoverSelection: boolean;
  onSelectColor: (color: HighlightColor) => void;
  onSaveNote: (note: string, color?: HighlightColor) => void;
  onDeletePopoverAnnotation: () => void;
  onStartAdjustingSelection: (annotation: Annotation | null) => void;
  onDismissSelectionPopover: () => void;
  sharedQuoteText?: string | null;
  onShareQuote?: (quote: string) => void;
  onCloseQuoteShareModal?: () => void;
  bookAnnotations: Annotation[];
  bookFellowAnnotations: FellowAnnotation[];
  resolvedPinnedBookmark: DrawerPinnedBookmark | null;
  isViewingPinnedBookmarkPage: boolean;
  onJumpToBookmark: () => void;
  onClearBookmark: () => void;
  hasActiveSymposium: boolean;
  symposiumCompanion?: { username?: string; displayName?: string } | null;
  furthestReadPosition: { chapterIndex: number; chapterPage: number };
  spoilerShieldEnabled: boolean;
  onToggleSpoilerShield: (enabled: boolean) => void;
  onRefreshFellowAnnotations?: () => Promise<void> | void;
  isRefreshingFellowAnnotations?: boolean;
  onJumpToAnnotation: (chapterIndex: number, chapterPage: number, annotationId?: string) => void;
  onDeleteAnnotationById: (id: string) => void;
  onUpdateAnnotationNote: (id: string, note: string) => void;
  onSaveFellowAnnotation: (
    fellow: FellowAnnotation,
    note?: string,
    color?: HighlightColor
  ) => Promise<void> | void;

  // Delete confirmation modal
  annotationToDelete: Annotation | null;
  onCloseDeleteModal: () => void;
  onConfirmDeleteAnnotation: () => Promise<void>;

  // Completion & exit modals
  onDismissCompletionModal: () => void;
  bookRating: number | null;
  onRateChange: (rating: number | null) => void;
  onOpenBookshelf: () => void;
  onCloseExitModal: () => void;
  onConfirmExitWithoutSaving: () => void;
  onConfirmBookmarkAndExit: () => void;
  isUnderThreshold: boolean;
}

export const ReaderOverlaysHost: React.FC<ReaderOverlaysHostProps> = ({
  activeDrawer,
  isControlsOpen,
  isTocOpen,
  isSearchOpen,
  isTranslationsOpen,
  isSpeechOpen,
  isAnnotationsOpen,
  isCompletionModalOpen,
  isExitModalOpen,
  closeDrawer,
  fontSize,
  lineHeight,
  fontFamily,
  theme,
  brightness,
  readingMode,
  columnWidth,
  pageTransition,
  pageLayout,
  isSpreadViewport,
  isSpreadActive,
  isRichMode = false,
  onFontSizeChange,
  onLineHeightChange,
  onFontFamilyChange,
  onThemeChange,
  onBrightnessChange,
  onReadingModeChange,
  onColumnWidthChange,
  onPageTransitionChange,
  onPageLayoutChange,
  hasCustomDefaults,
  isAtReaderCustomDefaults,
  isAtReaderFactoryDefaults,
  onRevertToCustomDefaults,
  onResetToFactoryDefaults,
  exitBookmarkReminderEnabled,
  onExitBookmarkReminderChange,
  singleKeyShortcutsEnabled = true,
  onSingleKeyShortcutsChange,
  chaptersWithPagination,
  activeChapterIndex,
  bookTitle,
  bookId = 0,
  bookAuthor = '',
  bookLanguage,
  onSelectChapter,
  onSelectSearchMatch,
  onSelectSearchMatchDetail,
  translations,
  isTranslationsLoading,
  onSelectTranslation,
  speech,
  onPlaySpeech,
  onCloseSpeech,
  remoteBookmarkPage,
  onStartFromRemoteBookmark,
  currentChapterPage,
  activeChapterPageCount,
  currentGlobalPage,
  isPrevDisabled,
  isNextDisabled,
  selectionPopover,
  canAdjustActivePopoverSelection,
  onSelectColor,
  onSaveNote,
  onDeletePopoverAnnotation,
  onStartAdjustingSelection,
  onDismissSelectionPopover,
  sharedQuoteText = null,
  onShareQuote,
  onCloseQuoteShareModal,
  bookAnnotations,
  bookFellowAnnotations,
  resolvedPinnedBookmark,
  isViewingPinnedBookmarkPage,
  onJumpToBookmark,
  onClearBookmark,
  hasActiveSymposium,
  symposiumCompanion,
  furthestReadPosition,
  spoilerShieldEnabled,
  onToggleSpoilerShield,
  onRefreshFellowAnnotations,
  isRefreshingFellowAnnotations = false,
  onJumpToAnnotation,
  onDeleteAnnotationById,
  onUpdateAnnotationNote,
  onSaveFellowAnnotation,
  annotationToDelete,
  onCloseDeleteModal,
  onConfirmDeleteAnnotation,
  onDismissCompletionModal,
  bookRating,
  onRateChange,
  onOpenBookshelf,
  onCloseExitModal,
  onConfirmExitWithoutSaving,
  onConfirmBookmarkAndExit,
  isUnderThreshold,
}) => {
  const isPopoverOpen = selectionPopover.isOpen && !activeDrawer;
  const isDeleteModalOpen = annotationToDelete !== null;
  const isQuoteShareOpen = Boolean(sharedQuoteText && sharedQuoteText.trim().length > 0);

  const [mountedDrawers, setMountedDrawers] = useState({
    controls: false,
    toc: false,
    search: false,
    translations: false,
    speech: false,
    popover: false,
    annotations: false,
    deleteModal: false,
    completion: false,
    exitModal: false,
    quoteShare: false,
  });

  if (
    (isControlsOpen && !mountedDrawers.controls) ||
    (isTocOpen && !mountedDrawers.toc) ||
    (isSearchOpen && !mountedDrawers.search) ||
    (isTranslationsOpen && !mountedDrawers.translations) ||
    (isSpeechOpen && !mountedDrawers.speech) ||
    (isPopoverOpen && !mountedDrawers.popover) ||
    (isAnnotationsOpen && !mountedDrawers.annotations) ||
    (isDeleteModalOpen && !mountedDrawers.deleteModal) ||
    (isCompletionModalOpen && !mountedDrawers.completion) ||
    (isExitModalOpen && !mountedDrawers.exitModal) ||
    (isQuoteShareOpen && !mountedDrawers.quoteShare)
  ) {
    setMountedDrawers((prev) => ({
      controls: prev.controls || isControlsOpen,
      toc: prev.toc || isTocOpen,
      search: prev.search || isSearchOpen,
      translations: prev.translations || isTranslationsOpen,
      speech: prev.speech || isSpeechOpen,
      popover: prev.popover || isPopoverOpen,
      annotations: prev.annotations || isAnnotationsOpen,
      deleteModal: prev.deleteModal || isDeleteModalOpen,
      completion: prev.completion || isCompletionModalOpen,
      exitModal: prev.exitModal || isExitModalOpen,
      quoteShare: prev.quoteShare || isQuoteShareOpen,
    }));
  }

  return (
    <>
      {/* Floating Appearance & Typography Controls Popover */}
      {(isControlsOpen || mountedDrawers.controls) && (
        <ReaderControls
          isOpen={isControlsOpen}
          onClose={closeDrawer}
          fontSize={fontSize}
          onFontSizeChange={onFontSizeChange}
          lineHeight={lineHeight}
          onLineHeightChange={onLineHeightChange}
          fontFamily={fontFamily}
          onFontFamilyChange={onFontFamilyChange}
          theme={theme}
          onThemeChange={onThemeChange}
          brightness={brightness}
          onBrightnessChange={onBrightnessChange}
          readingMode={readingMode}
          onReadingModeChange={onReadingModeChange}
          columnWidth={columnWidth}
          onColumnWidthChange={onColumnWidthChange}
          pageTransition={pageTransition}
          onPageTransitionChange={onPageTransitionChange}
          pageLayout={pageLayout}
          onPageLayoutChange={onPageLayoutChange}
          isSpreadViewport={isSpreadViewport}
          isSpreadActive={isSpreadActive}
          isRichMode={isRichMode}
          hasCustomDefaults={hasCustomDefaults}
          isAtCustomDefaults={isAtReaderCustomDefaults}
          isAtFactoryDefaults={isAtReaderFactoryDefaults}
          onRevertToCustomDefaults={onRevertToCustomDefaults}
          onResetToFactoryDefaults={onResetToFactoryDefaults}
          exitBookmarkReminderEnabled={exitBookmarkReminderEnabled}
          onExitBookmarkReminderChange={onExitBookmarkReminderChange}
          singleKeyShortcutsEnabled={singleKeyShortcutsEnabled}
          onSingleKeyShortcutsChange={onSingleKeyShortcutsChange}
        />
      )}

      {/* Slide-out Table of Contents Drawer */}
      {(isTocOpen || mountedDrawers.toc) && (
        <ReaderTocDrawer
          isOpen={isTocOpen}
          onClose={closeDrawer}
          chapters={chaptersWithPagination}
          activeChapterIndex={activeChapterIndex}
          onSelectChapter={onSelectChapter}
          bookTitle={bookTitle}
          theme={theme}
        />
      )}

      {/* Slide-out In-Book Full-Text Search Drawer */}
      {(isSearchOpen || mountedDrawers.search) && (
        <ReaderSearchDrawer
          isOpen={isSearchOpen}
          onClose={closeDrawer}
          chapters={chaptersWithPagination}
          fontSize={fontSize}
          onSelectMatch={onSelectSearchMatch}
          onSelectMatchDetail={onSelectSearchMatchDetail}
          bookTitle={bookTitle}
          theme={theme}
        />
      )}

      {/* Slide-out Language Editions & Translations Drawer */}
      {(isTranslationsOpen || mountedDrawers.translations) && (
        <ReaderLanguageDrawer
          isOpen={isTranslationsOpen}
          onClose={closeDrawer}
          translations={translations}
          isLoading={isTranslationsLoading}
          onSelectTranslation={onSelectTranslation}
          theme={theme}
        />
      )}

      {/* Floating Read Aloud Audio Narration Mini-Bar */}
      {(isSpeechOpen || mountedDrawers.speech) && (
        <ReaderSpeechBar
          speech={speech}
          isOpen={isSpeechOpen}
          isDrawerOpen={Boolean(activeDrawer)}
          onPlay={onPlaySpeech}
          onClose={onCloseSpeech}
          remoteBookmarkPage={remoteBookmarkPage}
          onStartFromRemoteBookmark={onStartFromRemoteBookmark}
          theme={theme}
          bookTitle={bookTitle}
          currentPage={currentChapterPage}
          totalPages={activeChapterPageCount}
          isPrevDisabled={isPrevDisabled}
          isNextDisabled={isNextDisabled}
        />
      )}

      {/* Text Highlight & Annotations Floating Contextual Popover */}
      {(isPopoverOpen || mountedDrawers.popover) && (
        <TextHighlightPopover
          isOpen={isPopoverOpen}
          selectedText={selectionPopover.selectedText}
          position={selectionPopover.position}
          activeColor={selectionPopover.activeAnnotation?.color}
          existingNote={selectionPopover.activeAnnotation?.note}
          existingAnnotationId={selectionPopover.activeAnnotation?.id}
          fellowAnnotation={selectionPopover.fellowAnnotation}
          isFellowOnly={selectionPopover.isFellowOnly}
          isSpeechOpen={isSpeechOpen}
          bookLanguage={bookLanguage}
          onSelectColor={onSelectColor}
          onSaveNote={onSaveNote}
          onDelete={onDeletePopoverAnnotation}
          onAdjustSelection={
            canAdjustActivePopoverSelection
              ? () => onStartAdjustingSelection(selectionPopover.activeAnnotation)
              : undefined
          }
          onShareQuote={
            onShareQuote && selectionPopover.selectedText.trim().length > 0
              ? () => {
                  const quoteText = selectionPopover.selectedText.trim();
                  onDismissSelectionPopover();
                  onShareQuote(quoteText);
                }
              : undefined
          }
          onClose={onDismissSelectionPopover}
          theme={theme}
        />
      )}

      {/* Slide-out Annotations & Highlights Drawer */}
      {(isAnnotationsOpen || mountedDrawers.annotations) && (
        <ReaderAnnotationsDrawer
          isOpen={isAnnotationsOpen}
          onClose={closeDrawer}
          annotations={bookAnnotations}
          fellowAnnotations={bookFellowAnnotations}
          pinnedBookmark={resolvedPinnedBookmark}
          isViewingPinnedBookmarkPage={isViewingPinnedBookmarkPage}
          onJumpToBookmark={onJumpToBookmark}
          onClearBookmark={onClearBookmark}
          hasActiveSymposium={hasActiveSymposium}
          symposiumCompanionUsername={symposiumCompanion?.username}
          symposiumCompanionDisplayName={symposiumCompanion?.displayName}
          activeChapterIndex={activeChapterIndex}
          activeChapterPage={currentChapterPage}
          furthestChapterIndex={furthestReadPosition.chapterIndex}
          furthestChapterPage={furthestReadPosition.chapterPage}
          spoilerShieldEnabled={spoilerShieldEnabled}
          onToggleSpoilerShield={onToggleSpoilerShield}
          onRefreshFellowAnnotations={onRefreshFellowAnnotations}
          isRefreshingFellowAnnotations={isRefreshingFellowAnnotations}
          bookTitle={bookTitle}
          theme={theme}
          onJumpToAnnotation={onJumpToAnnotation}
          onDeleteAnnotation={onDeleteAnnotationById}
          onUpdateNote={onUpdateAnnotationNote}
          onSaveFellowAnnotation={onSaveFellowAnnotation}
        />
      )}

      {/* Delete Single Annotation Confirmation Modal */}
      {(isDeleteModalOpen || mountedDrawers.deleteModal) && (
        <DeleteAnnotationModal
          isOpen={isDeleteModalOpen}
          onClose={onCloseDeleteModal}
          onConfirm={onConfirmDeleteAnnotation}
          annotation={annotationToDelete}
          theme={theme}
          backdropClassName="bg-black/40 backdrop-blur-xs"
        />
      )}

      {/* Volume Completion Modal */}
      {(isCompletionModalOpen || mountedDrawers.completion) && (
        <VolumeCompletionModal
          isOpen={isCompletionModalOpen}
          onClose={onDismissCompletionModal}
          bookTitle={bookTitle}
          bookRating={bookRating}
          onRateChange={onRateChange}
          onOpenBookshelf={onOpenBookshelf}
          theme={theme}
        />
      )}

      {/* Exit Bookmark Discovery & Reminder Modal */}
      {(isExitModalOpen || mountedDrawers.exitModal) && (
        <ReaderExitBookmarkModal
          isOpen={isExitModalOpen}
          onClose={onCloseExitModal}
          onConfirmExitWithoutSaving={onConfirmExitWithoutSaving}
          onConfirmBookmarkAndExit={onConfirmBookmarkAndExit}
          bookTitle={bookTitle}
          currentPage={currentGlobalPage}
          isUnderThreshold={isUnderThreshold}
          theme={theme}
          backdropClassName="bg-black/40 backdrop-blur-xs"
          initialReminderEnabled={exitBookmarkReminderEnabled}
          onToggleReminder={onExitBookmarkReminderChange}
        />
      )}

      {/* Quote Share Card Modal */}
      {(isQuoteShareOpen || mountedDrawers.quoteShare) && onCloseQuoteShareModal && (
        <ReaderShareModal
          isOpen={isQuoteShareOpen}
          onClose={onCloseQuoteShareModal}
          bookId={bookId}
          title={bookTitle}
          author={bookAuthor}
          theme={theme}
          quote={sharedQuoteText || undefined}
          allowProgressToggle={false}
          showSymposiumSection={false}
          titleLabel="Share Quote Card"
          cardKindLabel="quote card"
          layout="modal"
        />
      )}
    </>
  );
};
