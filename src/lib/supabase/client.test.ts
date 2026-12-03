import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createBrowserClient } from '@supabase/ssr';
import {
  createClient,
  isSupabaseConfigured,
  SUPABASE_AUTH_COOKIE_PATTERN,
  sanitizeSupabaseUrl,
  sanitizeForwardedUserAgent,
} from './client';

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: vi.fn(() => ({
    auth: { getUser: vi.fn() },
  })),
}));

describe('src/lib/supabase/client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('sanitizeSupabaseUrl', () => {
    it('returns placeholder URL when input is undefined, empty, or only slashes', () => {
      expect(sanitizeSupabaseUrl(undefined)).toBe('https://placeholder.supabase.co');
      expect(sanitizeSupabaseUrl('')).toBe('https://placeholder.supabase.co');
      expect(sanitizeSupabaseUrl('   ///   ')).toBe('https://placeholder.supabase.co');
    });

    it('strips trailing /rest/v1 suffixes and trailing slashes', () => {
      expect(sanitizeSupabaseUrl('https://project.supabase.co/rest/v1/')).toBe(
        'https://project.supabase.co'
      );
      expect(sanitizeSupabaseUrl('https://project.supabase.co/rest/')).toBe(
        'https://project.supabase.co'
      );
      expect(sanitizeSupabaseUrl('  https://project.supabase.co///  ')).toBe(
        'https://project.supabase.co'
      );
    });
  });

  describe('createClient', () => {
    it('initializes createBrowserClient with sanitized URL and anon key fallback', () => {
      const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      try {
        delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        const client = createClient();
        expect(client).toBeDefined();
        expect(createBrowserClient).toHaveBeenCalledWith(
          'https://placeholder.supabase.co',
          'placeholder-anon-key',
          { cookieOptions: { path: '/', sameSite: 'lax', secure: false } }
        );

        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://live.supabase.co/rest/v1';
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-public-key';

        createClient();
        expect(createBrowserClient).toHaveBeenLastCalledWith(
          'https://live.supabase.co',
          'anon-public-key',
          { cookieOptions: { path: '/', sameSite: 'lax', secure: false } }
        );
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
      }
    });
  });

  describe('sanitizeForwardedUserAgent', () => {
    it('strips CR/LF/tab and non-ASCII characters, clamps to 512 chars, and rejects blanks or non-strings', () => {
      expect(sanitizeForwardedUserAgent(null)).toBeUndefined();
      expect(sanitizeForwardedUserAgent(undefined)).toBeUndefined();
      expect(sanitizeForwardedUserAgent('   \r\n\t  ')).toBeUndefined();

      const multiline = sanitizeForwardedUserAgent('  BookariumAgent/1.0\r\nX-Injected: bad\u2028é  ');
      expect(multiline).toBe('BookariumAgent/1.0 X-Injected: bad');

      const oversized = sanitizeForwardedUserAgent('A'.repeat(600));
      expect(oversized).toHaveLength(512);
    });
  });

  describe('isSupabaseConfigured & SUPABASE_AUTH_COOKIE_PATTERN', () => {
    it('rejects unset or placeholder credentials and accepts real URL + anon key pairs', () => {
      const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      try {
        delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        expect(isSupabaseConfigured()).toBe(false);

        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://placeholder.supabase.co';
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
        expect(isSupabaseConfigured()).toBe(false);

        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://real-project.supabase.co';
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon-key';
        expect(isSupabaseConfigured()).toBe(false);

        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'real-anon-key';
        expect(isSupabaseConfigured()).toBe(true);
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
      }

      expect(SUPABASE_AUTH_COOKIE_PATTERN.test('sb-proj-auth-token')).toBe(true);
      expect(SUPABASE_AUTH_COOKIE_PATTERN.test('sb-proj-auth-token.0')).toBe(true);
      expect(SUPABASE_AUTH_COOKIE_PATTERN.test('other-cookie')).toBe(false);
    });
  });
});

