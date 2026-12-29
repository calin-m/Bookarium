import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getCountryFromTimezone,
  resolveClientCountry,
  resolveCountryFromHeaderAndCookieStore,
  GEO_COOKIE_NAME,
  DEV_OVERRIDE_COOKIE_NAME,
} from './country-resolver';

describe('country-resolver', () => {
  describe('getCountryFromTimezone', () => {
    it('resolves European capitals to correct ISO country codes', () => {
      expect(getCountryFromTimezone('Europe/Bucharest')).toBe('RO');
      expect(getCountryFromTimezone('Europe/London')).toBe('GB');
      expect(getCountryFromTimezone('Europe/Berlin')).toBe('DE');
      expect(getCountryFromTimezone('Europe/Paris')).toBe('FR');
      expect(getCountryFromTimezone('Europe/Rome')).toBe('IT');
      expect(getCountryFromTimezone('Europe/Madrid')).toBe('ES');
      expect(getCountryFromTimezone('Europe/Warsaw')).toBe('PL');
      expect(getCountryFromTimezone('Europe/Athens')).toBe('GR');
    });

    it('resolves American and Asian timezones', () => {
      expect(getCountryFromTimezone('America/New_York')).toBe('US');
      expect(getCountryFromTimezone('America/Los_Angeles')).toBe('US');
      expect(getCountryFromTimezone('America/Toronto')).toBe('CA');
      expect(getCountryFromTimezone('America/Mexico_City')).toBe('MX');
      expect(getCountryFromTimezone('America/Bogota')).toBe('CO');
      expect(getCountryFromTimezone('Asia/Tokyo')).toBe('JP');
      expect(getCountryFromTimezone('Australia/Sydney')).toBe('AU');
    });

    it('returns null for unmapped, invalid, or empty timezones', () => {
      expect(getCountryFromTimezone('UTC')).toBeNull();
      expect(getCountryFromTimezone('')).toBeNull();
      expect(getCountryFromTimezone(null)).toBeNull();
      expect(getCountryFromTimezone(undefined)).toBeNull();
      expect(getCountryFromTimezone('NonExistent/Timezone')).toBeNull();
    });
  });

  describe('resolveClientCountry - Development Mode', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'development');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('prioritizes explicit ?country=XX URL query override', () => {
      const req = new NextRequest('http://localhost:3000/api/books?country=mx');
      expect(resolveClientCountry(req)).toBe('MX');
    });

    it('prioritizes searchParams argument if provided explicitly', () => {
      const req = new NextRequest('http://localhost:3000/api/books');
      const params = new URLSearchParams('country=de');
      expect(resolveClientCountry(req, params)).toBe('DE');
    });

    it('respects DEV_COUNTRY environment variable when no query override is present', () => {
      vi.stubEnv('DEV_COUNTRY', 'CO');
      const req = new NextRequest('http://localhost:3000/api/books');
      expect(resolveClientCountry(req)).toBe('CO');
    });

    it('respects dev override cookie when no query param or env var is present', () => {
      const req = new NextRequest('http://localhost:3000/api/books', {
        headers: {
          cookie: `${DEV_OVERRIDE_COOKIE_NAME}=CA`,
        },
      });
      expect(resolveClientCountry(req)).toBe('CA');
    });

    it('infers country from system timezone in development', () => {
      vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
        resolvedOptions: () => ({ timeZone: 'Europe/Bucharest' }),
      } as unknown as Intl.DateTimeFormat);

      const req = new NextRequest('http://localhost:3000/api/books');
      expect(resolveClientCountry(req)).toBe('RO');
    });

    it('falls back to US when timezone is unmapped and no other signals exist', () => {
      vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
        resolvedOptions: () => ({ timeZone: 'Etc/Unknown' }),
      } as unknown as Intl.DateTimeFormat);

      const req = new NextRequest('http://localhost:3000/api/books');
      expect(resolveClientCountry(req)).toBe('US');
    });
  });

  describe('resolveClientCountry - Production Mode', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('VERCEL', '1');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('strictly ignores ?country=XX query override in production', () => {
      const req = new NextRequest('https://bookarium.vercel.app/catalog?country=US', {
        headers: {
          'x-vercel-ip-country': 'RO',
        },
      });
      expect(resolveClientCountry(req)).toBe('RO');
    });

    it('strictly ignores DEV_COUNTRY environment variable in production', () => {
      vi.stubEnv('DEV_COUNTRY', 'US');
      const req = new NextRequest('https://bookarium.vercel.app/catalog', {
        headers: {
          'x-vercel-ip-country': 'FR',
        },
      });
      expect(resolveClientCountry(req)).toBe('FR');
    });

    it('prioritizes x-vercel-ip-country edge header', () => {
      const req = new NextRequest('https://bookarium.vercel.app/catalog', {
        headers: {
          'x-vercel-ip-country': 'GB',
          'cf-ipcountry': 'DE',
          cookie: `${GEO_COOKIE_NAME}=US`,
        },
      });
      expect(resolveClientCountry(req)).toBe('GB');
    });

    it('ignores spoofed cf-ipcountry by default and ignores x-vercel-ip-country when TRUST_CLOUDFLARE_HEADERS=true outside Vercel', () => {
      const req = new NextRequest('https://bookarium.vercel.app/catalog', {
        headers: {
          'cf-ipcountry': 'DE',
          cookie: `${GEO_COOKIE_NAME}=US`,
        },
      });
      expect(resolveClientCountry(req)).toBe('US');

      vi.stubEnv('VERCEL', '');
      vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'true');
      const spoofedReq = new NextRequest('https://bookarium.vercel.app/catalog', {
        headers: {
          'x-vercel-ip-country': 'US',
          'cf-ipcountry': 'DE',
        },
      });
      expect(resolveClientCountry(spoofedReq)).toBe('DE');
      expect(resolveClientCountry(req)).toBe('DE');
      vi.unstubAllEnvs();
    });

    it('supports downstream x-bookarium-country header when allowProxyHeader is enabled and rejects it when disabled', () => {
      const req = new NextRequest('https://bookarium.vercel.app/api/books', {
        headers: {
          'x-bookarium-country': 'IT',
        },
      });
      expect(resolveClientCountry(req)).toBe('IT');
      expect(resolveClientCountry(req, undefined, { allowCookieFallback: false })).toBe('US');
      expect(
        resolveClientCountry(req, undefined, { allowCookieFallback: false, allowProxyHeader: true })
      ).toBe('IT');
    });

    it('falls back to cookie if no edge IP headers exist in production', () => {
      const req = new NextRequest('https://bookarium.vercel.app/catalog', {
        headers: {
          cookie: `${GEO_COOKIE_NAME}=ES`,
        },
      });
      expect(resolveClientCountry(req)).toBe('ES');
    });

    it('defaults to US when zero signals exist in production', () => {
      const req = new NextRequest('https://bookarium.vercel.app/catalog');
      expect(resolveClientCountry(req)).toBe('US');
    });

    it('ignores spoofed cf-ipcountry when running on Vercel and supports allowCookieFallback: false', () => {
      vi.stubEnv('VERCEL', '1');
      const vercelReq = new NextRequest('https://bookarium.vercel.app/catalog', {
        headers: {
          'cf-ipcountry': 'DE',
        },
      });
      expect(resolveClientCountry(vercelReq)).toBe('US');

      const cookieOnlyReq = new NextRequest('https://bookarium.vercel.app/api/books', {
        headers: {
          cookie: `${GEO_COOKIE_NAME}=GB`,
        },
      });
      expect(resolveClientCountry(cookieOnlyReq, undefined, { allowCookieFallback: false })).toBe('US');
      expect(resolveClientCountry(cookieOnlyReq, undefined, { allowCookieFallback: true })).toBe('GB');
    });

    it('resolves SSR header and cookie stores cleanly via resolveCountryFromHeaderAndCookieStore', () => {
      vi.stubEnv('VERCEL', '1');
      const getCookie = (val?: string) => ({
        get: (name: string) => (name === GEO_COOKIE_NAME && val ? { value: val } : undefined),
      });

      expect(
        resolveCountryFromHeaderAndCookieStore(
          new Headers({ 'x-vercel-ip-country': 'de', 'cf-ipcountry': 'gb' }),
          getCookie('us')
        )
      ).toBe('DE');

      // Spoofed cf-ipcountry ignored on Vercel
      expect(
        resolveCountryFromHeaderAndCookieStore(
          new Headers({ 'cf-ipcountry': 'gb' }),
          getCookie('fr')
        )
      ).toBe('FR');

      // Unconfigured cf-ipcountry ignored even outside Vercel
      vi.stubEnv('VERCEL', '');
      expect(
        resolveCountryFromHeaderAndCookieStore(
          new Headers({ 'cf-ipcountry': 'ca' }),
          getCookie('fr')
        )
      ).toBe('FR');

      // cf-ipcountry honored outside Vercel only with TRUST_CLOUDFLARE_HEADERS=true
      vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'true');
      expect(
        resolveCountryFromHeaderAndCookieStore(
          new Headers({ 'cf-ipcountry': 'ca' }),
          getCookie('fr')
        )
      ).toBe('CA');

      // Falls back to x-bookarium-country, then cookie, then US
      expect(
        resolveCountryFromHeaderAndCookieStore(
          new Headers({ 'x-bookarium-country': 'ro' }),
          getCookie('fr')
        )
      ).toBe('RO');
      expect(
        resolveCountryFromHeaderAndCookieStore(new Headers(), getCookie('jp'))
      ).toBe('JP');
      expect(resolveCountryFromHeaderAndCookieStore(new Headers(), 'es')).toBe('ES');
      expect(resolveCountryFromHeaderAndCookieStore(new Headers(), getCookie(undefined))).toBe('US');
    });

    it('Batch B (SEC-7): maps anonymous/Tor proxy codes (T1, A1, A2) explicitly to XX (LIFE_70) instead of failing open to US', () => {
      vi.stubEnv('VERCEL', '');
      vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'true');

      for (const code of ['T1', 'A1', 'A2', 't1']) {
        const req = new NextRequest('https://bookarium.example/api/books', {
          headers: { 'cf-ipcountry': code },
        });
        expect(resolveClientCountry(req)).toBe('XX');
        expect(
          resolveCountryFromHeaderAndCookieStore(new Headers({ 'cf-ipcountry': code }))
        ).toBe('XX');
      }

      vi.stubEnv('VERCEL', '1');
      const vercelTorReq = new NextRequest('https://bookarium.vercel.app/api/books', {
        headers: { 'x-vercel-ip-country': 'T1' },
      });
      expect(resolveClientCountry(vercelTorReq)).toBe('XX');
    });
  });
});

