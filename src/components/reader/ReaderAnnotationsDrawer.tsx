'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Highlighter, Search, BookOpen, Shield, Unlock, RefreshCw } from 'lucide-react';
import { ReaderDrawerShell } from './ReaderDrawerShell';
import { ReaderDrawerBookmarkCard } from './ReaderDrawerBookmarkCard';
import { ReaderAnnotationCard } from './ReaderAnnotationCard';
import type { Annotation, FellowAnnotation, HighlightColor, MarginaliaSourceFilter } from '@/stores/useAnnotationStore';
import {
  isFellowAnnotation,
  isFellowAnnotationVisibleUnderShield,
  filterAndPairAnnotationsBySource,
  resolveSpoilerShieldBoundary,
  type AnyAnnotation,
} from '@/lib/reader-annotator';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { ANNOTATION_COLOR_LIST, BOOKMARK_DRAWER_TOKEN } from '@/config/annotation-tokens';
import { attachHorizontalDragAndWheelScroll } from '@/lib/scroll-utils';
import { DeleteAnnotationModal } from './DeleteAnnotationModal';
import { ContentCrossfade } from '@/components/motion/ContentCrossfade';

export interface DrawerPinnedBookmark {
  chapterIndex: number;
  chapterPage: number;
  bookmarkRow: number;
  bookmarkText?: string;
  chapterTitle?: string;
}

export type DrawerFilterColor = HighlightColor | 'bookmark' | 'all';

export interface ReaderAnnotationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  annotations: Annotation[];
  fellowAnnotations?: FellowAnnotation[];
  pinnedBookmark?: DrawerPinnedBookmark | null;
  isViewingPinnedBookmarkPage?: boolean;
  onJumpToBookmark?: () => void;
  onClearBookmark?: () => void;
  hasActiveSymposium?: boolean;
  symposiumCompanionUsername?: string;
  symposiumCompanionDisplayName?: string;
  activeChapterIndex?: number;
  activeChapterPage?: number;
  furthestChapterIndex?: number;
  furthestChapterPage?: number;
  marginaliaSourceFilter?: MarginaliaSourceFilter;
  onSourceFilterChange?: (filter: MarginaliaSourceFilter) => void;
  spoilerShieldEnabled?: boolean;
  onToggleSpoilerShield?: (enabled: boolean) => void;
  onRefreshFellowAnnotations?: () => Promise<void> | void;
  isRefreshingFellowAnnotations?: boolean;
  bookTitle?: string;
  theme?: ReaderTheme;
  onJumpToAnnotation: (chapterIndex: number, chapterPage: number, annotationId?: string) => void;
  onDeleteAnnotation: (id: string) => void;
  onUpdateNote: (id: string, note: string) => void;
  onSaveFellowAnnotation?: (fellow: FellowAnnotation, note?: string, color?: HighlightColor) => Promise<void> | void;
}

export type DrawerDisplayItem = AnyAnnotation & {
  pairedFellowAnnotation?: FellowAnnotation;
  matchingOwnAnnotation?: Annotation;
};

export const ReaderAnnotationsDrawer: React.FC<ReaderAnnotationsDrawerProps> = ({
  isOpen,
  onClose,
  annotations,
  fellowAnnotations = [],
  pinnedBookmark = null,
  isViewingPinnedBookmarkPage = false,
  onJumpToBookmark,
  onClearBookmark,
  hasActiveSymposium = false,
  symposiumCompanionUsername,
  symposiumCompanionDisplayName,
  activeChapterIndex = 0,
  activeChapterPage,
  furthestChapterIndex,
  furthestChapterPage,
  marginaliaSourceFilter,
  onSourceFilterChange,
  spoilerShieldEnabled,
  onToggleSpoilerShield,
  onRefreshFellowAnnotations,
  isRefreshingFellowAnnotations = false,
  bookTitle,
  theme = 'light',
  onJumpToAnnotation,
  onDeleteAnnotation,
  onUpdateNote,
  onSaveFellowAnnotation,
}) => {
  const activeTheme = getReaderTheme(theme);
  const [selectedColorFilter, setSelectedColorFilter] = useState<DrawerFilterColor>('all');
  const [localSourceFilter, setLocalSourceFilter] = useState<MarginaliaSourceFilter>('all');
  const [localSpoilerShield, setLocalSpoilerShield] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savingFellowId, setSavingFellowId] = useState<string | null>(null);
  const [savingFellowText, setSavingFellowText] = useState('');
  const [itemToDelete, setItemToDelete] = useState<Annotation | null>(null);
  const [isConfirmingClearBookmark, setIsConfirmingClearBookmark] = useState(false);

  const effectiveSourceFilter = marginaliaSourceFilter ?? localSourceFilter;
  const effectiveSpoilerShield = spoilerShieldEnabled ?? localSpoilerShield;
  const activeColorFilter: DrawerFilterColor =
    selectedColorFilter === 'bookmark' && (!pinnedBookmark || effectiveSourceFilter === 'fellows')
      ? 'all'
      : selectedColorFilter;

  const handleSourceChange = (next: MarginaliaSourceFilter) => {
    setLocalSourceFilter(next);
    onSourceFilterChange?.(next);
  };

  const handleToggleShield = () => {
    const next = !effectiveSpoilerShield;
    setLocalSpoilerShield(next);
    onToggleSpoilerShield?.(next);
  };

  const showSymposiumBar = fellowAnnotations.length > 0 || hasActiveSymposium;
  const primaryFellowUsername =
    fellowAnnotations[0]?.fellowUsername && fellowAnnotations[0].fellowUsername !== 'fellow_scholar'
      ? fellowAnnotations[0].fellowUsername
      : symposiumCompanionUsername || fellowAnnotations[0]?.fellowUsername;
  const primaryFellowDisplayName =
    fellowAnnotations[0]?.fellowDisplayName || symposiumCompanionDisplayName;
  const primaryFellowHandle = primaryFellowDisplayName && primaryFellowDisplayName !== primaryFellowUsername
    ? primaryFellowDisplayName
    : primaryFellowUsername
    ? `@${primaryFellowUsername}`
    : 'Fellows';

  const shieldBoundary = useMemo(
    () =>
      resolveSpoilerShieldBoundary({
        activeChapterIndex,
        activeChapterPage,
        furthestChapterIndex,
        furthestChapterPage,
      }),
    [activeChapterIndex, activeChapterPage, furthestChapterIndex, furthestChapterPage]
  );

  const visibleFellowAnnotations = useMemo(() => {
    if (!effectiveSpoilerShield) return fellowAnnotations;
    return fellowAnnotations.filter((fa) =>
      isFellowAnnotationVisibleUnderShield(fa, shieldBoundary, effectiveSpoilerShield)
    );
  }, [fellowAnnotations, effectiveSpoilerShield, shieldBoundary]);

  const combinedSourceAnnotations: DrawerDisplayItem[] = useMemo(() => {
    return filterAndPairAnnotationsBySource(
      annotations,
      visibleFellowAnnotations,
      effectiveSourceFilter
    );
  }, [annotations, visibleFellowAnnotations, effectiveSourceFilter]);

  const canShowBookmarkBySource = Boolean(pinnedBookmark) && effectiveSourceFilter !== 'fellows';
  const normalizedSearch = searchQuery.toLowerCase().trim();
  const isBookmarkVisible = useMemo(() => {
    if (!pinnedBookmark || !canShowBookmarkBySource) return false;
    if (activeColorFilter !== 'all' && activeColorFilter !== 'bookmark') return false;
    if (!normalizedSearch) return true;
    const coordLabel = `sec ${pinnedBookmark.chapterIndex + 1} · page ${pinnedBookmark.chapterPage} · line ${pinnedBookmark.bookmarkRow + 1}`;
    return (
      'bookmark'.includes(normalizedSearch) ||
      coordLabel.includes(normalizedSearch) ||
      (pinnedBookmark.chapterTitle?.toLowerCase().includes(normalizedSearch) ?? false) ||
      (pinnedBookmark.bookmarkText?.toLowerCase().includes(normalizedSearch) ?? false)
    );
  }, [pinnedBookmark, canShowBookmarkBySource, activeColorFilter, normalizedSearch]);

  const filteredAnnotations = useMemo(() => {
    if (activeColorFilter === 'bookmark') return [];
    return combinedSourceAnnotations.filter((a) => {
      const matchesColor = activeColorFilter === 'all' || a.color === activeColorFilter;
      const matchesSearch =
        !normalizedSearch ||
        a.selectedText.toLowerCase().includes(normalizedSearch) ||
        (a.note && a.note.toLowerCase().includes(normalizedSearch)) ||
        (a.pairedFellowAnnotation?.note && a.pairedFellowAnnotation.note.toLowerCase().includes(normalizedSearch)) ||
        (a.pairedFellowAnnotation?.selectedText && a.pairedFellowAnnotation.selectedText.toLowerCase().includes(normalizedSearch));
      return matchesColor && matchesSearch;
    });
  }, [combinedSourceAnnotations, activeColorFilter, normalizedSearch]);

  const totalAllItemsCount =
    combinedSourceAnnotations.length + (canShowBookmarkBySource ? 1 : 0);

  const handleStartEdit = (a: Annotation) => {
    setEditingNoteId(a.id);
    setEditingNoteText(a.note || '');
  };

  const handleSaveEdit = (id: string) => {
    onUpdateNote(id, editingNoteText);
    setEditingNoteId(null);
  };

  const handleJump = (item: AnyAnnotation) => {
    onJumpToAnnotation(item.chapterIndex, item.chapterPage, item.id);
    onClose();
  };

  const handleJumpBookmark = () => {
    onJumpToBookmark?.();
    onClose();
  };

  const colorTabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = colorTabsRef.current;
    if (!el) return;
    return attachHorizontalDragAndWheelScroll(el);
  }, [isOpen]);

  return (
    <>
      <ReaderDrawerShell
        isOpen={isOpen}
        onClose={onClose}
        title={`Highlights & Notes (${combinedSourceAnnotations.length})`}
        titleIcon={<Highlighter className={`w-5 h-5 ${activeTheme.iconAccent}`} />}
        theme={theme}
        ariaLabel="Highlights and notes drawer"
        panelTestId="annotations-drawer-panel"
        role="dialog"
      >
        <div className="flex flex-col flex-1 min-h-0 gap-3">
          {/* Search Bar (Pinned & Non-Compressible) */}
          <div className="relative shrink-0">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${activeTheme.textMuted}`} />
            <input
              type="text"
              data-testid="annotations-search-input"
              aria-label="Search highlights and notes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search highlights or notes..."
              className={`w-full pl-9 pr-4 py-2 text-base sm:text-xs rounded-lg border ${activeTheme.pill} focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-all font-sans`}
            />
          </div>

          {/* Progressive Disclosure Single-Row Symposium Source Filter + Spoiler Shield */}
          {showSymposiumBar && (
            <div
              data-testid="drawer-symposium-filter-bar"
              className={`flex items-center justify-between gap-2 shrink-0 py-1 px-1.5 rounded-xl border ${activeTheme.pill}`}
            >
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  data-testid="drawer-source-all"
                  onClick={() => handleSourceChange('all')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                    effectiveSourceFilter === 'all'
                      ? activeTheme.activePill
                      : `${activeTheme.inactivePill} ${activeTheme.drawerHover}`
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  data-testid="drawer-source-mine"
                  onClick={() => handleSourceChange('mine')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                    effectiveSourceFilter === 'mine'
                      ? activeTheme.activePill
                      : `${activeTheme.inactivePill} ${activeTheme.drawerHover}`
                  }`}
                >
                  Mine ({annotations.length})
                </button>
                <button
                  type="button"
                  data-testid="drawer-source-fellows"
                  onClick={() => handleSourceChange('fellows')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer active:scale-95 truncate max-w-[120px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                    effectiveSourceFilter === 'fellows'
                      ? 'bg-amber-700 text-white shadow-2xs'
                      : 'text-amber-700 dark:text-amber-400 sepia:text-amber-300 hover:bg-amber-500/10'
                  }`}
                >
                  {primaryFellowHandle} ({visibleFellowAnnotations.length})
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onRefreshFellowAnnotations && (
                  <button
                    type="button"
                    data-testid="drawer-refresh-fellows-btn"
                    onClick={() => void onRefreshFellowAnnotations()}
                    disabled={isRefreshingFellowAnnotations}
                    aria-label="Refresh companion highlights and progress"
                    title="Refresh companion highlights and progress"
                    className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${activeTheme.pill} ${activeTheme.drawerHover}`}
                  >
                    <RefreshCw
                      className={`w-3 h-3 shrink-0 ${isRefreshingFellowAnnotations ? 'animate-spin motion-reduce:animate-none' : ''}`}
                    />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="drawer-spoiler-shield-btn"
                  onClick={handleToggleShield}
                  title={
                    effectiveSpoilerShield
                      ? shieldBoundary.chapterPage !== undefined
                        ? `Spoiler Shield ON: Hiding Fellow highlights beyond Section ${shieldBoundary.chapterIndex + 1}, Page ${shieldBoundary.chapterPage}`
                        : `Spoiler Shield ON: Hiding Fellow highlights beyond Section ${shieldBoundary.chapterIndex + 1}`
                      : 'Spoiler Shield OFF: Showing all Fellow highlights across the entire volume'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition-colors shrink-0 cursor-pointer ${
                    effectiveSpoilerShield
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 sepia:text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 sepia:text-amber-300 border-amber-500/30'
                  }`}
                >
                  {effectiveSpoilerShield ? (
                    <>
                      <Shield className="w-3 h-3 shrink-0" />
                      <span>
                        {shieldBoundary.chapterPage !== undefined
                          ? `Ch. 1–${shieldBoundary.chapterIndex + 1} · p.${shieldBoundary.chapterPage}`
                          : `Ch. 1–${shieldBoundary.chapterIndex + 1}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3 shrink-0" />
                      <span>All</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Color Filter Tabs (Pinned & Non-Compressible) */}
          <div
            ref={colorTabsRef}
            data-testid="annotations-color-tabs"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar overscroll-x-contain shrink-0 cursor-grab select-none"
          >
            <button
              type="button"
              data-testid="filter-color-all"
              onClick={() => setSelectedColorFilter('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors shrink-0 cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                activeColorFilter === 'all'
                  ? activeTheme.activePill
                  : `${activeTheme.border} ${activeTheme.inactivePill} ${activeTheme.drawerHover}`
              }`}
            >
              All ({totalAllItemsCount})
            </button>
            {canShowBookmarkBySource && (
              <button
                type="button"
                data-testid="filter-color-bookmark"
                onClick={() => setSelectedColorFilter('bookmark')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors shrink-0 cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                  activeColorFilter === 'bookmark'
                    ? BOOKMARK_DRAWER_TOKEN.pillActiveClass
                    : `${activeTheme.border} ${activeTheme.inactivePill} ${activeTheme.drawerHover}`
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${BOOKMARK_DRAWER_TOKEN.dotClass}`} />
                <span>{BOOKMARK_DRAWER_TOKEN.label}</span>
                <span className="text-[10px] opacity-70">(1)</span>
              </button>
            )}
            {ANNOTATION_COLOR_LIST.map((c) => {
              const count = combinedSourceAnnotations.filter((a) => a.color === c.id).length;
              const isSelected = activeColorFilter === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  data-testid={`filter-color-${c.id}`}
                  onClick={() => setSelectedColorFilter(c.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors shrink-0 cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                    isSelected
                      ? activeTheme.drawerActive
                      : `${activeTheme.border} ${activeTheme.inactivePill} ${activeTheme.drawerHover}`
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${c.dotClass}`} />
                  <span>{c.label}</span>
                  <span className="text-[10px] opacity-70">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Annotations List (Vertically Scrollable within modal boundaries) */}
          <div
            data-testid="annotations-list-container"
            className={`flex-1 min-h-0 overflow-y-auto space-y-3 pr-1 ${activeTheme.scrollbarClass}`}
          >
            <ContentCrossfade
              transitionKey={`annotations-list-${activeColorFilter}-${effectiveSourceFilter}-${normalizedSearch}`}
              className="space-y-3"
            >
              {isBookmarkVisible && pinnedBookmark && (
                <ReaderDrawerBookmarkCard
                  pinnedBookmark={pinnedBookmark}
                  isViewingPinnedBookmarkPage={isViewingPinnedBookmarkPage}
                  theme={theme}
                  onJumpBookmark={onJumpToBookmark ? handleJumpBookmark : undefined}
                  onRequestClearBookmark={
                    onClearBookmark ? () => setIsConfirmingClearBookmark(true) : undefined
                  }
                />
              )}

              {filteredAnnotations.length === 0 && !isBookmarkVisible ? (
                <div
                  data-testid="annotations-empty-state"
                  className={`text-center py-16 px-4 rounded-xl border border-dashed ${activeTheme.border} ${activeTheme.textMuted}`}
                >
                  <BookOpen className="w-8 h-8 mx-auto mb-3 opacity-40" />
                  <p className="font-serif text-sm font-semibold text-inherit mb-1">
                    {combinedSourceAnnotations.length === 0 && !canShowBookmarkBySource
                      ? 'No Highlights Yet'
                      : 'No Matching Highlights'}
                  </p>
                  <p className="text-xs max-w-xs mx-auto leading-relaxed">
                    {combinedSourceAnnotations.length === 0 && !canShowBookmarkBySource
                      ? 'Select any passage of text while reading to highlight quotes, choose colors, or attach personal scholarly notes.'
                      : 'Try adjusting your color filter or search query.'}
                  </p>
                </div>
              ) : (
                filteredAnnotations.map((item) => (
                  <ReaderAnnotationCard
                    key={item.id}
                    item={item}
                    isFellow={isFellowAnnotation(item)}
                    theme={theme}
                    bookTitle={bookTitle}
                    isEditingNote={editingNoteId === item.id}
                    editingNoteText={editingNoteText}
                    onChangeEditingNoteText={setEditingNoteText}
                    onStartEdit={handleStartEdit}
                    onSaveEdit={handleSaveEdit}
                    onCancelEdit={() => setEditingNoteId(null)}
                    onRequestDelete={setItemToDelete}
                    onJump={handleJump}
                    isSavingFellow={savingFellowId === item.id}
                    savingFellowText={savingFellowText}
                    onChangeSavingFellowText={setSavingFellowText}
                    onStartReplyFellow={(targetItem) => {
                      setSavingFellowId(targetItem.id);
                      setSavingFellowText(targetItem.matchingOwnAnnotation?.note || '');
                    }}
                    onCancelReplyFellow={() => setSavingFellowId(null)}
                    onSaveFellowAnnotation={onSaveFellowAnnotation}
                  />
                ))
              )}
            </ContentCrossfade>
          </div>
        </div>
      </ReaderDrawerShell>

    {/* Delete Single Annotation Confirmation Modal (Rendered outside drawer transform hierarchy) */}
    <DeleteAnnotationModal
      isOpen={itemToDelete !== null}
      onClose={() => setItemToDelete(null)}
      onConfirm={() => {
        if (itemToDelete) {
          onDeleteAnnotation(itemToDelete.id);
          setItemToDelete(null);
        }
      }}
      annotation={itemToDelete}
      theme={theme}
      title="Delete Highlight?"
      description="This removes this highlight and any attached note from your Notebook. This action cannot be undone."
    />

    {/* Clear Silk Bookmark Confirmation Modal (Rendered outside drawer transform hierarchy) */}
    <DeleteAnnotationModal
      isOpen={isConfirmingClearBookmark && pinnedBookmark !== null}
      onClose={() => setIsConfirmingClearBookmark(false)}
      onConfirm={() => {
        setIsConfirmingClearBookmark(false);
        onClearBookmark?.();
      }}
      theme={theme}
      annotation={
        pinnedBookmark
          ? {
              selectedText:
                pinnedBookmark.bookmarkText ||
                pinnedBookmark.chapterTitle ||
                'Silk Ribbon Bookmark',
              note: `Sec ${pinnedBookmark.chapterIndex + 1} · Page ${pinnedBookmark.chapterPage} · Line ${pinnedBookmark.bookmarkRow + 1}`,
            }
          : null
      }
      title="Remove Silk Bookmark?"
      headline="Are you sure you want to clear your silk bookmark?"
      description="This will reset your saved reading line ribbon back to Line 1 for this volume. Highlights and personal notes will remain untouched."
      confirmLabel="Clear Bookmark"
      confirmTestId="confirm-clear-bookmark-btn"
    />
  </>
);
};

