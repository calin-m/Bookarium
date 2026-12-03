'use client';

import { useEffect } from 'react';

export interface UseReaderKeyboardShortcutsParams {
  onToggleSearch: () => void;
  onNextPage: () => void;
  onPrevPage: () => void;
}

/**
 * Registers Focus Reader keyboard search (`Ctrl/Cmd+F`, `/`) and paginated navigation shortcuts
 * (`ArrowLeft`/`ArrowRight`, `PageUp`/`PageDown`) without colliding with `Escape` exit interception.
 */
export function useReaderKeyboardShortcuts({
  onToggleSearch,
  onNextPage,
  onPrevPage,
}: UseReaderKeyboardShortcutsParams): void {
  // Keyboard shortcut: Ctrl+F / Cmd+F or '/' to toggle search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput =
        activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;

      if ((e.key === 'f' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !isInput)) {
        e.preventDefault();
        onToggleSearch();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onToggleSearch]);

  // Keyboard Navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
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
  }, [onPrevPage, onNextPage]);
}
