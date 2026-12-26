import { describe, it, expect, vi } from 'vitest';
import {
  sanitizeRedirectPath,
  isRecoveryRedirectPath,
  isConfirmDeletionRedirectPath,
  stripRecoveryFromRedirectPath,
  resolveCanonicalAuthOrigin,
  buildAuthRedirectUrl,
  resolveCanonicalShareOrigin,
  buildBookShareUrl,
} from './redirect-sanitizer';

describe('sanitizeRedirectPath', () => {
  it('returns default root slash for null, undefined, or empty path', () => {
    expect(sanitizeRedirectPath(null)).toBe('/');
    expect(sanitizeRedirectPath('')).toBe('/');
    expect(sanitizeRedirectPath('   ')).toBe('/');
  });

  it('allows safe absolute paths starting with a single slash', () => {
    expect(sanitizeRedirectPath('/account')).toBe('/account');
    expect(sanitizeRedirectPath('/bookshelf?sort=recent')).toBe('/bookshelf?sort=recent');
    expect(sanitizeRedirectPath('/')).toBe('/');
  });

  it('blocks open redirect protocol-relative double slashes, backslashes, and WHATWG control characters', () => {
    expect(sanitizeRedirectPath('//evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.com')).toBe('/');
    expect(sanitizeRedirectPath('\\evil.com')).toBe('/');
    expect(sanitizeRedirectPath('https://evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/\t/evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/\n/evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/\r/evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/account\x00?next=1')).toBe('/');
    expect(sanitizeRedirectPath('/account\\evil')).toBe('/');
  });
});

describe('resolveCanonicalAuthOrigin', () => {
  it('preserves localhost and 127.0.0.1 origins for local development', () => {
    expect(resolveCanonicalAuthOrigin('http://localhost:3000')).toBe('http://localhost:3000');
    expect(resolveCanonicalAuthOrigin('http://127.0.0.1:3005')).toBe('http://127.0.0.1:3005');
  });

  it('normalizes Vercel preview deployment origins to the canonical production site URL', () => {
    expect(
      resolveCanonicalAuthOrigin(
        'https://bookarium-git-master-calins-projects.vercel.app',
        'https://bookarium.vercel.app/'
      )
    ).toBe('https://bookarium.vercel.app');
    expect(
      resolveCanonicalAuthOrigin(
        'https://bookarium-8f9a1b2c.vercel.app',
        'https://bookarium.vercel.app'
      )
    ).toBe('https://bookarium.vercel.app');
  });

  it('returns canonical fallback when currentOrigin is undefined or malformed', () => {
    expect(resolveCanonicalAuthOrigin(undefined, 'https://bookarium.vercel.app')).toBe(
      'https://bookarium.vercel.app'
    );
    expect(resolveCanonicalAuthOrigin('not-a-valid-url', 'https://bookarium.vercel.app')).toBe(
      'https://bookarium.vercel.app'
    );
  });

  it('rejects loopback currentOrigin on Vercel or configured production builds while allowing local unconfigured probes', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL', '1');
    expect(
      resolveCanonicalAuthOrigin('http://localhost:3000', 'https://bookarium.app')
    ).toBe('https://bookarium.app');

    vi.stubEnv('VERCEL', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://bookarium.app');
    expect(
      resolveCanonicalAuthOrigin('http://127.0.0.1:3000', 'https://bookarium.app')
    ).toBe('https://bookarium.app');

    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(
      resolveCanonicalAuthOrigin('http://127.0.0.1:3000', 'https://bookarium.app')
    ).toBe('http://127.0.0.1:3000');
    vi.unstubAllEnvs();
  });
});

describe('buildAuthRedirectUrl', () => {
  it('builds a sanitized redirect URL using the canonical origin', () => {
    expect(
      buildAuthRedirectUrl(
        '/auth/callback',
        'https://bookarium-preview-123.vercel.app',
        'https://bookarium.vercel.app'
      )
    ).toBe('https://bookarium.vercel.app/auth/callback');

    expect(
      buildAuthRedirectUrl(
        '/account',
        'http://localhost:3000',
        'https://bookarium.vercel.app'
      )
    ).toBe('http://localhost:3000/account');
  });

  it('sanitizes unsafe redirect paths back to root on canonical origin', () => {
    expect(
      buildAuthRedirectUrl(
        '//malicious.example.com',
        'https://bookarium.vercel.app',
        'https://bookarium.vercel.app'
      )
    ).toBe('https://bookarium.vercel.app/');
  });
});

describe('resolveCanonicalShareOrigin and buildBookShareUrl', () => {
  it('dynamically preserves production https origins and localhost origins', () => {
    expect(
      resolveCanonicalShareOrigin('https://bookarium.vercel.app', 'https://bookarium.vercel.app')
    ).toBe('https://bookarium.vercel.app');
    expect(
      resolveCanonicalShareOrigin('https://books.example.org', 'https://bookarium.vercel.app')
    ).toBe('https://books.example.org');
    expect(
      resolveCanonicalShareOrigin('http://localhost:3000', 'https://bookarium.vercel.app')
    ).toBe('http://localhost:3000');
  });

  it('normalizes ephemeral Vercel preview URLs and rejects untrusted protocols', () => {
    expect(
      resolveCanonicalShareOrigin(
        'https://bookarium-git-feat-calins-projects.vercel.app',
        'https://bookarium.vercel.app'
      )
    ).toBe('https://bookarium.vercel.app');
    expect(
      resolveCanonicalShareOrigin('https://bookarium.ro', 'https://bookarium.ro')
    ).toBe('https://bookarium.ro');
    expect(
      resolveCanonicalShareOrigin('http://localhost:3000', 'https://bookarium.ro')
    ).toBe('http://localhost:3000');
    expect(
      resolveCanonicalShareOrigin(
        'https://bookarium.vercel.app',
        'https://bookarium.ro'
      )
    ).toBe('https://bookarium.ro');
    expect(
      resolveCanonicalShareOrigin(
        'https://bookarium-git-feat.vercel.app',
        'https://bookarium.ro'
      )
    ).toBe('https://bookarium.ro');
    expect(
      resolveCanonicalShareOrigin('javascript:alert(1)', 'https://bookarium.vercel.app')
    ).toBe('https://bookarium.vercel.app');
    expect(
      resolveCanonicalShareOrigin('http://insecure.example.com', 'https://bookarium.vercel.app')
    ).toBe('https://bookarium.vercel.app');

    // Aligns with resolveCanonicalAuthOrigin: loopback origins normalize to canonical site on Vercel
    const prevVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    try {
      expect(
        resolveCanonicalShareOrigin('http://localhost:3000', 'https://bookarium.ro')
      ).toBe('https://bookarium.ro');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });

  it('builds a valid book share URL and falls back to root on invalid book IDs', () => {
    expect(
      buildBookShareUrl(1342, 'https://bookarium.vercel.app', 'https://bookarium.vercel.app')
    ).toBe('https://bookarium.vercel.app/read/1342');
    expect(
      buildBookShareUrl('84', 'http://localhost:3000', 'https://bookarium.vercel.app')
    ).toBe('http://localhost:3000/read/84');
    expect(
      buildBookShareUrl('invalid-id', 'https://bookarium.vercel.app', 'https://bookarium.vercel.app')
    ).toBe('https://bookarium.vercel.app/');
  });
});

describe('isRecoveryRedirectPath and stripRecoveryFromRedirectPath', () => {
  it('identifies /account paths containing recovery=true while rejecting non-account or external paths', () => {
    expect(isRecoveryRedirectPath('/account?tab=security&recovery=true')).toBe(true);
    expect(isRecoveryRedirectPath('/account?recovery=true')).toBe(true);
    expect(isRecoveryRedirectPath('/account?tab=security')).toBe(false);
    expect(isRecoveryRedirectPath('/bookshelf?recovery=true')).toBe(false);
    expect(isRecoveryRedirectPath('//evil.com/account?recovery=true')).toBe(false);
    expect(isRecoveryRedirectPath(null)).toBe(false);
  });

  it('strips recovery query param while preserving remaining query parameters and hash fragments', () => {
    expect(stripRecoveryFromRedirectPath('/account?tab=security&recovery=true')).toBe(
      '/account?tab=security'
    );
    expect(stripRecoveryFromRedirectPath('/account?recovery=true')).toBe('/account');
    expect(stripRecoveryFromRedirectPath('/account?tab=security#password')).toBe(
      '/account?tab=security#password'
    );
    expect(stripRecoveryFromRedirectPath('//evil.com?recovery=true')).toBe('/');
  });
});

describe('isConfirmDeletionRedirectPath', () => {
  it('identifies /auth/confirm-deletion while rejecting unrelated or external paths', () => {
    expect(isConfirmDeletionRedirectPath('/auth/confirm-deletion')).toBe(true);
    expect(isConfirmDeletionRedirectPath('/auth/confirm-deletion?step=1')).toBe(true);
    expect(isConfirmDeletionRedirectPath('/account?tab=security')).toBe(false);
    expect(isConfirmDeletionRedirectPath('//evil.com/auth/confirm-deletion')).toBe(false);
    expect(isConfirmDeletionRedirectPath(null)).toBe(false);
  });
});



