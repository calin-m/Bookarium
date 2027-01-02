'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Share2, Handshake, Users, Clock } from 'lucide-react';
import { ThemeIcon } from '@/components/ui/ThemeIcon';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { ReaderDrawerShell } from './ReaderDrawerShell';
import { Modal } from '@/components/ui/Modal';
import type { SymposiumCompanionProgress } from './ReaderSubHeaderRibbon';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  useFellowshipStore,
  formatFellowScholarLabel,
} from '@/stores/useFellowshipStore';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { ScholarIdentityLink } from '@/components/profile/ScholarIdentityLink';
import {
  CARD_DIMENSIONS,
  renderReadingCardToCanvas,
  exportReadingCardBlob,
  buildReadingShareText,
  buildReadingCardShareUrl,
  type ReadingCardConfig,
} from '@/lib/reading-card-export';
import { SITE_CONFIG } from '@/config/site-config';
import { resolveCanonicalShareOrigin } from '@/lib/redirect-sanitizer';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SocialSharePanel } from '@/components/share/SocialSharePanel';

export interface ReaderShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookId: string | number;
  title: string;
  author: string;
  theme: ReaderTheme;
  progress?: number;
  currentChapterIndex?: number;
  totalChapters?: number;
  symposiumCompanion?: SymposiumCompanionProgress | null;
  onOpenSymposiumModal?: () => void;
  allowProgressToggle?: boolean;
  showSymposiumSection?: boolean;
  titleLabel?: string;
  cardKindLabel?: string;
  layout?: 'drawer' | 'modal';
  quote?: string;
}

export const ReaderShareModal: React.FC<ReaderShareModalProps> = ({
  isOpen,
  onClose,
  bookId,
  title,
  author,
  theme,
  progress = 0,
  currentChapterIndex = 0,
  totalChapters = 1,
  symposiumCompanion = null,
  onOpenSymposiumModal,
  allowProgressToggle = true,
  showSymposiumSection = true,
  titleLabel = 'Share Reading Card',
  cardKindLabel = 'reading card',
  layout = 'drawer',
  quote,
}) => {
  const activeTheme = getReaderTheme(theme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const user = useAuthStore((s) => s.user);
  const { isOffline } = useNetworkStatus();
  const numericBookId = typeof bookId === 'number' ? bookId : parseInt(String(bookId), 10);
  const pendingBookSymposium = useFellowshipStore((s) =>
    !isNaN(numericBookId) && numericBookId > 0
      ? s.symposiums.find((sym) => sym.book_id === numericBookId && sym.status === 'pending')
      : undefined
  );

  const [cardThemeOverride, setCardThemeOverride] = useState<{
    baseTheme: ReaderTheme;
    selectedTheme: ReaderTheme;
  } | null>(null);
  const cardTheme: ReaderTheme =
    isOpen && cardThemeOverride && cardThemeOverride.baseTheme === theme
      ? cardThemeOverride.selectedTheme
      : theme;
  const [includeProgress, setIncludeProgress] = useState<boolean>(true);
  const effectiveIncludeProgress = allowProgressToggle && includeProgress;

  const handleCloseModal = useCallback(() => {
    setCardThemeOverride(null);
    onClose();
  }, [onClose]);

  const origin = useMemo(() => {
    const rawOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : SITE_CONFIG.SITE_URL;
    return resolveCanonicalShareOrigin(rawOrigin, SITE_CONFIG.SITE_URL);
  }, []);

  const siteHost = useMemo(() => {
    try {
      return new URL(origin).host;
    } catch {
      return SITE_CONFIG.SITE_HOST;
    }
  }, [origin]);

  const cardConfig: ReadingCardConfig = useMemo(
    () => ({
      bookId,
      title,
      author,
      theme: cardTheme,
      progress: Math.round(progress),
      currentSection: currentChapterIndex + 1,
      totalSections: Math.max(1, totalChapters),
      includeProgress: effectiveIncludeProgress,
      ...(quote ? { quote } : {}),
      siteHost,
    }),
    [bookId, title, author, cardTheme, progress, currentChapterIndex, totalChapters, effectiveIncludeProgress, quote, siteHost]
  );

  const shareUrl = useMemo(
    () => buildReadingCardShareUrl(origin, cardConfig),
    [origin, cardConfig]
  );

  const shareText = useMemo(() => buildReadingShareText(cardConfig), [cardConfig]);

  const redrawCard = useCallback(
    (node: HTMLCanvasElement | null) => {
      if (!node) return;
      renderReadingCardToCanvas(node, cardConfig);
    },
    [cardConfig]
  );

  const handleCanvasRef = useCallback(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node;
      if (node) {
        redrawCard(node);
      }
    },
    [redrawCard]
  );

  useEffect(() => {
    if (isOpen && canvasRef.current) {
      redrawCard(canvasRef.current);
    }
  }, [isOpen, redrawCard]);

  const handleExportCardBlob = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    renderReadingCardToCanvas(canvas, cardConfig);
    return exportReadingCardBlob(canvas);
  }, [cardConfig]);

  const themeClasses = useMemo(
    () =>
      layout === 'modal'
        ? {
            buttonClass: 'border-border bg-muted/40 hover:bg-muted text-foreground',
            activePillClass: 'border-primary/40 bg-primary/10 hover:bg-primary/15 text-primary',
            pillClass: 'border-border bg-muted/30 text-muted-foreground',
            textMutedClass: 'text-muted-foreground',
            iconAccentClass: 'text-primary',
          }
        : {
            buttonClass: activeTheme.button,
            activePillClass: activeTheme.activePill,
            pillClass: activeTheme.pill,
            textMutedClass: activeTheme.textMuted,
            iconAccentClass: activeTheme.iconAccent,
          },
    [layout, activeTheme]
  );

  const shareBody = (
    <>
      {/* Live HTML5 Canvas Reading Card Preview */}
      <div className="space-y-1.5">
        <div
          className={`relative rounded-xl overflow-hidden border shadow-sm ${
            layout === 'modal'
              ? 'border-border bg-muted/20'
              : `${activeTheme.border} ${activeTheme.pill}`
          }`}
        >
          <canvas
            ref={handleCanvasRef}
            width={CARD_DIMENSIONS.width}
            height={CARD_DIMENSIONS.height}
            data-testid="reading-card-canvas"
            aria-label={`Shareable reading card preview for ${title} by ${author}`}
            className="w-full h-auto aspect-[1200/630] block"
          />
        </div>

        {/* Card Customization Row: Guaranteed Single-Line Theme Style + Optional Progress Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 whitespace-nowrap pt-0.5">
          <SegmentedControl<'light' | 'sepia' | 'dark'>
            role="group"
            ariaLabel="Reading card theme"
            value={cardTheme}
            onChange={(selectedTheme) => setCardThemeOverride({ baseTheme: theme, selectedTheme })}
            className={
              layout === 'modal'
                ? 'inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-border bg-muted/30 shrink-0'
                : `inline-flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 ${activeTheme.pill}`
            }
            optionClassName="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
            activeClassName={
              layout === 'modal'
                ? 'bg-card text-foreground border border-border shadow-2xs'
                : `${activeTheme.activePill} shadow-2xs`
            }
            inactiveClassName={
              layout === 'modal'
                ? 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                : `${activeTheme.textMuted} ${activeTheme.drawerHover}`
            }
            options={[
              {
                value: 'light',
                icon: <ThemeIcon theme="light" className="w-3 h-3 shrink-0" tone="monochrome" ariaHidden />,
                label: <span>Light</span>,
                testId: 'share-card-theme-light',
              },
              {
                value: 'sepia',
                icon: <ThemeIcon theme="sepia" className="w-3 h-3 shrink-0" tone="monochrome" ariaHidden />,
                label: <span>Sepia</span>,
                testId: 'share-card-theme-sepia',
              },
              {
                value: 'dark',
                icon: <ThemeIcon theme="dark" className="w-3 h-3 shrink-0" tone="monochrome" ariaHidden />,
                label: <span>Dark</span>,
                testId: 'share-card-theme-dark',
              },
            ]}
          />

          {allowProgressToggle && (
            <label className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium cursor-pointer select-none shrink-0">
              <input
                type="checkbox"
                checked={includeProgress}
                onChange={(e) => setIncludeProgress(e.target.checked)}
                data-testid="share-include-progress-toggle"
                className="rounded border-stone-300 text-amber-700 focus:ring-amber-600 cursor-pointer"
              />
              <span>Progress ({Math.round(progress)}%)</span>
            </label>
          )}
        </div>
      </div>

      <SocialSharePanel
        shareUrl={shareUrl}
        shareText={shareText}
        socialTitle={`${title} — ${author} | Bookarium`}
        nativeShareTitle={`${title} — ${author}`}
        downloadFilename={`bookarium-${String(bookId)}-${cardKindLabel.replace(/\s+/g, '-')}.png`}
        nativeShareFilename={`bookarium-${String(bookId)}-card.png`}
        exportCardBlob={handleExportCardBlob}
        themeClasses={themeClasses}
        copyLinkLabel="Copy Share Link"
        cardKindLabel={cardKindLabel}
      />

      {showSymposiumSection && user && !isNaN(numericBookId) && numericBookId > 0 && (symposiumCompanion || pendingBookSymposium || onOpenSymposiumModal) && (
        <div
          data-testid="reader-share-symposium-section"
          className={`pt-2.5 mt-1 border-t ${activeTheme.border} flex items-center justify-between gap-2`}
        >
          <div className="min-w-0">
            <p className={`text-[10px] font-mono uppercase tracking-wider font-bold ${activeTheme.textMuted}`}>
              Read Together
            </p>
            {symposiumCompanion ? (
              <p
                data-testid="reader-share-active-symposium"
                className="text-xs font-mono text-amber-700 dark:text-amber-300 sepia:text-amber-300 truncate flex items-center gap-1 mt-0.5"
              >
                <Handshake className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Symposium with{' '}
                  <ScholarIdentityLink
                    username={symposiumCompanion.username}
                    isPublic={symposiumCompanion.isPublic}
                    openInNewTab
                  >
                    {formatFellowScholarLabel(
                      symposiumCompanion.displayName,
                      symposiumCompanion.username
                    )}
                  </ScholarIdentityLink>
                </span>
              </p>
            ) : pendingBookSymposium ? (
              <p
                data-testid="reader-share-pending-symposium"
                className={`text-xs font-mono ${activeTheme.textMuted} flex items-center gap-1 mt-0.5`}
              >
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Symposium Pact Pending</span>
              </p>
            ) : (
              <p className={`text-[11px] font-sans ${activeTheme.textMuted} truncate`}>
                Co-read with a Fellow Scholar
              </p>
            )}
          </div>

          {onOpenSymposiumModal && !symposiumCompanion && !pendingBookSymposium && (
            <button
              type="button"
              disabled={isOffline}
              onClick={onOpenSymposiumModal}
              data-testid="reader-share-invite-symposium-btn"
              title={isOffline ? 'Connect to the internet to invite a Fellow' : 'Invite Fellow to Symposium'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-colors shrink-0 ${
                isOffline
                  ? 'opacity-50 cursor-not-allowed'
                  : `${activeTheme.button} cursor-pointer active:scale-95`
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Invite Fellow</span>
            </button>
          )}
        </div>
      )}
    </>
  );

  if (layout === 'modal') {
    return (
      <Modal
        isOpen={isOpen}
        onClose={handleCloseModal}
        title={titleLabel}
        maxWidth="xl"
        backdropTestId="reader-share-backdrop"
        testId="reader-share-modal"
      >
        <div className="p-4 sm:p-5 space-y-3">{shareBody}</div>
      </Modal>
    );
  }

  return (
    <ReaderDrawerShell
      isOpen={isOpen}
      onClose={handleCloseModal}
      theme={theme}
      role="dialog"
      ariaLabel="Share Book & Reading Card"
      closeAriaLabel="Close Share Dialog"
      backdropTestId="reader-share-backdrop"
      backdropZIndexClassName="z-[10004]"
      panelTestId="reader-share-modal"
      className="z-[10005] max-h-[92dvh] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:p-4 sm:top-[calc(4.25rem+env(safe-area-inset-top,0px))] sm:max-h-[calc(100dvh-5.25rem)] sm:w-[27rem] sm:max-w-lg"
      titleIcon={<Share2 className={`w-3.5 h-3.5 ${activeTheme.iconAccent}`} aria-hidden="true" />}
      title={
        <h3 className={`text-xs font-bold uppercase tracking-wider ${activeTheme.textMuted}`}>
          {titleLabel}
        </h3>
      }
    >
      <div className="flex-1 overflow-y-auto overscroll-contain pr-0.5 space-y-2 sm:space-y-2.5">
        {shareBody}
      </div>
    </ReaderDrawerShell>
  );
};
