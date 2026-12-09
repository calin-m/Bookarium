import { describe, it, expect, vi } from 'vitest';
import {
  fetchPublicProfileRowByUsername,
  fetchPublicReadingHabitsRow,
  isPublicShelfEligible,
  isValidScholarHandle,
  normalizeScholarHandle,
  resolveShelfVisibilityFlags,
} from './public-profile-queries';

describe('public-profile-queries', () => {
  it('normalizes handles without throwing on malformed percent encodings and validates handle syntax', () => {
    expect(normalizeScholarHandle('  Jane_Austen%20 ')).toBe('jane_austen');
    expect(normalizeScholarHandle('%E0%A4%A')).toBe('%e0%a4%a');

    expect(isValidScholarHandle('jane_austen-1')).toBe(true);
    expect(isValidScholarHandle('')).toBe(false);
    expect(isValidScholarHandle('invalid handle!')).toBe(false);
    expect(isValidScholarHandle('a'.repeat(41))).toBe(false);
  });

  it('resolves shelf visibility flags and filters public shelves safely', () => {
    const legacyFlags = resolveShelfVisibilityFlags({ show_bookshelves: false });
    expect(legacyFlags).toEqual({ showSavedBooks: false, showCustomShelves: false });

    const mixedFlags = resolveShelfVisibilityFlags({
      show_bookshelves: true,
      show_saved_books: true,
      show_custom_shelves: false,
    });
    expect(isPublicShelfEligible({ is_default: true, is_public: true }, mixedFlags)).toBe(true);
    expect(isPublicShelfEligible({ is_default: true, is_public: false }, mixedFlags)).toBe(false);
    expect(isPublicShelfEligible({ is_default: false, is_public: true }, mixedFlags)).toBe(false);
  });

  it('uses get_public_profile_by_username RPC when available, honors strict RPC errors, and neutralizes ILIKE wildcards', async () => {
    const rpcOkClient = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ username: 'Jane_Austen', is_public: true, display_name: 'Jane' }],
        error: null,
      }),
      from: vi.fn(),
    };
    const okRes = await fetchPublicProfileRowByUsername(rpcOkClient, 'jane_austen', {
      selectColumns: 'username, is_public',
    });
    expect(okRes).toEqual({
      data: { username: 'Jane_Austen', is_public: true, display_name: 'Jane' },
      error: null,
    });
    expect(rpcOkClient.from).not.toHaveBeenCalled();

    // Real RPC outage when fallbackOnAnyRpcError is false returns error without fallback
    const rpcErrClient = {
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: '57014', message: 'statement timeout' },
      }),
      from: vi.fn(),
    };
    const strictErr = await fetchPublicProfileRowByUsername(rpcErrClient, 'jane_austen', {
      selectColumns: 'username, is_public',
      fallbackOnAnyRpcError: false,
    });
    expect(strictErr).toEqual({
      data: null,
      error: { code: '57014', message: 'statement timeout' },
    });
    expect(rpcErrClient.from).not.toHaveBeenCalled();

    // Missing RPC falls back to escaped .ilike() and rejects SQL '_' wildcard false matches
    const ilikeMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        abortSignal: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { username: 'janexausten', is_public: true },
            error: null,
          }),
        }),
      }),
    });
    const fallbackWildcardClient = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'missing' } }),
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ ilike: ilikeMock }),
      }),
    };
    const wildcardRes = await fetchPublicProfileRowByUsername(
      fallbackWildcardClient,
      'jane_austen',
      { selectColumns: 'username, is_public', timeoutMs: 1500 }
    );
    expect(ilikeMock).toHaveBeenCalledWith('username', 'jane\\_austen');
    expect(wildcardRes).toEqual({ data: null, error: null });
  });

  it('resolves public reading habits via RPC with legacy table fallback', async () => {
    const rpcClient = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ annual_goal: 24, active_dates: ['2026-01-01'], completed_books_count: 5 }],
        error: null,
      }),
      from: vi.fn(),
    };
    expect(await fetchPublicReadingHabitsRow(rpcClient, 'u1')).toEqual({
      annual_goal: 24,
      active_dates: ['2026-01-01'],
      completed_books_count: 5,
    });

    const fallbackClient = {
      rpc: vi.fn().mockRejectedValue(new Error('rpc offline')),
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { annual_goal: 12, active_dates: [], completed_books_count: 3 },
              error: null,
            }),
          }),
        }),
      }),
    };
    expect(await fetchPublicReadingHabitsRow(fallbackClient, 'u1')).toEqual({
      annual_goal: 12,
      active_dates: [],
      completed_books_count: 3,
    });

    const rpcAbortSignalMock = vi.fn().mockResolvedValue({
      data: [{ annual_goal: 30, active_dates: ['2026-02-01'], completed_books_count: 9 }],
      error: null,
    });
    const timedRpcClient = {
      rpc: vi.fn().mockReturnValue({ abortSignal: rpcAbortSignalMock }),
      from: vi.fn(),
    };
    expect(await fetchPublicReadingHabitsRow(timedRpcClient, 'u1', { timeoutMs: 1500 })).toEqual({
      annual_goal: 30,
      active_dates: ['2026-02-01'],
      completed_books_count: 9,
    });
    expect(rpcAbortSignalMock).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
});
