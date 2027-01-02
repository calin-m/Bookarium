'use client';

/**
 * @module src/hooks/useDialogFocusTrap
 * @scope Accessible modal/drawer focus containment and keyboard dismissal hook (`useDialogFocusTrap`).
 * @invariant Maintain a module-level topmost-dialog stack (`activeDialogStack`) so only the topmost open trap handles `Escape` (calling `preventDefault()` and `stopPropagation()`) and `Tab`/`Shift+Tab`; filter out disabled, `aria-hidden`, `[inert]`, `[hidden]`, and `display: none`/`visibility: hidden` ancestors via JSDOM-safe `getComputedStyle`; support `autoFocus: true | false | 'container'`; ref-count `document.documentElement` scroll locking when `lockBodyScroll` is true; optionally ref-count background `inert` on non-dialog `document.body` siblings (`inertBackground`, skipping tooltips and live alerts) and restore them cleanly before returning focus to `previousFocusRef` on teardown.
 * @rationale Enforces WCAG 2.2 AA dialog focus containment cleanly across nested modals/drawers without double-closing on Escape, stealing focus off-screen, or re-binding keyboard listeners across parent re-renders.
 * @adr ADR-058
 */

import { useEffect, useRef, type RefObject } from 'react';

const TABBABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const activeDialogStack: symbol[] = [];
let scrollLockCount = 0;
let previousHtmlOverflow = '';
const inertRefCounts = new Map<HTMLElement, number>();
const originallyInertElements = new Set<HTMLElement>();

function isElementHiddenByStyle(el: HTMLElement, boundary: HTMLElement): boolean {
  if (el.hasAttribute('hidden')) return true;
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return false;
  }
  let current: HTMLElement | null = el;
  while (current) {
    if (current.hasAttribute('hidden')) return true;
    const style = window.getComputedStyle(current);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return true;
    }
    if (current === boundary) break;
    current = current.parentElement;
  }
  return false;
}

function findBodyChildRoot(container: HTMLElement | null): HTMLElement | null {
  if (typeof document === 'undefined' || !container) return null;
  let current: HTMLElement | null = container;
  while (current && current.parentElement && current.parentElement !== document.body) {
    current = current.parentElement;
  }
  return current?.parentElement === document.body ? current : null;
}

function acquireInertBackground(container: HTMLElement | null): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const dialogRoot = findBodyChildRoot(container);
  if (!dialogRoot) return [];

  const affected: HTMLElement[] = [];
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child === dialogRoot) continue;
    if (
      child.hasAttribute('data-cursor-tooltip') ||
      child.getAttribute('role') === 'alert' ||
      child.getAttribute('role') === 'status' ||
      child.querySelector('[role="alert"], [role="status"]')
    ) {
      continue;
    }
    const count = inertRefCounts.get(child) ?? 0;
    if (count === 0) {
      if (child.hasAttribute('inert')) {
        originallyInertElements.add(child);
      } else {
        child.setAttribute('inert', '');
      }
    }
    inertRefCounts.set(child, count + 1);
    affected.push(child);
  }
  return affected;
}

function releaseInertBackground(affected: HTMLElement[]): void {
  for (const el of affected) {
    const count = inertRefCounts.get(el) ?? 0;
    if (count <= 1) {
      inertRefCounts.delete(el);
      if (originallyInertElements.has(el)) {
        originallyInertElements.delete(el);
      } else {
        el.removeAttribute('inert');
      }
    } else {
      inertRefCounts.set(el, count - 1);
    }
  }
}

export function getTabbableElementsInContainer(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      (typeof el.closest !== 'function' ||
        (!el.closest('[inert]') && !el.closest('[aria-hidden="true"]'))) &&
      !isElementHiddenByStyle(el, container)
  );
}

export interface UseDialogFocusTrapOptions {
  /** Whether the modal or drawer is currently open. */
  isOpen: boolean;
  /** Container element that bounds Tab / Shift+Tab navigation. */
  containerRef: RefObject<HTMLElement | null>;
  /** Callback invoked when the user presses Escape. */
  onClose: () => void;
  /**
   * Initial focus placement on open when focus is outside container (default: true).
   * - `true`: focuses the first enabled, visible tabbable descendant.
   * - `'container'`: focuses `containerRef.current` directly (expects `tabIndex={-1}`).
   * - `false`: leaves initial focus untouched.
   */
  autoFocus?: boolean | 'container';
  /** Lock `document.documentElement` scroll via ref-counting while open (default: true). */
  lockBodyScroll?: boolean;
  /** Mark unrelated `document.body` siblings `inert` while open (default: false). */
  inertBackground?: boolean;
}

/**
 * Shared accessible focus-trap, Escape dismissal, body scroll lock, background inert,
 * and previous-focus restoration hook used across dialogs and bottom sheets.
 */
export function useDialogFocusTrap({
  isOpen,
  containerRef,
  onClose,
  autoFocus = true,
  lockBodyScroll = true,
  inertBackground = false,
}: UseDialogFocusTrapOptions): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const trapId = Symbol('dialog-focus-trap');
    activeDialogStack.push(trapId);

    if (typeof document !== 'undefined') {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
    }

    let didLockScroll = false;
    if (lockBodyScroll && typeof document !== 'undefined') {
      if (scrollLockCount === 0) {
        previousHtmlOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
      }
      scrollLockCount += 1;
      didLockScroll = true;
    }

    const inertedElements = inertBackground ? acquireInertBackground(containerRef.current) : [];

    const isTopmost = (): boolean =>
      activeDialogStack.length > 0 && activeDialogStack[activeDialogStack.length - 1] === trapId;

    const getTabbableElements = (): HTMLElement[] =>
      getTabbableElementsInContainer(containerRef.current);

    const timer =
      autoFocus === 'container' || autoFocus === true
        ? setTimeout(() => {
            if (!isTopmost()) return;
            if (
              containerRef.current &&
              (!document.activeElement || !containerRef.current.contains(document.activeElement))
            ) {
              if (autoFocus === 'container') {
                containerRef.current.focus({ preventScroll: true });
              } else {
                const tabbables = getTabbableElements();
                if (tabbables.length > 0) {
                  tabbables[0].focus({ preventScroll: true });
                }
              }
            }
          }, 0)
        : undefined;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isTopmost()) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab') {
        const tabbables = getTabbableElements();
        if (tabbables.length === 0) {
          e.preventDefault();
          return;
        }

        const firstElement = tabbables[0];
        const lastElement = tabbables[tabbables.length - 1];

        if (e.shiftKey) {
          if (
            document.activeElement === firstElement ||
            !containerRef.current?.contains(document.activeElement)
          ) {
            e.preventDefault();
            lastElement.focus({ preventScroll: true });
          }
        } else {
          if (
            document.activeElement === lastElement ||
            !containerRef.current?.contains(document.activeElement)
          ) {
            e.preventDefault();
            firstElement.focus({ preventScroll: true });
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      window.removeEventListener('keydown', handleKeyDown);

      const stackIdx = activeDialogStack.lastIndexOf(trapId);
      if (stackIdx !== -1) {
        activeDialogStack.splice(stackIdx, 1);
      }

      if (didLockScroll && typeof document !== 'undefined') {
        scrollLockCount = Math.max(0, scrollLockCount - 1);
        if (scrollLockCount === 0) {
          document.documentElement.style.overflow = previousHtmlOverflow;
        }
      }

      if (inertedElements.length > 0) {
        releaseInertBackground(inertedElements);
      }

      if (
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function' &&
        typeof document !== 'undefined' &&
        document.body.contains(previousFocusRef.current)
      ) {
        previousFocusRef.current.focus({ preventScroll: true });
      }
    };
  }, [isOpen, containerRef, autoFocus, lockBodyScroll, inertBackground]);
}
