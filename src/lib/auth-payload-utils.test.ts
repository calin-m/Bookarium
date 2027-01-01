import { describe, it, expect } from 'vitest';
import type { User } from '@supabase/supabase-js';
import {
  sanitizePersistedAuthProfile,
  sanitizePersistedAuthUser,
  extractSupabaseError,
  isRpcUnavailableError,
  isDefinitiveAuthInvalidError,
  validateUsername,
  sanitizeProfileUpdatePayload,
  extractPendingProfileEntry,
  isInvalidPasswordCredentialsError,
  DEFINITIVE_AUTH_ERROR_CODES,
  WRITABLE_PROFILE_COLUMNS,
} from './auth-payload-utils';

describe('auth-payload-utils', () => {
  it('sanitizes persisted auth users down to non-sensitive UI metadata', () => {
    expect(sanitizePersistedAuthUser(null)).toBeNull();
    expect(sanitizePersistedAuthUser({ id: '' } as User)).toBeNull();

    const fullUser = {
      id: 'user-123',
      email: 'austen@bookarium.org',
      email_confirmed_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
      phone: '+15550100',
      recovery_sent_at: '2026-02-01T00:00:00Z',
      identities: [{ id: 'id-1' }],
      factors: [{ id: 'fac-1' }],
      app_metadata: {
        provider: 'google',
        providers: ['google', 'email', 123],
        secret_claim: 'strip-me',
      },
      user_metadata: {
        display_name: 'Jane Austen',
        avatar_url: 'https://example.com/avatar.png',
        full_name: 'Jane Austen',
      },
      aud: 'custom',
    } as unknown as User;

    const sanitized = sanitizePersistedAuthUser(fullUser);
    expect(sanitized).toEqual({
      id: 'user-123',
      email: 'austen@bookarium.org',
      email_confirmed_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
      app_metadata: {
        provider: 'google',
        providers: ['google', 'email'],
      },
      user_metadata: {
        display_name: 'Jane Austen',
      },
      aud: 'authenticated',
    });
    expect(sanitized).not.toHaveProperty('phone');
    expect(sanitized).not.toHaveProperty('identities');
    expect(sanitized).not.toHaveProperty('factors');
    expect(sanitized).not.toHaveProperty('recovery_sent_at');
  });

  it('Batch C (SEC-I3): sanitizes persisted auth profiles by stripping deletion_requested_at and unknown fields', () => {
    expect(sanitizePersistedAuthProfile(null)).toBeNull();
    const cleaned = sanitizePersistedAuthProfile({
      id: 'user-123',
      display_name: 'Jane Austen',
      username: 'jane',
      bio: 'Author',
      bio_book_id: 1342,
      bio_book_title: 'Pride and Prejudice',
      bio_book_author: 'Jane Austen',
      is_public: true,
      show_streak: true,
      show_challenge: false,
      show_bookshelves: true,
      show_saved_books: false,
      show_custom_shelves: true,
      preferences: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
      deletion_requested_at: '2026-03-01T00:00:00Z',
      extra_server_field: 'strip-me',
    } as unknown as Parameters<typeof sanitizePersistedAuthProfile>[0]);
    expect(cleaned).not.toBeNull();
    expect(cleaned?.deletion_requested_at).toBeNull();
    expect(cleaned).not.toHaveProperty('extra_server_field');
    expect(cleaned?.display_name).toBe('Jane Austen');
  });

  it('extracts structured Supabase errors and detects unavailable RPC errors', () => {
    expect(extractSupabaseError(null)).toBeNull();
    expect(extractSupabaseError({ data: [] })).toBeNull();
    expect(extractSupabaseError({ error: 'string-err' })).toBeNull();
    expect(extractSupabaseError({ error: { code: 'PGRST202', message: 'missing fn' } })).toEqual({
      code: 'PGRST202',
      message: 'missing fn',
    });

    expect(isRpcUnavailableError(null)).toBe(false);
    expect(isRpcUnavailableError({ code: 'PGRST202' })).toBe(true);
    expect(isRpcUnavailableError({ code: '42883' })).toBe(true);
    expect(isRpcUnavailableError({ message: 'Could not find the function in schema' })).toBe(true);
    expect(
      isRpcUnavailableError(
        { message: 'function delete_current_user() does not exist' },
        'delete_current_user'
      )
    ).toBe(true);
    expect(isRpcUnavailableError({ code: '42501', message: 'permission denied' })).toBe(false);
  });

  it('distinguishes definitive invalid auth errors from transient reload aborts', () => {
    expect(isDefinitiveAuthInvalidError(null)).toBe(false);
    expect(isDefinitiveAuthInvalidError('network error')).toBe(false);
    expect(isDefinitiveAuthInvalidError({ status: 400 })).toBe(true);
    expect(isDefinitiveAuthInvalidError({ status: 401 })).toBe(true);
    expect(isDefinitiveAuthInvalidError({ status: 403 })).toBe(true);
    expect(isDefinitiveAuthInvalidError({ status: 503 })).toBe(false);
    expect(isDefinitiveAuthInvalidError({ name: 'AuthSessionMissingError' })).toBe(true);

    for (const code of DEFINITIVE_AUTH_ERROR_CODES) {
      expect(isDefinitiveAuthInvalidError({ code })).toBe(true);
    }
    expect(isDefinitiveAuthInvalidError({ code: 'over_request_rate_limit' })).toBe(false);
  });

  it('validates usernames against length and character bounds', () => {
    expect(validateUsername('   ')).toEqual({
      isValid: false,
      error: 'Username cannot be empty.',
    });
    expect(validateUsername('ab')).toEqual({
      isValid: false,
      error: 'Username must be at least 3 characters long.',
    });
    expect(validateUsername('a'.repeat(31))).toEqual({
      isValid: false,
      error: 'Username cannot exceed 30 characters.',
    });
    expect(validateUsername('jane.austen!')).toEqual({
      isValid: false,
      error: 'Username can only contain letters, numbers, underscores, and hyphens.',
    });
    expect(validateUsername('  jane_austen-1775  ')).toEqual({
      isValid: true,
      error: null,
    });
  });

  it('sanitizes profile update payloads via explicit 15-column allowlist and enforces account-scoped pending entries', () => {
    expect(WRITABLE_PROFILE_COLUMNS.size).toBe(15);
    expect(WRITABLE_PROFILE_COLUMNS.has('show_in_directory')).toBe(true);
    expect(WRITABLE_PROFILE_COLUMNS.has('display_name')).toBe(true);
    expect(WRITABLE_PROFILE_COLUMNS.has('username')).toBe(true);
    expect(WRITABLE_PROFILE_COLUMNS.has('preferences')).toBe(true);
    expect(WRITABLE_PROFILE_COLUMNS.has('updated_at')).toBe(true);
    expect(WRITABLE_PROFILE_COLUMNS.has('id')).toBe(false);
    expect(WRITABLE_PROFILE_COLUMNS.has('created_at')).toBe(false);
    expect(WRITABLE_PROFILE_COLUMNS.has('preferred_theme')).toBe(false);
    expect(WRITABLE_PROFILE_COLUMNS.has('font_size')).toBe(false);
    expect(WRITABLE_PROFILE_COLUMNS.has('deletion_requested_at')).toBe(false);
    expect(WRITABLE_PROFILE_COLUMNS.has('future_admin_flag')).toBe(false);

    expect(sanitizeProfileUpdatePayload(null)).toBeNull();
    expect(
      sanitizeProfileUpdatePayload(['not', 'an', 'object'] as unknown as Record<string, unknown>)
    ).toBeNull();
    expect(
      sanitizeProfileUpdatePayload({
        id: 'spoofed-id',
        created_at: '2020-01-01T00:00:00Z',
        preferred_theme: 'dark',
        font_size: 20,
        deletion_requested_at: '2026-01-01T00:00:00Z',
        future_server_column: true,
        updated_at: '2026-01-01T00:00:00Z',
      })
    ).toBeNull();

    const protoPolluted = JSON.parse(
      '{"display_name":"Jane Austen","__proto__":{"polluted":true},"constructor":"evil","is_admin":true,"updated_at":"2026-01-01T00:00:00Z"}'
    );
    expect(sanitizeProfileUpdatePayload(protoPolluted)).toEqual({
      display_name: 'Jane Austen',
      updated_at: '2026-01-01T00:00:00Z',
    });

    expect(
      sanitizeProfileUpdatePayload({
        id: 'spoofed-id',
        created_at: '2020-01-01T00:00:00Z',
        display_name: 'Jane Austen',
        preferred_theme: 'dark',
        font_size: undefined,
        updated_at: '2026-01-01T00:00:00Z',
      })
    ).toEqual({
      display_name: 'Jane Austen',
      updated_at: '2026-01-01T00:00:00Z',
    });

    expect(extractPendingProfileEntry(null, 'u1')).toBeNull();
    expect(extractPendingProfileEntry([], 'u1')).toBeNull();
    expect(extractPendingProfileEntry({ userId: 'u2', patch: { display_name: 'A' } }, 'u1')).toBeNull();
    expect(
      extractPendingProfileEntry(
        {
          userId: 'u1',
          patch: { preferred_theme: 'sepia', updated_at: '2026-01-01T00:00:00Z' },
        },
        'u1'
      )
    ).toBeNull();

    expect(
      extractPendingProfileEntry(
        {
          userId: 'u1',
          patch: { bio: 'Reader of classics', preferred_theme: 'sepia' },
        },
        'u1'
      )
    ).toEqual({
      userId: 'u1',
      patch: { bio: 'Reader of classics' },
    });
  });

  it('classifies invalid password credentials errors cleanly', () => {
    expect(isInvalidPasswordCredentialsError(null)).toBe(false);
    expect(isInvalidPasswordCredentialsError({ code: 'invalid_credentials' })).toBe(true);
    expect(isInvalidPasswordCredentialsError({ message: 'Invalid login credentials' })).toBe(true);
    expect(isInvalidPasswordCredentialsError({ message: 'Rate limited' })).toBe(false);
  });
});
