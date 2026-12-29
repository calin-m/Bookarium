import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from './route';
import { createClient } from '@/lib/supabase/server';
import { authCallbackRateLimiter } from '@/lib/rate-limiter';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
      verifyOtp: mockVerifyOtp,
    },
  })),
}));

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authCallbackRateLimiter.reset();
  });

  it('exchanges PKCE code for session and redirects to sanitized next path on localhost', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({ error: null });

    const request = new Request(
      'http://localhost:3000/auth/callback?code=valid-pkce-code&next=/account'
    );
    const response = await GET(request);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('valid-pkce-code');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/account');
    expect(response.cookies.get('bookarium-auth-hint')?.value).toBe('authenticated');
    expect(Boolean(response.cookies.get('bookarium-auth-hint')?.secure)).toBe(false);
  });

  it('normalizes Vercel preview deployment origins to the canonical production domain', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({ error: null });

    const request = new Request(
      'https://bookarium-git-master-calin.vercel.app/auth/callback?code=preview-code'
    );
    const response = await GET(request);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('preview-code');
    expect(response.headers.get('location')).toBe('https://bookarium.vercel.app/');
  });

  it('redirects to /?auth_notice=email_verified when PKCE code exchange fails due to cross-device missing code_verifier', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      error: {
        name: 'AuthPKCECodeVerifierMissingError',
        message: 'PKCE code verifier not found in storage.',
      },
    });

    const request = new Request(
      'https://bookarium.vercel.app/auth/callback?code=cross-device-code'
    );
    const response = await GET(request);

    expect(response.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_notice=email_verified'
    );
  });

  it('redirects to /?auth_notice=email_verified when PKCE code exchange fails with flow_state_not_found', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      error: {
        name: 'AuthApiError',
        message: 'Flow state not found',
        code: 'flow_state_not_found',
      },
    });

    const request = new Request(
      'https://bookarium.vercel.app/auth/callback?code=another-cross-device-code'
    );
    const response = await GET(request);

    expect(response.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_notice=email_verified'
    );
  });

  it('redirects bare GET token_hash links to /auth/verify (307 no-store) without auto-consuming OTP and verifies via same-origin POST', async () => {
    const getReq = new Request(
      'https://bookarium.vercel.app/auth/callback?token_hash=hash-123&type=signup&next=/bookshelf'
    );
    const getRes = await GET(getReq);

    expect(mockVerifyOtp).not.toHaveBeenCalled();
    expect(getRes.status).toBe(307);
    expect(getRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(getRes.headers.get('location')).toBe(
      'https://bookarium.vercel.app/auth/verify?token_hash=hash-123&type=signup&next=%2Fbookshelf'
    );

    mockVerifyOtp.mockResolvedValueOnce({ error: null });
    const formBody = new FormData();
    formBody.set('token_hash', 'hash-123');
    formBody.set('type', 'signup');
    formBody.set('next', '/bookshelf');
    const postReq = new Request('https://bookarium.vercel.app/auth/callback', {
      method: 'POST',
      headers: {
        origin: 'https://bookarium.vercel.app',
        'sec-fetch-site': 'same-origin',
      },
      body: formBody,
    });
    const postRes = await POST(postReq);

    expect(mockVerifyOtp).toHaveBeenCalledWith({
      token_hash: 'hash-123',
      type: 'signup',
    });
    expect(postRes.status).toBe(303);
    expect(postRes.headers.get('location')).toBe(
      'https://bookarium.vercel.app/bookshelf'
    );
    expect(postRes.cookies.get('bookarium-auth-hint')?.secure).toBe(true);
    expect(postRes.cookies.get('bookarium-client-ip-sync')?.secure).toBe(true);

    // Cross-origin POST must be rejected with 403 no-store (Login CSRF defense)
    const crossSiteBody = new FormData();
    crossSiteBody.set('token_hash', 'hash-123');
    crossSiteBody.set('type', 'signup');
    const csrfRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site',
        },
        body: crossSiteBody,
      })
    );
    expect(csrfRes.status).toBe(403);
    expect(csrfRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
  });

  it('redirects to /?auth_error=verification_failed when upstream error query param is present', async () => {
    const request = new Request(
      'https://bookarium-preview.vercel.app/auth/callback?error=access_denied&error_code=otp_expired'
    );
    const response = await GET(request);

    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockVerifyOtp).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_error=verification_failed'
    );
  });

  it('redirects to /?auth_error=verification_failed when POST verifyOtp fails or GET parameters are missing', async () => {
    mockVerifyOtp.mockResolvedValueOnce({
      error: { message: 'Token has expired or is invalid' },
    });

    const failedBody = new FormData();
    failedBody.set('token_hash', 'expired-hash');
    failedBody.set('type', 'email');
    const failedOtpRequest = new Request('http://localhost:3000/auth/callback', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'sec-fetch-site': 'same-origin',
      },
      body: failedBody,
    });
    const failedOtpResponse = await POST(failedOtpRequest);
    expect(failedOtpResponse.status).toBe(303);
    expect(failedOtpResponse.headers.get('location')).toBe(
      'http://localhost:3000/?auth_error=verification_failed'
    );

    const emptyRequest = new Request('http://localhost:3000/auth/callback');
    const emptyResponse = await GET(emptyRequest);
    expect(emptyResponse.headers.get('location')).toBe(
      'http://localhost:3000/?auth_error=verification_failed'
    );
  });

  it('redirects to /?auth_error=verification_failed when exchangeCodeForSession fails with a generic error', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      error: { name: 'AuthApiError', message: 'Invalid grant' },
    });

    const request = new Request(
      'http://localhost:3000/auth/callback?code=expired-code'
    );
    const response = await GET(request);

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/?auth_error=verification_failed'
    );
  });

  it('redirects to /?auth_error=oauth_failed when OAuth callback contains access_denied without OTP parameters', async () => {
    const request = new Request(
      'http://localhost:3000/auth/callback?error=access_denied&error_description=User+cancelled'
    );
    const response = await GET(request);

    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockVerifyOtp).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/?auth_error=oauth_failed'
    );
  });

  it('redirects cross-device PKCE password recovery failures to /?auth_notice=recovery_cross_device', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      error: {
        name: 'AuthPKCECodeVerifierMissingError',
        message: 'PKCE code verifier not found in storage.',
      },
    });

    const request = new Request(
      'https://bookarium.vercel.app/auth/callback?code=recovery-code&next=%2Faccount%3Ftab%3Dsecurity%26recovery%3Dtrue'
    );
    const response = await GET(request);

    expect(response.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_notice=recovery_cross_device'
    );
  });

  it('redirects cross-device PKCE account deletion failures to /?auth_notice=deletion_cross_device', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      error: {
        name: 'AuthPKCECodeVerifierMissingError',
        message: 'PKCE code verifier not found in storage.',
      },
    });

    const request = new Request(
      'https://bookarium.vercel.app/auth/callback?code=delete-code&next=%2Fauth%2Fconfirm-deletion'
    );
    const response = await GET(request);

    expect(response.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_notice=deletion_cross_device'
    );
  });

  it('preserves ?recovery=true only for verified recovery OTP or recovery PKCE exchanges and strips it otherwise', async () => {
    // 1. Valid recovery OTP (POST) keeps ?recovery=true
    mockVerifyOtp.mockResolvedValueOnce({ error: null });
    const recForm = new FormData();
    recForm.set('token_hash', 'rec-hash');
    recForm.set('type', 'recovery');
    recForm.set('next', '/account?tab=security&recovery=true');
    const recoveryOtpRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'https://bookarium.vercel.app',
          'sec-fetch-site': 'same-origin',
        },
        body: recForm,
      })
    );
    expect(recoveryOtpRes.headers.get('location')).toBe(
      'https://bookarium.vercel.app/account?tab=security&recovery=true'
    );

    // 2. Non-recovery OTP (signup POST) strips tampered ?recovery=true
    mockVerifyOtp.mockResolvedValueOnce({ error: null });
    const signupForm = new FormData();
    signupForm.set('token_hash', 'signup-hash');
    signupForm.set('type', 'signup');
    signupForm.set('next', '/account?tab=security&recovery=true');
    const tamperedOtpRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'https://bookarium.vercel.app',
          'sec-fetch-site': 'same-origin',
        },
        body: signupForm,
      })
    );
    expect(tamperedOtpRes.headers.get('location')).toBe(
      'https://bookarium.vercel.app/account?tab=security'
    );

    // 2b. Origin: null + Sec-Fetch-Site: same-origin succeeds (Firefox/Safari Referrer-Policy privacy flow)
    mockVerifyOtp.mockResolvedValueOnce({ error: null });
    const nullOriginForm = new FormData();
    nullOriginForm.set('token_hash', 'null-origin-hash');
    nullOriginForm.set('type', 'magiclink');
    nullOriginForm.set('next', '/account');
    const nullOriginRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'null',
          'sec-fetch-site': 'same-origin',
        },
        body: nullOriginForm,
      })
    );
    expect(nullOriginRes.status).toBe(303);
    expect(nullOriginRes.headers.get('location')).toBe('https://bookarium.vercel.app/account');

    // 2c. Origin: null + cross-site or missing Sec-Fetch-Site fails closed with 403
    const nullOriginCrossSite = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'null',
          'sec-fetch-site': 'cross-site',
        },
        body: nullOriginForm,
      })
    );
    expect(nullOriginCrossSite.status).toBe(403);

    const nullOriginNoSecFetch = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'null',
        },
        body: nullOriginForm,
      })
    );
    expect(nullOriginNoSecFetch.status).toBe(403);

    // 2d. Reverse-proxy POST matching trusted x-forwarded-proto + x-forwarded-host succeeds
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    try {
      mockVerifyOtp.mockResolvedValueOnce({ error: null });
      const proxiedForm = new FormData();
      proxiedForm.set('token_hash', 'proxied-hash');
      proxiedForm.set('type', 'signup');
      proxiedForm.set('next', '/account');
      const proxiedRes = await POST(
        new Request('http://127.0.0.1:3000/auth/callback', {
          method: 'POST',
          headers: {
            origin: 'https://reader.example.org',
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'reader.example.org',
            'sec-fetch-site': 'same-origin',
          },
          body: proxiedForm,
        })
      );
      expect(proxiedRes.status).toBe(303);
    } finally {
      vi.unstubAllEnvs();
    }

    // 3. Verified PKCE recovery exchange (redirectType: 'recovery') keeps ?recovery=true
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {}, redirectType: 'recovery' },
      error: null,
    });
    const pkceRecoveryReq = new Request(
      'http://localhost:3000/auth/callback?code=pkce-rec&next=%2Faccount%3Ftab%3Dsecurity%26recovery%3Dtrue'
    );
    const pkceRecoveryRes = await GET(pkceRecoveryReq);
    expect(pkceRecoveryRes.headers.get('location')).toBe(
      'http://localhost:3000/account?tab=security&recovery=true'
    );

    // 4. Non-recovery PKCE exchange (OAuth / signup) strips tampered ?recovery=true
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {}, redirectType: null },
      error: null,
    });
    const tamperedPkceReq = new Request(
      'http://localhost:3000/auth/callback?code=oauth-code&next=%2Faccount%3Ftab%3Dsecurity%26recovery%3Dtrue'
    );
    const tamperedPkceRes = await GET(tamperedPkceReq);
    expect(tamperedPkceRes.headers.get('location')).toBe(
      'http://localhost:3000/account?tab=security'
    );
  });

  it('forwards sanitized User-Agent and stamps bookarium-client-ip-sync on non-recovery, non-deletion exchanges only', async () => {
    vi.mocked(createClient).mockClear();

    // Non-recovery PKCE login
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {}, redirectType: null },
      error: null,
    });
    const pkceLoginRes = await GET(
      new Request('http://localhost:3000/auth/callback?code=pkce-login', {
        headers: { 'user-agent': 'BookariumBrowser/2.0' },
      })
    );
    expect(createClient).toHaveBeenCalledWith({
      userAgent: 'BookariumBrowser/2.0',
      secure: false,
    });
    expect(pkceLoginRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(pkceLoginRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(pkceLoginRes.cookies.get('bookarium-client-ip-sync')?.value).toBe('1');

    // Non-recovery OTP verification via POST
    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {} },
      error: null,
    });
    const signupBody = new FormData();
    signupBody.set('token_hash', 'signup-hash');
    signupBody.set('type', 'signup');
    const otpLoginRes = await POST(
      new Request('http://localhost:3000/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'user-agent': 'BookariumSignup/1.0',
        },
        body: signupBody,
      })
    );
    expect(createClient).toHaveBeenCalledWith({
      userAgent: 'BookariumSignup/1.0',
      secure: false,
    });
    expect(otpLoginRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(otpLoginRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(otpLoginRes.cookies.get('bookarium-client-ip-sync')?.value).toBe('1');

    // Recovery OTP flow must omit client-ip-sync cookie
    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {} },
      error: null,
    });
    const recBody = new FormData();
    recBody.set('token_hash', 'rec-hash');
    recBody.set('type', 'recovery');
    const recoveryOtpRes = await POST(
      new Request('http://localhost:3000/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'user-agent': 'BookariumRecovery/1.0',
        },
        body: recBody,
      })
    );
    expect(recoveryOtpRes.cookies.get('bookarium-client-ip-sync')).toBeUndefined();

    // Deletion OTP flow must also omit client-ip-sync cookie so fresh amr isn't refreshed away
    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {} },
      error: null,
    });
    const delBody = new FormData();
    delBody.set('token_hash', 'del-hash');
    delBody.set('type', 'magiclink');
    delBody.set('next', '/auth/confirm-deletion');
    const delOtpRes = await POST(
      new Request('http://localhost:3000/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
        },
        body: delBody,
      })
    );
    expect(delOtpRes.headers.get('location')).toBe('http://localhost:3000/auth/confirm-deletion');
    expect(delOtpRes.cookies.get('bookarium-client-ip-sync')).toBeUndefined();

    // Recovery PKCE flow must omit client-ip-sync cookie
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {}, redirectType: 'recovery' },
      error: null,
    });
    const recoveryPkceRes = await GET(
      new Request('http://localhost:3000/auth/callback?code=pkce-recovery', {
        headers: { 'user-agent': 'BookariumRecovery/1.0' },
      })
    );
    expect(recoveryPkceRes.cookies.get('bookarium-client-ip-sync')).toBeUndefined();
  });

  it('rejects control-character open redirects (/%09/evil.com), oversized tokens, and rate-limited bursts', async () => {
    const { authCallbackRateLimiter } = await import('@/lib/rate-limiter');
    authCallbackRateLimiter.reset();

    // 1. Tab-injection open redirect is neutralized to canonical root
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { id: 'u1' }, session: {}, redirectType: null },
      error: null,
    });
    const tabRedirectRes = await GET(
      new Request('https://bookarium.vercel.app/auth/callback?code=ok-code&next=%2F%09%2Fevil.com', {
        headers: { 'x-vercel-forwarded-for': '198.51.100.11' },
      })
    );
    expect(tabRedirectRes.headers.get('location')).toBe('https://bookarium.vercel.app/');

    // 2. Oversized tokens (> 512 chars) never hit Supabase Auth
    mockExchangeCodeForSession.mockClear();
    mockVerifyOtp.mockClear();
    const hugeToken = 'a'.repeat(513);
    const hugeRes = await GET(
      new Request(`https://bookarium.vercel.app/auth/callback?code=${hugeToken}`, {
        headers: { 'x-vercel-forwarded-for': '198.51.100.12' },
      })
    );
    expect(hugeRes.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_error=verification_failed'
    );
    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();

    // 3. Rate limit returns 429 no-store after 30 requests/min from same IP
    const checkSpy = vi.spyOn(authCallbackRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 30,
      remaining: 0,
      resetMs: 42_000,
    });
    const throttledRes = await GET(
      new Request('https://bookarium.vercel.app/auth/callback?code=burst', {
        headers: { 'x-vercel-forwarded-for': '198.51.100.13' },
      })
    );
    expect(throttledRes.status).toBe(429);
    expect(throttledRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(throttledRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    checkSpy.mockRestore();
  });

  it('fails closed with safe verification_failed redirects when createClient rejects in GET or POST', async () => {
    vi.mocked(createClient).mockRejectedValueOnce(new Error('Supabase init failed'));
    const getRes = await GET(new Request('http://localhost:3000/auth/callback?code=crash-code'));
    expect(getRes.status).toBe(307);
    expect(getRes.headers.get('location')).toBe('http://localhost:3000/?auth_error=verification_failed');

    vi.mocked(createClient).mockRejectedValueOnce(new Error('Supabase init failed'));
    const formBody = new FormData();
    formBody.set('token_hash', 'crash-hash');
    formBody.set('type', 'magiclink');
    const postRes = await POST(
      new Request('http://localhost:3000/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
        },
        body: formBody,
      })
    );
    expect(postRes.status).toBe(303);
    expect(postRes.headers.get('location')).toBe('http://localhost:3000/?auth_error=verification_failed');
  });

  it('rejects malformed Origin headers, allows missing-Origin same-origin Sec-Fetch-Site fallback, rate-limits POST, and redirects on formData exceptions', async () => {
    const { authCallbackRateLimiter } = await import('@/lib/rate-limiter');

    // 1. Malformed Origin header -> 403
    const badOriginRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'not-a-valid-origin',
          'sec-fetch-site': 'same-origin',
        },
      })
    );
    expect(badOriginRes.status).toBe(403);

    // 2. Missing Origin with Sec-Fetch-Site: same-origin succeeds
    mockVerifyOtp.mockResolvedValueOnce({ error: null });
    const form = new FormData();
    form.set('token_hash', 'valid-hash');
    form.set('type', 'magiclink');
    const secFetchFallbackRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin' },
        body: form,
      })
    );
    expect(secFetchFallbackRes.status).toBe(303);
    expect(secFetchFallbackRes.headers.get('location')).toBe('https://bookarium.vercel.app/');

    // 3. Invalid formData() body triggers verification_failed 303 redirect
    const badFormReq = new Request('https://bookarium.vercel.app/auth/callback', {
      method: 'POST',
      headers: {
        origin: 'https://bookarium.vercel.app',
        'sec-fetch-site': 'same-origin',
        'content-type': 'multipart/form-data; boundary=broken',
      },
      body: 'not valid multipart',
    });
    const badFormRes = await POST(badFormReq);
    expect(badFormRes.status).toBe(303);
    expect(badFormRes.headers.get('location')).toBe(
      'https://bookarium.vercel.app/?auth_error=verification_failed'
    );

    // 4. POST rate limiter returns 429 no-store
    const checkSpy = vi.spyOn(authCallbackRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 30,
      remaining: 0,
      resetMs: 15_000,
    });
    const throttledPostRes = await POST(
      new Request('https://bookarium.vercel.app/auth/callback', {
        method: 'POST',
        headers: {
          origin: 'https://bookarium.vercel.app',
          'sec-fetch-site': 'same-origin',
        },
      })
    );
    expect(throttledPostRes.status).toBe(429);
    expect(throttledPostRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    checkSpy.mockRestore();

    // 5. Spoofed leftmost x-forwarded-host outside Vercel is rejected with 403
    vi.stubEnv('VERCEL', '0');
    vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'false');
    vi.stubEnv('TRUSTED_PROXY_HOPS', '');
    try {
      const spoofedRes = await POST(
        new Request('http://localhost:3000/auth/callback', {
          method: 'POST',
          headers: {
            host: 'localhost:3000',
            'x-forwarded-host': 'evil.example',
            'x-forwarded-proto': 'https',
            origin: 'https://evil.example',
            'sec-fetch-site': 'same-origin',
          },
        })
      );
      expect(spoofedRes.status).toBe(403);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('exempts stateless GET ?token_hash= 307 redirects and upstream error redirects from authCallbackRateLimiter quota', async () => {
    const { authCallbackRateLimiter } = await import('@/lib/rate-limiter');
    const checkSpy = vi.spyOn(authCallbackRateLimiter, 'check');
    checkSpy.mockClear();

    for (let i = 0; i < 20; i++) {
      const res = await GET(
        new Request(
          `https://bookarium.vercel.app/auth/callback?token_hash=hash_${i}&type=signup`
        )
      );
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe(
        `https://bookarium.vercel.app/auth/verify?token_hash=hash_${i}&type=signup`
      );
    }

    const errRes = await GET(
      new Request('https://bookarium.vercel.app/auth/callback?error=access_denied')
    );
    expect(errRes.status).toBe(307);
    expect(checkSpy).not.toHaveBeenCalled();
    checkSpy.mockRestore();
  });
});
