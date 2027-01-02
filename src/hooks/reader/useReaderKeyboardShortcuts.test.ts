import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useReaderKeyboardShortcuts } from './useReaderKeyboardShortcuts';

describe('useReaderKeyboardShortcuts', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('triggers search on Ctrl/Cmd+F and slash outside form fields, and triggers pagination arrows cleanly', () => {
    const onToggleSearch = vi.fn();
    const onNextPage = vi.fn();
    const onPrevPage = vi.fn();

    renderHook(() =>
      useReaderKeyboardShortcuts({
        onToggleSearch,
        onNextPage,
        onPrevPage,
      })
    );

    const ctrlF = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true });
    window.dispatchEvent(ctrlF);
    expect(ctrlF.defaultPrevented).toBe(true);
    expect(onToggleSearch).toHaveBeenCalledTimes(1);

    const slashEv = new KeyboardEvent('keydown', { key: '/', cancelable: true });
    window.dispatchEvent(slashEv);
    expect(slashEv.defaultPrevented).toBe(true);
    expect(onToggleSearch).toHaveBeenCalledTimes(2);

    const nextEv = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    window.dispatchEvent(nextEv);
    expect(nextEv.defaultPrevented).toBe(true);
    expect(onNextPage).toHaveBeenCalledTimes(1);

    const pageDownEv = new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true });
    window.dispatchEvent(pageDownEv);
    expect(onNextPage).toHaveBeenCalledTimes(2);

    const prevEv = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true });
    window.dispatchEvent(prevEv);
    expect(prevEv.defaultPrevented).toBe(true);
    expect(onPrevPage).toHaveBeenCalledTimes(1);
  });

  it('ignores slash and arrow shortcuts when typing inside inputs or textareas, while still allowing Ctrl+F', () => {
    const onToggleSearch = vi.fn();
    const onNextPage = vi.fn();
    const onPrevPage = vi.fn();

    renderHook(() =>
      useReaderKeyboardShortcuts({
        onToggleSearch,
        onNextPage,
        onPrevPage,
      })
    );

    const inputEl = document.createElement('input');
    document.body.appendChild(inputEl);
    inputEl.focus();

    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    expect(onToggleSearch).not.toHaveBeenCalled();
    expect(onNextPage).not.toHaveBeenCalled();
    expect(onPrevPage).not.toHaveBeenCalled();

    // Ctrl+F remains active inside inputs so reader find can override browser find
    const ctrlF = new KeyboardEvent('keydown', {
      key: 'f',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    inputEl.dispatchEvent(ctrlF);
    expect(ctrlF.defaultPrevented).toBe(true);
    expect(onToggleSearch).toHaveBeenCalledTimes(1);
  });

  it('respects modifier keys, scroll-mode pagination disable, contentEditable, and active overlays', () => {
    const onToggleSearch = vi.fn();
    const onNextPage = vi.fn();
    const onPrevPage = vi.fn();

    const { rerender } = renderHook(
      ({ isPaginationEnabled, isOverlayActive }) =>
        useReaderKeyboardShortcuts({
          onToggleSearch,
          onNextPage,
          onPrevPage,
          isPaginationEnabled,
          isOverlayActive,
        }),
      { initialProps: { isPaginationEnabled: true, isOverlayActive: false } }
    );

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, cancelable: true }));
    expect(onPrevPage).not.toHaveBeenCalled();
    expect(onNextPage).not.toHaveBeenCalled();
    expect(onToggleSearch).not.toHaveBeenCalled();

    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    document.body.appendChild(editable);
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(onNextPage).not.toHaveBeenCalled();

    // Scroll mode disables PageUp/PageDown/Arrow paging
    rerender({ isPaginationEnabled: false, isOverlayActive: false });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(onNextPage).not.toHaveBeenCalled();

    // Open modal dialog blocks slash and arrow shortcuts while preserving Ctrl+F
    rerender({ isPaginationEnabled: true, isOverlayActive: false });
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(onToggleSearch).not.toHaveBeenCalled();
    expect(onNextPage).not.toHaveBeenCalled();
    dialog.remove();

    // Open overlays suppress '/' and pagination shortcuts
    rerender({ isPaginationEnabled: true, isOverlayActive: true });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(onToggleSearch).not.toHaveBeenCalled();
    expect(onNextPage).not.toHaveBeenCalled();

    // Disabling single-key slash shortcut keeps Ctrl+F active (WCAG 2.1.4)
    const onToggleDisabled = vi.fn();
    const disabledHook = renderHook(() =>
      useReaderKeyboardShortcuts({
        onToggleSearch: onToggleDisabled,
        onNextPage,
        onPrevPage,
        isSlashShortcutEnabled: false,
      })
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
    expect(onToggleDisabled).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true }));
    expect(onToggleDisabled).toHaveBeenCalledTimes(1);
    disabledHook.unmount();
  });
});
