'use client';

/**
 * @module src/hooks/reader/useReaderKeyboardShortcuts
 * @scope Focus Reader keyboard shortcut coordinator handling `Ctrl/Cmd+F`/`/` in-book search toggles and `ArrowLeft`/`ArrowRight`/`PageUp`/`PageDown` pagination for `BookReaderClient.tsx` with modifier, `contentEditable`, active-overlay, and scroll-mode guards.
 */

import { useEffect } from 'react';

export interface UseReaderKeyboardShortcutsParams {
  onToggleSearch: () => void;
  onNextPage: () => void;
  onPrevPage: () => void;
  isPaginationEnabled?: boolean;
  isOverlayActive?: boolean;
  isSearchOpen?: boolean;
}

function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

/**
 * Registers Focus Reader keyboard search (`Ctrl/Cmd+F`, `/`) and paginated navigation shortcuts
 * (`ArrowLeft`/`ArrowRight`, `PageUp`/`PageDown`) without colliding with browser modifiers,
 * editable fields, active overlays, scroll-mode native paging, or `Escape` exit interception.
 */
export function useReaderKeyboardShortcuts({
  onToggleSearch,
  onNextPage,
  onPrevPage,
  isPaginationEnabled = true,
  isOverlayActive = false,
  isSearchOpen = false,
}: UseReaderKeyboardShortcutsParams): void {
  // Keyboard shortcut: Ctrl+F / Cmd+F or unmodified '/' to toggle search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isEditable =
        isEditableShortcutTarget(document.activeElement) || isEditableShortcutTarget(e.target);
      const isSearchCombo =
        e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey) && !e.altKey;
      const isSlashAllowed = !isOverlayActive || isSearchOpen;
      const isSlashShortcut =
        e.key === '/' && !isEditable && isSlashAllowed && !e.ctrlKey && !e.metaKey && !e.altKey;

      if (isSearchCombo || isSlashShortcut) {
        e.preventDefault();
        onToggleSearch();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onToggleSearch, isOverlayActive, isSearchOpen]);

  // Keyboard Navigation (paginated mode only, unmodified keys, no open overlay)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPaginationEnabled || isOverlayActive) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isEditableShortcutTarget(e.target) || isEditableShortcutTarget(document.activeElement)) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        onNextPage();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        onPrevPage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPrevPage, onNextPage, isPaginationEnabled, isOverlayActive]);
}
