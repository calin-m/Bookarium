'use client';

/**
 * @module src/components/ui/CursorTooltip
 * @scope Cursor-tracking portal tooltip (`CursorTooltip`), cross-component `BOOK_LINK_COPIED_EVENT` clipboard feedback (`copyBookLinkToClipboard`, `handleCopyBookLinkClick`, `CopyBookLinkIndicator`, `CopyBookLinkBlock`, `CopyBookLinkButton`), and global `[title]`/`[data-tooltip]` delegate (`GlobalTitleTooltip`).
 * @invariant Skip hover delegation on coarse non-hover devices (`(hover: none)`), honor `[data-cursor-tooltip-zone="true"]` opt-outs, restore stashed `[data-original-title]` and `[data-original-describedby]` attributes safely before unmount/clear while wiring `aria-describedby` to the live portal tooltip ID, preserve `"Copied link to book!"` feedback when `Enter`/`Space` activates `[data-copy-book-id]`, construct share links exclusively via `buildBookShareUrl`, update live pointer coordinates imperatively via `applyCursorTooltipPosition` (zero `setMousePos` re-renders during hidden hover delays or mouse movement), and clamp viewport flips against `window.innerWidth`/`window.innerHeight`.
 * @rationale Upgrading native OS `title` hints and syncing copy indicators cleanly in one portal prevents parent overflow clipping and stale browser tooltips across interactive bookshelves and citation cards.
 * @adr ADR-079, ADR-080
 */

import React, { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Check } from 'lucide-react';
import {
  DEFAULT_TOOLTIP_DELAY_MS,
  applyCursorTooltipPosition,
} from '@/hooks/useCursorTooltip';

export { applyCursorTooltipPosition };
import { buildBookShareUrl } from '@/lib/redirect-sanitizer';
import { cn } from '@/lib/utils';

export const BOOK_LINK_COPIED_EVENT = 'bookarium:book-link-copied';
export const COPY_FEEDBACK_DURATION_MS = 1800;

/**
 * Copies the canonical, origin-validated book link (`/read/:id`) to the clipboard
 * and broadcasts a synchronization event for inline tactile indicators and floating tooltips.
 */
export function copyBookLinkToClipboard(bookId: number | string): string {
  const normalizedId = String(bookId);
  const shareUrl = buildBookShareUrl(bookId);

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(shareUrl).catch(() => {});
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(BOOK_LINK_COPIED_EVENT, {
        detail: { bookId: normalizedId, url: shareUrl },
      })
    );
  }

  return shareUrl;
}

/**
 * Event handler helper for unified Title + Author blocks (`[data-copy-book-id]`).
 * Stops click/key event propagation so parent cards or spines do not navigate to the reader,
 * and copies the canonical book link to the clipboard.
 */
export function handleCopyBookLinkClick(
  e: React.MouseEvent | React.KeyboardEvent,
  bookId: number | string
): void {
  if ('key' in e && e.key !== 'Enter' && e.key !== ' ') {
    return;
  }
  if ('key' in e) {
    e.preventDefault();
  }
  e.stopPropagation();
  (e.nativeEvent as Event & { __bookLinkCopied?: boolean }).__bookLinkCopied = true;
  copyBookLinkToClipboard(bookId);
}

/**
 * Subtle inline tactile & desktop affordance rendered beside the book author name
 * inside unified `[data-copy-book-id]` title/author blocks.
 */
export const CopyBookLinkIndicator: React.FC<{
  bookId: number | string;
  className?: string;
}> = ({ bookId, className = '' }) => {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleCopied = (e: Event) => {
      const customEvent = e as CustomEvent<{ bookId: string }>;
      if (customEvent.detail?.bookId === String(bookId)) {
        setIsCopied(true);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          setIsCopied(false);
        }, COPY_FEEDBACK_DURATION_MS);
      }
    };

    window.addEventListener(BOOK_LINK_COPIED_EVENT, handleCopied);
    return () => {
      window.removeEventListener(BOOK_LINK_COPIED_EVENT, handleCopied);
      if (timer) clearTimeout(timer);
    };
  }, [bookId]);

  return (
    <span
      data-testid={`copy-book-link-indicator-${bookId}`}
      aria-hidden="true"
      className={`inline-flex items-center gap-0.5 ml-1.5 align-middle transition-all duration-150 shrink-0 ${
        isCopied
          ? 'text-success opacity-100 font-mono text-[10px] font-semibold'
          : 'text-muted-foreground opacity-55 group-hover/copy:opacity-100 group-hover/copy:text-primary'
      } ${className}`.trim()}
    >
      {isCopied ? (
        <>
          <Check className="w-3 h-3 shrink-0" />
          <span>Copied!</span>
        </>
      ) : (
        <Copy className="w-3 h-3 shrink-0" />
      )}
    </span>
  );
};

export interface CopyBookLinkBlockProps {
  bookId: number | string;
  tooltipText: string;
  ariaLabel?: string;
  as?: 'div' | 'span';
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Reusable `[data-copy-book-id]` click- and keyboard-accessible wrapper for copying
 * canonical `/read/:id` book share links without duplicating clipboard/tooltip attributes.
 */
export const CopyBookLinkBlock: React.FC<CopyBookLinkBlockProps> = ({
  bookId,
  tooltipText,
  ariaLabel,
  as = 'div',
  testId,
  className = '',
  children,
}) => {
  const Component = as;
  return (
    <Component
      data-testid={testId}
      data-copy-book-id={bookId}
      data-tooltip={tooltipText}
      onClick={(e: React.MouseEvent) => handleCopyBookLinkClick(e, bookId)}
      onKeyDown={(e: React.KeyboardEvent) => handleCopyBookLinkClick(e, bookId)}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel || `Copy link to ${tooltipText}`}
      className={cn(
        'group/copy cursor-pointer transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
        className
      )}
    >
      {children}
    </Component>
  );
};

export interface CopyBookLinkButtonProps {
  bookId: number | string;
  title: string;
  author?: string;
  tooltipText?: string;
  ariaLabel?: string;
  testId?: string;
  className?: string;
  indicatorClassName?: string;
}

/**
 * Reusable standalone sibling `<button>` for copying canonical `/read/:id` book links
 * beside interactive `<Link>` titles and author links (no nested interactive roles).
 */
export const CopyBookLinkButton: React.FC<CopyBookLinkButtonProps> = ({
  bookId,
  title,
  author,
  tooltipText,
  ariaLabel,
  testId,
  className,
  indicatorClassName,
}) => {
  const authorLabel = author && author.trim() ? author.trim() : 'Anonymous';
  const resolvedTooltip = tooltipText ?? `${title} — by ${authorLabel}`;
  const resolvedAriaLabel = ariaLabel ?? `Copy link to ${title} by ${authorLabel}`;

  return (
    <button
      type="button"
      data-testid={testId}
      data-copy-book-id={bookId}
      data-tooltip={resolvedTooltip}
      aria-label={resolvedAriaLabel}
      onClick={(e) => handleCopyBookLinkClick(e, bookId)}
      className={cn(
        "group/copy relative inline-flex items-center shrink-0 rounded cursor-pointer transition-colors hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary after:absolute after:-inset-1.5 after:content-['']",
        className
      )}
    >
      <CopyBookLinkIndicator bookId={bookId} className={indicatorClassName} />
    </button>
  );
};

export interface CursorTooltipProps {
  isVisible: boolean;
  mousePos: { x: number; y: number } | null;
  offset?: { x: number; y: number };
  children: React.ReactNode;
  className?: string;
  id?: string;
  testId?: string;
  multiline?: boolean;
  tooltipRef?: React.Ref<HTMLDivElement>;
}

/**
 * Reusable zero-clipping cursor-tracking portal tooltip.
 * Renders directly into document.body to prevent parent container overflow clipping,
 * with automatic viewport right/bottom boundary flipping and optional multi-line wrapping.
 */
export const CursorTooltip: React.FC<CursorTooltipProps> = ({
  isVisible,
  mousePos,
  offset = { x: 12, y: 14 },
  children,
  className = '',
  id,
  testId = 'cursor-tooltip',
  multiline = false,
  tooltipRef,
}) => {
  if (!isVisible || !mousePos || typeof document === 'undefined') {
    return null;
  }

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  const flipX = viewportWidth > 0 && mousePos.x > viewportWidth - 220;
  const flipY = viewportHeight > 0 && mousePos.y > viewportHeight - 80;

  const transformValue =
    !flipX && !flipY
      ? `translate3d(${offset.x}px, ${offset.y}px, 0)`
      : `translate3d(${flipX ? `calc(-100% - ${offset.x}px)` : `${offset.x}px`}, ${
          flipY ? `calc(-100% - ${offset.y}px)` : `${offset.y}px`
        }, 0)`;

  return createPortal(
    <div
      id={id}
      ref={tooltipRef}
      role="tooltip"
      data-testid={testId}
      className={`fixed z-[10020] pointer-events-none items-center transition-opacity duration-150 animate-in fade-in select-none ${className}`}
      style={{
        left: `${mousePos.x}px`,
        top: `${mousePos.y}px`,
        transform: transformValue,
      }}
    >
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-stone-900/95 dark:bg-stone-950/95 sepia:bg-[#1f140e]/95 text-white text-[10px] sm:text-[11px] font-mono font-medium shadow-xl backdrop-blur-xs border border-white/15 ${
          multiline
            ? 'max-w-[260px] sm:max-w-[320px] whitespace-normal text-pretty leading-snug'
            : 'whitespace-nowrap'
        }`}
      >
        {children}
      </span>
    </div>,
    document.body
  );
};

function attachDescribedBy(el: HTMLElement | null, tooltipId: string) {
  if (!el || !tooltipId) return;
  if (!el.hasAttribute('data-original-describedby')) {
    el.setAttribute('data-original-describedby', el.getAttribute('aria-describedby') ?? '');
  }
  const existing = el.getAttribute('aria-describedby');
  const tokens = existing ? existing.split(/\s+/).filter(Boolean) : [];
  if (!tokens.includes(tooltipId)) {
    tokens.push(tooltipId);
    el.setAttribute('aria-describedby', tokens.join(' '));
  }
}

function restoreElementTitle(el: HTMLElement | null) {
  if (!el) return;
  const original = el.getAttribute('data-original-title');
  if (original !== null) {
    if (!el.hasAttribute('title')) {
      el.setAttribute('title', original);
    }
    el.removeAttribute('data-original-title');
  }
  if (el.hasAttribute('data-original-describedby')) {
    const originalDescribedBy = el.getAttribute('data-original-describedby') ?? '';
    if (originalDescribedBy) {
      el.setAttribute('aria-describedby', originalDescribedBy);
    } else {
      el.removeAttribute('aria-describedby');
    }
    el.removeAttribute('data-original-describedby');
  }
}

function findTooltipTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-cursor-tooltip-zone="true"]')) return null;
  return target.closest<HTMLElement>(
    '[title], [data-tooltip], [data-original-title], [data-copy-book-id]'
  );
}

/**
 * Global event-delegated stylized tooltip controller.
 * Automatically upgrades native HTML `title` and `data-tooltip` attributes across the entire app
 * into Bookarium's stylized `CursorTooltip` with a unified 300ms hover delay while suppressing
 * the browser's unstyled OS tooltip during active hover.
 * Also supports `[data-copy-book-id]` unified Title + Author blocks with proprietary Lucide `Copy`
 * and `Check` icons and instant in-place `"Copied link to book!"` confirmation.
 */
export const GlobalTitleTooltip: React.FC<{ delayMs?: number }> = ({
  delayMs = DEFAULT_TOOLTIP_DELAY_MS,
}) => {
  const tooltipId = useId();
  const [tooltipText, setTooltipText] = useState<string>('');
  const [copyBookId, setCopyBookId] = useState<string | null>(null);
  const [isCopiedFeedback, setIsCopiedFeedback] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const activeElementRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyRevertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestMousePosRef = useRef<{ x: number; y: number } | null>(null);
  const isVisibleRef = useRef(false);
  const tooltipElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const clearActiveTooltip = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (copyRevertTimerRef.current) {
        clearTimeout(copyRevertTimerRef.current);
        copyRevertTimerRef.current = null;
      }
      if (activeElementRef.current) {
        restoreElementTitle(activeElementRef.current);
        activeElementRef.current = null;
      }
      isVisibleRef.current = false;
      latestMousePosRef.current = null;
      setIsVisible(false);
      setTooltipText('');
      setCopyBookId(null);
      setIsCopiedFeedback(false);
      setMousePos(null);
    };

    const handleMouseOver = (e: MouseEvent) => {
      if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(hover: none)').matches
      ) {
        return;
      }

      const targetEl = findTooltipTarget(e.target);
      if (!targetEl) {
        clearActiveTooltip();
        return;
      }

      const rawTitle =
        targetEl.getAttribute('title') ??
        targetEl.getAttribute('data-tooltip') ??
        targetEl.getAttribute('data-original-title') ??
        '';
      const trimmed = rawTitle.trim();
      const rawCopyId = targetEl.getAttribute('data-copy-book-id')?.trim() || null;

      if (!trimmed && !rawCopyId) {
        clearActiveTooltip();
        return;
      }

      if (targetEl.hasAttribute('title')) {
        targetEl.setAttribute('data-original-title', rawTitle);
        targetEl.removeAttribute('title');
      }

      const nextPos = { x: e.clientX, y: e.clientY };
      latestMousePosRef.current = nextPos;
      if (isVisibleRef.current && tooltipElRef.current) {
        applyCursorTooltipPosition(tooltipElRef.current, nextPos);
      }

      if (activeElementRef.current === targetEl) {
        return;
      }

      if (activeElementRef.current && activeElementRef.current !== targetEl) {
        restoreElementTitle(activeElementRef.current);
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      if (copyRevertTimerRef.current) {
        clearTimeout(copyRevertTimerRef.current);
        copyRevertTimerRef.current = null;
      }

      activeElementRef.current = targetEl;
      isVisibleRef.current = false;
      setTooltipText(trimmed);
      setCopyBookId(rawCopyId);
      setIsCopiedFeedback(false);
      setIsVisible(false);

      timerRef.current = setTimeout(() => {
        isVisibleRef.current = true;
        if (latestMousePosRef.current) {
          setMousePos(latestMousePosRef.current);
        }
        attachDescribedBy(activeElementRef.current, tooltipId);
        setIsVisible(true);
      }, delayMs);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!activeElementRef.current) return;
      const nextPos = { x: e.clientX, y: e.clientY };
      latestMousePosRef.current = nextPos;
      if (isVisibleRef.current && tooltipElRef.current) {
        applyCursorTooltipPosition(tooltipElRef.current, nextPos);
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      if (!activeElementRef.current) return;
      const related = e.relatedTarget as Node | null;
      if (related && activeElementRef.current.contains(related)) {
        const nestedTarget = findTooltipTarget(related);
        if (!nestedTarget || nestedTarget === activeElementRef.current) {
          return;
        }
      }
      clearActiveTooltip();
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-copy-book-id]')) {
        return;
      }
      if (activeElementRef.current || timerRef.current) {
        clearActiveTooltip();
      }
    };

    const handleDismiss = () => {
      if (activeElementRef.current || timerRef.current) {
        clearActiveTooltip();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        activeElementRef.current?.hasAttribute('data-copy-book-id')
      ) {
        return;
      }
      if (e.key === 'Escape' || activeElementRef.current || timerRef.current) {
        clearActiveTooltip();
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const targetEl = findTooltipTarget(e.target);
      if (!targetEl) {
        clearActiveTooltip();
        return;
      }

      const rawTitle =
        targetEl.getAttribute('title') ??
        targetEl.getAttribute('data-tooltip') ??
        targetEl.getAttribute('data-original-title') ??
        '';
      const trimmed = rawTitle.trim();
      const rawCopyId = targetEl.getAttribute('data-copy-book-id')?.trim() || null;

      if (!trimmed && !rawCopyId) {
        clearActiveTooltip();
        return;
      }

      if (targetEl.hasAttribute('title')) {
        targetEl.setAttribute('data-original-title', rawTitle);
        targetEl.removeAttribute('title');
      }

      const rect = targetEl.getBoundingClientRect();
      const nextPos = { x: rect.left + rect.width / 2, y: rect.bottom };
      latestMousePosRef.current = nextPos;

      if (activeElementRef.current && activeElementRef.current !== targetEl) {
        restoreElementTitle(activeElementRef.current);
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      if (copyRevertTimerRef.current) {
        clearTimeout(copyRevertTimerRef.current);
        copyRevertTimerRef.current = null;
      }

      activeElementRef.current = targetEl;
      isVisibleRef.current = false;
      setTooltipText(trimmed);
      setCopyBookId(rawCopyId);
      setIsCopiedFeedback(false);
      setIsVisible(false);

      timerRef.current = setTimeout(() => {
        isVisibleRef.current = true;
        if (latestMousePosRef.current) {
          setMousePos(latestMousePosRef.current);
        }
        attachDescribedBy(activeElementRef.current, tooltipId);
        setIsVisible(true);
      }, delayMs);
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (!activeElementRef.current) return;
      const related = e.relatedTarget as Node | null;
      if (related && activeElementRef.current.contains(related)) {
        return;
      }
      clearActiveTooltip();
    };

    const handleDocumentClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      const copyEl = e.target.closest<HTMLElement>('[data-copy-book-id]');
      if (!copyEl) return;
      const bookId = copyEl.getAttribute('data-copy-book-id')?.trim();
      if (bookId && !(e as MouseEvent & { __bookLinkCopied?: boolean }).__bookLinkCopied) {
        copyBookLinkToClipboard(bookId);
      }
    };

    const handleBookLinkCopied = (e: Event) => {
      const customEvent = e as CustomEvent<{ bookId: string; url: string }>;
      const copiedBookId = customEvent.detail?.bookId;
      if (!copiedBookId) return;

      if (
        activeElementRef.current &&
        activeElementRef.current.getAttribute('data-copy-book-id') === copiedBookId
      ) {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        if (copyRevertTimerRef.current) {
          clearTimeout(copyRevertTimerRef.current);
        }
        isVisibleRef.current = true;
        if (latestMousePosRef.current) {
          setMousePos(latestMousePosRef.current);
        }
        attachDescribedBy(activeElementRef.current, tooltipId);
        setCopyBookId(copiedBookId);
        setIsCopiedFeedback(true);
        setIsVisible(true);

        copyRevertTimerRef.current = setTimeout(() => {
          setIsCopiedFeedback(false);
          copyRevertTimerRef.current = null;
        }, COPY_FEEDBACK_DURATION_MS);
      }
    };

    document.addEventListener('mouseover', handleMouseOver);
    document.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseout', handleMouseOut);
    document.addEventListener('mousedown', handleMouseDown, { passive: true });
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeyDown, { passive: true });
    window.addEventListener('scroll', handleDismiss, { passive: true, capture: true });
    window.addEventListener(BOOK_LINK_COPIED_EVENT, handleBookLinkCopied);

    return () => {
      clearActiveTooltip();
      document.removeEventListener('mouseover', handleMouseOver);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseout', handleMouseOut);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener(BOOK_LINK_COPIED_EVENT, handleBookLinkCopied);
    };
  }, [delayMs, tooltipId]);

  return (
    <CursorTooltip
      id={tooltipId}
      isVisible={isVisible && Boolean(tooltipText || isCopiedFeedback)}
      mousePos={mousePos}
      tooltipRef={tooltipElRef}
      multiline={!isCopiedFeedback && tooltipText.length > 42}
      testId="global-cursor-tooltip"
    >
      {isCopiedFeedback ? (
        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
          <Check className="w-3 h-3 text-emerald-400 shrink-0" />
          <span>Copied link to book!</span>
        </span>
      ) : copyBookId ? (
        <span className="inline-flex items-center gap-1.5">
          <Copy className="w-3 h-3 text-primary shrink-0" />
          <span>{tooltipText}</span>
        </span>
      ) : (
        <span>{tooltipText}</span>
      )}
    </CursorTooltip>
  );
};


