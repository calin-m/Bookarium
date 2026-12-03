import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOfflineToggleConfirm } from './useOfflineToggleConfirm';
import type { CatalogBook } from '@/types/book.types';

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: [],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: { 'image/jpeg': '/api/books/content?id=1342&type=cover' },
  download_count: 50000,
};

describe('useOfflineToggleConfirm', () => {
  it('downloads non-offline volumes directly and prompts before removing offline copies', async () => {
    let offline = false;
    const downloadBook = vi.fn(async () => {
      offline = true;
    });
    const removeBook = vi.fn(async () => {
      offline = false;
    });

    const { result } = renderHook(() =>
      useOfflineToggleConfirm({
        removeBook,
        isBookOffline: () => offline,
        downloadBook,
      })
    );

    expect(result.current.isRemoveOfflineModalOpen).toBe(false);

    // 1. Not offline yet -> triggers download immediately
    await act(async () => {
      await result.current.handleToggleOfflineBook(sampleBook);
    });
    expect(downloadBook).toHaveBeenCalledWith(sampleBook);
    expect(result.current.isRemoveOfflineModalOpen).toBe(false);

    // 2. Now offline -> opens confirmation modal
    await act(async () => {
      await result.current.handleToggleOfflineBook(sampleBook);
    });
    expect(result.current.isRemoveOfflineModalOpen).toBe(true);
    expect(result.current.bookToRemoveOffline?.id).toBe(1342);

    // 3. Cancel closes without calling removeBook
    act(() => {
      result.current.closeRemoveOfflineModal();
    });
    expect(result.current.isRemoveOfflineModalOpen).toBe(false);
    expect(removeBook).not.toHaveBeenCalled();

    // 4. Direct request + confirm calls removeBook and closes modal
    act(() => {
      result.current.requestRemoveOfflineBook(sampleBook);
    });
    expect(result.current.isRemoveOfflineModalOpen).toBe(true);

    await act(async () => {
      await result.current.confirmRemoveOfflineBook();
    });
    expect(removeBook).toHaveBeenCalledWith(1342);
    expect(result.current.isRemoveOfflineModalOpen).toBe(false);
    expect(result.current.bookToRemoveOffline).toBeNull();
  });

  it('no-ops cleanly when confirmRemoveOfflineBook is invoked with no pending book', async () => {
    const removeBook = vi.fn();
    const { result } = renderHook(() => useOfflineToggleConfirm({ removeBook }));

    await act(async () => {
      await result.current.confirmRemoveOfflineBook();
    });
    expect(removeBook).not.toHaveBeenCalled();
  });
});
