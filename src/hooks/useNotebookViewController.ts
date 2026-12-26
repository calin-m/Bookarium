'use client';

/**
 * @module src/hooks/useNotebookViewController
 * @scope Headless Literary Notebook controller managing annotation/fellow cloud sync, search/color/source/group/sort/pagination/modal state, render-phase `filterKey` page-1 reset, memoized pairing/filtering/grouping/sorting/pagination pipelines, and highlight/reflection CRUD and reader deep-link handlers.
 * @invariant Reset `currentPage` to `1` during render whenever `filterKey` changes (zero `setState`-in-`useEffect`), keep `resolveBookDetails` / `isBookOffline` checks enforced ahead of reader deep-links, and keep `useMobileViewportCardFocus` colocated inside `NotebookView` beside `#notebook-content-anchor`.
 * @rationale Separating ~260 lines of filtering, grouping, sorting, and CRUD orchestration keeps `NotebookView` focused on toolbar/grid presentation while preserving active barrel re-exports from `@/lib/notebook-sorting`.
 * @adr ADR-017, ADR-080, ADR-086
 */

import { useState, useMemo, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  useHydratedAnnotations,
  type Annotation,
  type HighlightColor,
} from '@/stores/useAnnotationStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useNotebookMetadataResolver } from '@/hooks/useNotebookMetadataResolver';
import { smartScrollToContent, runPreservingScrollPosition } from '@/lib/scroll-utils';
import {
  pairOverlappingAnnotations,
  filterAndPairAnnotationsBySource,
} from '@/lib/reader-annotator';
import {
  type NotebookDisplayItem,
  type NotebookChronoSortOption,
  type NotebookVolumeSortOption,
  type NotebookVolumeBaseSort,
  type NotebookChronoBaseSort,
  decomposeVolumeSort,
  resolveVolumeSort,
  decomposeChronoSort,
  resolveChronoSort,
  filterNotebookAnnotations,
  groupAnnotationsByVolume,
  sortNotebookAnnotationsChronologically,
  sortNotebookVolumeGroups,
} from '@/lib/notebook-sorting';

const CHRONO_PAGE_SIZE = 12;
const VOLUME_PAGE_SIZE = 6;

export function useNotebookViewController() {
  const router = useRouter();
  const {
    annotations,
    fellowAnnotations,
    marginaliaSourceFilter,
    setMarginaliaSourceFilter,
    addAnnotation,
    updateAnnotationColor,
    updateAnnotationNote,
    deleteAnnotation,
    syncWithCloud,
    clearAllAnnotations,
  } = useHydratedAnnotations();
  const user = useAuthStore((s) => s.user);
  const { resolveBookDetails, primeReaderForBook, isBookOffline, isOffline } =
    useNotebookMetadataResolver(annotations, fellowAnnotations, user?.id);

  useEffect(() => {
    if (user?.id && !isOffline) {
      void syncWithCloud(user.id, { minSyncIntervalMs: 15_000 });
    }
  }, [user?.id, isOffline, syncWithCloud]);

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColor, setSelectedColor] = useState<HighlightColor | 'all'>('all');
  const [groupMode, setGroupMode] = useState<'volume' | 'chronological'>('volume');
  const [chronoSort, setChronoSort] = useState<NotebookChronoSortOption>('date_desc');
  const [volumeSort, setVolumeSort] = useState<NotebookVolumeSortOption>('recent');
  const [currentPage, setCurrentPage] = useState(1);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);
  const [annotationToDelete, setAnnotationToDelete] = useState<Annotation | null>(null);
  const [reflectionToDelete, setReflectionToDelete] = useState<Annotation | null>(null);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [isBottomSearchOpen, setIsBottomSearchOpen] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  // Reset page to 1 when filters, search query, mode, sorting, or marginalia source change
  const filterKey = `${searchQuery}-${selectedColor}-${groupMode}-${chronoSort}-${volumeSort}-${marginaliaSourceFilter}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setCurrentPage(1);
  }

  const {
    base: volumeBaseSort,
    dir: volumeSortDir,
    isDirectionDisabled: isVolumeDirDisabled,
  } = decomposeVolumeSort(volumeSort);

  const {
    base: chronoBaseSort,
    dir: chronoSortDir,
    isDirectionDisabled: isChronoDirDisabled,
  } = decomposeChronoSort(chronoSort);

  const currentNotebookBaseSort = groupMode === 'volume' ? volumeBaseSort : chronoBaseSort;
  const currentNotebookSortDir = groupMode === 'volume' ? volumeSortDir : chronoSortDir;
  const isCurrentNotebookDirDisabled =
    groupMode === 'volume' ? isVolumeDirDisabled : isChronoDirDisabled;

  const handleNotebookDirectionToggle = useCallback(() => {
    runPreservingScrollPosition(() => {
      if (groupMode === 'volume') {
        const { base, dir, isDirectionDisabled } = decomposeVolumeSort(volumeSort);
        if (!isDirectionDisabled) {
          const nextDir = dir === 'asc' ? 'desc' : 'asc';
          setVolumeSort(resolveVolumeSort(base, nextDir));
        }
      } else {
        const { base, dir, isDirectionDisabled } = decomposeChronoSort(chronoSort);
        if (!isDirectionDisabled) {
          const nextDir = dir === 'asc' ? 'desc' : 'asc';
          setChronoSort(resolveChronoSort(base, nextDir));
        }
      }
    });
  }, [groupMode, volumeSort, chronoSort]);

  const handleNotebookBaseSortChange = useCallback(
    (newBase: string) => {
      const defaultDir = newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
      if (groupMode === 'volume') {
        setVolumeSort(resolveVolumeSort(newBase as NotebookVolumeBaseSort, defaultDir));
      } else {
        setChronoSort(resolveChronoSort(newBase as NotebookChronoBaseSort, defaultDir));
      }
    },
    [groupMode]
  );

  const pairedAllAnnotations = useMemo(() => {
    return pairOverlappingAnnotations(annotations, fellowAnnotations);
  }, [annotations, fellowAnnotations]);

  const sourceFilteredAnnotations: NotebookDisplayItem[] = useMemo(() => {
    return filterAndPairAnnotationsBySource(
      annotations,
      fellowAnnotations,
      marginaliaSourceFilter,
      pairedAllAnnotations
    );
  }, [annotations, fellowAnnotations, marginaliaSourceFilter, pairedAllAnnotations]);

  const filteredAnnotations = useMemo(() => {
    return filterNotebookAnnotations(
      sourceFilteredAnnotations,
      selectedColor,
      searchQuery,
      resolveBookDetails
    );
  }, [sourceFilteredAnnotations, selectedColor, searchQuery, resolveBookDetails]);

  const groupedByVolume = useMemo(() => {
    return groupAnnotationsByVolume(filteredAnnotations, resolveBookDetails);
  }, [filteredAnnotations, resolveBookDetails]);

  const sortedAnnotations = useMemo(() => {
    return sortNotebookAnnotationsChronologically(
      filteredAnnotations,
      chronoSort,
      resolveBookDetails,
      isBookOffline
    );
  }, [filteredAnnotations, chronoSort, resolveBookDetails, isBookOffline]);

  const sortedGroupedByVolume = useMemo(() => {
    return sortNotebookVolumeGroups(groupedByVolume, volumeSort, isBookOffline);
  }, [groupedByVolume, volumeSort, isBookOffline]);

  const chronoTotalPages = Math.ceil(sortedAnnotations.length / CHRONO_PAGE_SIZE);
  const volumeTotalPages = Math.ceil(sortedGroupedByVolume.length / VOLUME_PAGE_SIZE);
  const totalPages = groupMode === 'volume' ? volumeTotalPages : chronoTotalPages;
  const safeCurrentPage = Math.min(currentPage, Math.max(1, totalPages));

  const paginatedAnnotations = useMemo(() => {
    const start = (safeCurrentPage - 1) * CHRONO_PAGE_SIZE;
    return sortedAnnotations.slice(start, start + CHRONO_PAGE_SIZE);
  }, [sortedAnnotations, safeCurrentPage]);

  const paginatedGroupedByVolume = useMemo(() => {
    const start = (safeCurrentPage - 1) * VOLUME_PAGE_SIZE;
    return sortedGroupedByVolume.slice(start, start + VOLUME_PAGE_SIZE);
  }, [sortedGroupedByVolume, safeCurrentPage]);

  const totalItems =
    groupMode === 'volume' ? sortedGroupedByVolume.length : sortedAnnotations.length;
  const pageSize = groupMode === 'volume' ? VOLUME_PAGE_SIZE : CHRONO_PAGE_SIZE;

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    if (typeof window !== 'undefined') {
      const didScroll = smartScrollToContent('notebook-content-anchor', { offsetTop: 80 });
      if (!didScroll && !document.getElementById('notebook-content-anchor')) {
        const section = document.getElementById('literary-notebook-section');
        if (section) {
          section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  };

  const uniqueBookCount = useMemo(() => {
    const ids = new Set<number>();
    annotations.forEach((a) => ids.add(a.bookId));
    fellowAnnotations.forEach((fa) => ids.add(fa.bookId));
    return ids.size;
  }, [annotations, fellowAnnotations]);

  const handleSaveNote = async (
    id: string,
    noteText: string,
    color: HighlightColor,
    originalColor: HighlightColor
  ) => {
    if (color !== originalColor) {
      await updateAnnotationColor(id, color, user?.id);
    }
    await updateAnnotationNote(id, noteText, user?.id);
    setEditingAnnotationId(null);
  };

  const handleUpdateColor = async (id: string, color: HighlightColor) => {
    await updateAnnotationColor(id, color, user?.id);
  };

  const handleDelete = async (id: string) => {
    await deleteAnnotation(id, user?.id);
  };

  const handleConfirmDeleteReflection = async () => {
    if (!reflectionToDelete) return;
    await updateAnnotationNote(reflectionToDelete.id, '', user?.id);
    if (editingAnnotationId === reflectionToDelete.id) {
      setEditingAnnotationId(null);
    }
    setReflectionToDelete(null);
  };

  const handleJumpToReader = (ann: Annotation) => {
    if (isOffline && !isBookOffline(ann.bookId)) return;
    primeReaderForBook(ann.bookId);
    router.push(
      `/read/${ann.bookId}?chapter=${ann.chapterIndex}&page=${ann.chapterPage}&annotationId=${ann.id}`
    );
  };

  const handleConfirmClearAll = () => {
    clearAllAnnotations();
    setIsConfirmClearOpen(false);
  };

  const drawerMarginaliaOptions = useMemo(
    () => [
      { id: 'all', label: 'All Highlights', count: annotations.length + fellowAnnotations.length },
      { id: 'mine', label: 'My Highlights', count: annotations.length },
      { id: 'fellows', label: "Fellows' Highlights", count: fellowAnnotations.length },
    ],
    [annotations.length, fellowAnnotations.length]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedColor !== 'all') count++;
    if (marginaliaSourceFilter !== 'all') count++;
    if (searchQuery.trim().length > 0) count++;
    if (groupMode === 'volume' ? volumeSort !== 'recent' : chronoSort !== 'date_desc') count++;
    return count;
  }, [selectedColor, marginaliaSourceFilter, searchQuery, groupMode, volumeSort, chronoSort]);

  return {
    router,
    annotations,
    fellowAnnotations,
    marginaliaSourceFilter,
    setMarginaliaSourceFilter,
    addAnnotation,
    user,
    resolveBookDetails,
    primeReaderForBook,
    isBookOffline,
    isOffline,
    searchQuery,
    setSearchQuery,
    selectedColor,
    setSelectedColor,
    groupMode,
    setGroupMode,
    chronoSort,
    setChronoSort,
    volumeSort,
    setVolumeSort,
    volumeBaseSort,
    chronoBaseSort,
    safeCurrentPage,
    totalPages,
    totalItems,
    pageSize,
    isConfirmClearOpen,
    setIsConfirmClearOpen,
    annotationToDelete,
    setAnnotationToDelete,
    reflectionToDelete,
    setReflectionToDelete,
    editingAnnotationId,
    setEditingAnnotationId,
    activeAnnotationId,
    setActiveAnnotationId,
    isBottomSearchOpen,
    setIsBottomSearchOpen,
    isFilterDrawerOpen,
    setIsFilterDrawerOpen,
    currentNotebookBaseSort,
    currentNotebookSortDir,
    isCurrentNotebookDirDisabled,
    handleNotebookDirectionToggle,
    handleNotebookBaseSortChange,
    pairedAllAnnotations,
    sourceFilteredAnnotations,
    filteredAnnotations,
    sortedAnnotations,
    sortedGroupedByVolume,
    paginatedAnnotations,
    paginatedGroupedByVolume,
    uniqueBookCount,
    drawerMarginaliaOptions,
    activeFilterCount,
    handlePageChange,
    handleSaveNote,
    handleUpdateColor,
    handleDelete,
    handleConfirmDeleteReflection,
    handleJumpToReader,
    handleConfirmClearAll,
  };
}
