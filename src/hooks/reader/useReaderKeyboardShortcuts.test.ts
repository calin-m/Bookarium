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
});
