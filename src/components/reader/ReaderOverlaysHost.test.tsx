import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ReaderOverlaysHost, preloadReaderDrawers, type ReaderOverlaysHostProps } from './ReaderOverlaysHost';
import type { UseReaderSpeechReturn } from '@/hooks/reader/useReaderSpeech';

const baseSpeech: UseReaderSpeechReturn = {
  isSupported: true,
  isPlaying: false,
  isPaused: false,
  currentSentenceIndex: 0,
  totalSentences: 0,
  sentences: [],
  sentenceSpans: [],
  currentSentence: '',
  currentSentenceSpan: null,
  currentSentenceOffsetRatio: 0,
  rate: 1,
  availableVoices: [],
  naturalVoices: [],
  standardVoices: [],
  selectedVoice: null,
  play: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  skipNext: vi.fn(),
  skipPrev: vi.fn(),
  setRate: vi.fn(),
  setVoice: vi.fn(),
};

function makeProps(overrides: Partial<ReaderOverlaysHostProps> = {}): ReaderOverlaysHostProps {
  return {
    activeDrawer: null,
    isControlsOpen: false,
    isTocOpen: false,
    isSearchOpen: false,
    isTranslationsOpen: false,
    isSpeechOpen: false,
    isAnnotationsOpen: false,
    isCompletionModalOpen: false,
    isExitModalOpen: false,
    closeDrawer: vi.fn(),
    fontSize: 18,
    lineHeight: 1.7,
    fontFamily: 'serif',
    theme: 'light',
    brightness: 100,
    readingMode: 'paginated',
    columnWidth: 'normal',
    pageTransition: 'fade',
    onFontSizeChange: vi.fn(),
    onLineHeightChange: vi.fn(),
    onFontFamilyChange: vi.fn(),
    onThemeChange: vi.fn(),
    onBrightnessChange: vi.fn(),
    onReadingModeChange: vi.fn(),
    onColumnWidthChange: vi.fn(),
    onPageTransitionChange: vi.fn(),
    hasCustomDefaults: false,
    isAtReaderCustomDefaults: false,
    isAtReaderFactoryDefaults: true,
    performanceTier: 'high',
    onRevertToCustomDefaults: vi.fn(),
    onResetToFactoryDefaults: vi.fn(),
    exitBookmarkReminderEnabled: true,
    onExitBookmarkReminderChange: vi.fn(),
    chaptersWithPagination: [
      {
        id: 0,
        title: 'Chapter 1',
        displayTitle: 'Chapter 1',
        content: 'Hello world.',
        pages: ['Hello world.'],
        startPageNumber: 1,
        pageCount: 1,
      },
    ],
    activeChapterIndex: 0,
    bookTitle: 'Pride and Prejudice',
    onSelectChapter: vi.fn(),
    onSelectSearchMatch: vi.fn(),
    translations: [],
    isTranslationsLoading: false,
    onSelectTranslation: vi.fn(),
    speech: baseSpeech,
    onPlaySpeech: vi.fn(),
    onCloseSpeech: vi.fn(),
    onStartFromRemoteBookmark: vi.fn(),
    currentChapterPage: 1,
    activeChapterPageCount: 1,
    currentGlobalPage: 1,
    isPrevDisabled: true,
    isNextDisabled: true,
    selectionPopover: {
      isOpen: false,
      selectedText: '',
      position: null,
      activeAnnotation: null,
      fellowAnnotation: null,
      isFellowOnly: false,
    },
    canAdjustActivePopoverSelection: false,
    onSelectColor: vi.fn(),
    onSaveNote: vi.fn(),
    onDeletePopoverAnnotation: vi.fn(),
    onStartAdjustingSelection: vi.fn(),
    onDismissSelectionPopover: vi.fn(),
    bookAnnotations: [],
    bookFellowAnnotations: [],
    resolvedPinnedBookmark: null,
    isViewingPinnedBookmarkPage: false,
    onJumpToBookmark: vi.fn(),
    onClearBookmark: vi.fn(),
    hasActiveSymposium: false,
    symposiumCompanion: null,
    furthestReadPosition: { chapterIndex: 0, chapterPage: 1 },
    spoilerShieldEnabled: true,
    onToggleSpoilerShield: vi.fn(),
    onJumpToAnnotation: vi.fn(),
    onDeleteAnnotationById: vi.fn(),
    onUpdateAnnotationNote: vi.fn(),
    onSaveFellowAnnotation: vi.fn(),
    annotationToDelete: null,
    onCloseDeleteModal: vi.fn(),
    onConfirmDeleteAnnotation: vi.fn(),
    onDismissCompletionModal: vi.fn(),
    bookRating: null,
    onRateChange: vi.fn(),
    onOpenBookshelf: vi.fn(),
    onCloseExitModal: vi.fn(),
    onConfirmExitWithoutSaving: vi.fn(),
    onConfirmBookmarkAndExit: vi.fn(),
    isUnderThreshold: false,
    ...overrides,
  };
}

describe('ReaderOverlaysHost', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mounts zero secondary overlays while all flags are closed', () => {
    const { container } = render(<ReaderOverlaysHost {...makeProps()} />);
    expect(container.firstChild).toBeNull();
  });

  it('latches lazy overlay mounting once opened and supports preloadReaderDrawers()', async () => {
    await expect(preloadReaderDrawers()).resolves.toBeUndefined();

    const { rerender } = render(
      <ReaderOverlaysHost {...makeProps({ isCompletionModalOpen: true })} />
    );

    await waitFor(() => {
      expect(screen.getByText('Volume Finished!')).toBeInTheDocument();
    });

    // Latch keeps the overlay mounted for exit animation after close
    rerender(<ReaderOverlaysHost {...makeProps({ isCompletionModalOpen: false })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('mounts and renders TOC, controls, search, translations, speech, annotations, exit modal, delete modal, and selection popover overlays', async () => {
    const onConfirmDeleteAnnotation = vi.fn();
    const onConfirmExitWithoutSaving = vi.fn();

    const { rerender } = render(<ReaderOverlaysHost {...makeProps({ isTocOpen: true })} />);
    await waitFor(() => {
      expect(screen.getByText('Table of Contents')).toBeInTheDocument();
    });

    rerender(<ReaderOverlaysHost {...makeProps({ isControlsOpen: true, isRichMode: true, pageTransition: '3d' })} />);
    await waitFor(() => {
      expect(screen.getByLabelText('Reading Controls')).toBeInTheDocument();
      expect(screen.getByText('Fade on illustrated editions')).toBeInTheDocument();
    });

    rerender(<ReaderOverlaysHost {...makeProps({ isSearchOpen: true })} />);
    await waitFor(() => {
      expect(screen.getByLabelText('Search book text')).toBeInTheDocument();
    });

    rerender(<ReaderOverlaysHost {...makeProps({ isTranslationsOpen: true })} />);
    await waitFor(() => {
      expect(screen.getByLabelText('Language Editions & Translations')).toBeInTheDocument();
    });

    rerender(<ReaderOverlaysHost {...makeProps({ isSpeechOpen: true })} />);
    await waitFor(() => {
      expect(screen.getByLabelText('Read Aloud Narration Controls')).toBeInTheDocument();
    });

    rerender(<ReaderOverlaysHost {...makeProps({ isAnnotationsOpen: true })} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search highlights or notes...')).toBeInTheDocument();
    });

    rerender(
      <ReaderOverlaysHost
        {...makeProps({
          isExitModalOpen: true,
          onConfirmExitWithoutSaving,
        })}
      />
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Leave|Exit/i })).toBeInTheDocument();
    });

    rerender(
      <ReaderOverlaysHost
        {...makeProps({
          annotationToDelete: {
            id: 'ann-del-1',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Highlight text to delete',
            color: 'yellow',
            note: '',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          onConfirmDeleteAnnotation,
        })}
      />
    );
    await waitFor(() => {
      expect(screen.getByTestId('delete-single-note-dialog')).toBeInTheDocument();
    });

    rerender(
      <ReaderOverlaysHost
        {...makeProps({
          bookLanguage: 'en',
          selectionPopover: {
            isOpen: true,
            selectedText: 'perchance',
            position: { top: 120, left: 120 },
            activeAnnotation: null,
            fellowAnnotation: null,
            isFellowOnly: false,
          },
        })}
      />
    );
    await waitFor(() => {
      expect(screen.getByTestId('highlight-define-btn')).toBeInTheDocument();
    });

    rerender(
      <ReaderOverlaysHost
        {...makeProps({
          bookId: 1342,
          bookAuthor: 'Jane Austen',
          sharedQuoteText: 'It is a truth universally acknowledged.',
          onCloseQuoteShareModal: vi.fn(),
        })}
      />
    );
    await waitFor(() => {
      expect(screen.getByText('Share Quote Card')).toBeInTheDocument();
    });
  });

  it('Batch D (F-09.4): forwards manual companion refresh props to ReaderAnnotationsDrawer', async () => {
    const onRefreshFellowAnnotations = vi.fn();
    render(
      <ReaderOverlaysHost
        {...makeProps({
          isAnnotationsOpen: true,
          hasActiveSymposium: true,
          onRefreshFellowAnnotations,
          isRefreshingFellowAnnotations: false,
        })}
      />
    );

    const refreshBtn = await waitFor(() => screen.getByTestId('drawer-refresh-fellows-btn'));
    fireEvent.click(refreshBtn);
    expect(onRefreshFellowAnnotations).toHaveBeenCalledTimes(1);
  });
});
