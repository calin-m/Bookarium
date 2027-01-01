import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDictionaryLookup } from './useDictionaryLookup';

let mockIsOffline = false;
vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOffline: mockIsOffline }),
}));

function makeWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client }, children);
  };
}

describe('useDictionaryLookup', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockIsOffline = false;
  });

  it('fetches /api/dictionary?prefix= only when enabled for English words and resolves shard entries', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        prefix: 'co',
        entries: {
          countenance: { pos: 'n.', defs: ['Appearance or expression of the face.'] },
        },
      }),
    } as Response);

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useDictionaryLookup({ word: 'countenance', bookLanguage: 'en', enabled }),
      { wrapper: makeWrapper(), initialProps: { enabled: false } }
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.result).toBeNull();

    rerender({ enabled: true });
    await waitFor(() => {
      expect(result.current.result?.source).toBe('websters-1913');
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/dictionary?prefix=co',
      expect.objectContaining({ headers: { Accept: 'application/json' } })
    );
  });

  it('falls back to CLASSIC_ARCHAIC_GLOSSARY offline and skips fetching for non-English books', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    mockIsOffline = true;

    const offlineHook = renderHook(
      () => useDictionaryLookup({ word: 'perchance', bookLanguage: 'en', enabled: true }),
      { wrapper: makeWrapper() }
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(offlineHook.result.current.result?.source).toBe('classic-glossary');

    mockIsOffline = false;
    const frenchHook = renderHook(
      () => useDictionaryLookup({ word: 'bonjour', bookLanguage: 'fr', enabled: true }),
      { wrapper: makeWrapper() }
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(frenchHook.result.current.isNonEnglish).toBe(true);
    expect(frenchHook.result.current.result).toBeNull();
  });

  it('never throws when rendered without a QueryClientProvider', () => {
    const { result } = renderHook(() =>
      useDictionaryLookup({ word: 'alack', bookLanguage: 'en', enabled: true })
    );
    expect(result.current.result).toMatchObject({
      word: 'alack',
      source: 'classic-glossary',
    });
    expect(result.current.isLoading).toBe(false);
  });
});
