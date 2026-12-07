'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Search, BookOpen, Check, X } from 'lucide-react';
import type { ChapterSection } from '@/lib/gutenberg-parser';
import { calculateReadingTime } from '@/lib/gutenberg-parser';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { READER_TOC_TYPEWRITER } from '@/config/views.config';
import { ContentCrossfade } from '@/components/motion/ContentCrossfade';
import { Input } from '@/components/ui/Input';
import { ReaderDrawerShell } from './ReaderDrawerShell';

export interface ReaderTocDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  chapters: ChapterSection[];
  activeChapterIndex: number;
  onSelectChapter: (index: number) => void;
  bookTitle?: string;
  theme?: ReaderTheme;
}

export const ReaderTocDrawer: React.FC<ReaderTocDrawerProps> = ({
  isOpen,
  onClose,
  chapters,
  activeChapterIndex,
  onSelectChapter,
  bookTitle,
  theme = 'light',
}) => {
  const [tocSearch, setTocSearch] = useState('');
  const activeItemRef = useRef<HTMLButtonElement | null>(null);
  const activeTheme = getReaderTheme(theme);

  // Auto-scroll to active chapter when drawer opens
  useEffect(() => {
    if (isOpen && activeItemRef.current) {
      if (activeItemRef.current && typeof activeItemRef.current.scrollIntoView === 'function') {
        activeItemRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }, [isOpen]);

  const filteredChapters = useMemo(() => {
    if (!tocSearch.trim()) return chapters;
    const q = tocSearch.toLowerCase();
    return chapters.filter(
      (c) => c.title.toLowerCase().includes(q) || c.displayTitle.toLowerCase().includes(q)
    );
  }, [chapters, tocSearch]);

  const titleContent = (
    <div>
      <h3 className="font-serif font-bold text-sm leading-tight truncate">
        Table of Contents
      </h3>
      {bookTitle && (
        <p
          className={`text-[10px] font-mono truncate max-w-[220px] mt-0.5 ${activeTheme.textMuted}`}
          title={bookTitle}
        >
          {bookTitle}
        </p>
      )}
    </div>
  );

  return (
    <ReaderDrawerShell
      isOpen={isOpen}
      onClose={onClose}
      title={titleContent}
      titleIcon={
        <BookOpen className={`w-4 h-4 shrink-0 ${activeTheme.iconAccent}`} />
      }
      theme={theme}
      ariaLabel="Table of Contents"
      closeAriaLabel="Close Table of Contents"
      backdropTestId="toc-backdrop"
      role="dialog"
    >

            {/* Search Chapters Bar (Standardized Padding & Alignment) */}
            <Input
              variant="search"
              type="text"
              containerClassName="mb-3"
              icon={<Search className={`w-3.5 h-3.5 ${activeTheme.textMuted}`} />}
              iconWrapperClassName="left-3"
              placeholder="Search chapters or sections..."
              typewriterPlaceholder={READER_TOC_TYPEWRITER}
              overlayClassName="pl-9 pr-8 text-xs font-mono text-muted-foreground"
              inactivePlaceholderClassName="placeholder:text-muted-foreground"
              aria-label="Search chapters or sections"
              value={tocSearch}
              onChange={(e) => setTocSearch(e.target.value)}
              onClear={() => setTocSearch('')}
              clearAriaLabel="Clear search"
              clearButtonClassName={`right-2.5 p-1 rounded-full ${activeTheme.textMuted} hover:text-foreground cursor-pointer transition-colors`}
              clearIcon={<X className="w-3 h-3" />}
              className={`w-full h-9 pl-9 pr-8 py-2 text-base sm:text-xs font-mono rounded-lg border ${activeTheme.border} ${activeTheme.pill} focus:outline-hidden focus:ring-1 focus:ring-primary-600 shadow-xs transition-all leading-normal`}
            />

            {/* Chapter List */}
            <div className={`flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1 font-mono text-xs ${activeTheme.scrollbarClass}`}>
              <ContentCrossfade
                transitionKey={`toc-chapters-${tocSearch.trim() ? 'searching' : 'all'}`}
                className="space-y-1.5"
              >
                {filteredChapters.length === 0 ? (
                  <div className={`p-6 text-center text-xs font-mono ${activeTheme.textMuted}`}>
                    No matching sections found for &quot;{tocSearch}&quot;
                  </div>
                ) : (
                  filteredChapters.map((ch, idx) => {
                    const originalIndex = chapters.findIndex((c) => c.id === ch.id);
                    const isActive = originalIndex === activeChapterIndex;

                    return (
                      <button
                        key={ch.id || idx}
                        ref={isActive ? activeItemRef : null}
                        type="button"
                        onClick={() => {
                          onSelectChapter(originalIndex >= 0 ? originalIndex : idx);
                          onClose();
                        }}
                        className={`w-full text-left p-2.5 rounded-lg transition-all active:scale-[0.99] flex items-center justify-between gap-2.5 border cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? `${activeTheme.activePill} ${theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600 dark:border-primary-500/70'} font-bold shadow-xs`
                            : `${activeTheme.pill} ${activeTheme.inactivePill} hover:border-primary-600/50`
                        }`}
                        data-testid={`chapter-item-${originalIndex >= 0 ? originalIndex : idx}`}
                      >
                        <div className="min-w-0 flex-1">
                          <span
                            className="line-clamp-2 font-serif text-sm leading-snug"
                            title={ch.displayTitle || ch.title}
                          >
                            {ch.displayTitle || ch.title}
                          </span>
                          <span className={`text-[10px] block font-mono mt-0.5 ${isActive && theme === 'sepia' ? 'text-[#2b1d16]/80' : activeTheme.textMuted}`}>
                            {(() => {
                              const mins = calculateReadingTime(ch.content);
                              if (!ch.content.trim()) return 'Illustration';
                              return mins > 0 ? `~${mins} min read` : '< 1 min read';
                            })()}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            isActive && theme === 'sepia'
                              ? 'border-[#2b1d16]/30 text-[#2b1d16]'
                              : `${activeTheme.border} ${activeTheme.textMuted}`
                          }`}>
                            p. {ch.startPageNumber}
                          </span>
                          {isActive && (
                            <Check className={`w-3.5 h-3.5 shrink-0 ${
                              theme === 'sepia' ? 'text-[#2b1d16]' : 'text-primary-600 dark:text-primary-400'
                            }`} />
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </ContentCrossfade>
            </div>
    </ReaderDrawerShell>
  );
};

