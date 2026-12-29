/**
 * @module src/lib/country-resolver
 * @scope Deterministic 8-tier jurisdiction resolver (`resolveClientCountry`, `resolveCountryFromHeaderAndCookieStore`) mapping Edge Geo-IP headers, proxy stamps, session cookies, and dev-only overrides to ISO 3166-1 alpha-2 country codes.
 * @invariant Restrict `?country=`, `DEV_COUNTRY`, `bookarium-dev-country-override`, and timezone inference strictly to `process.env.NODE_ENV === 'development'` so production users cannot bypass territorial copyright gates via query/env spoofing.
 * @invariant Evaluate production requests strictly in precedence `Edge IP Headers (`x-vercel-ip-country` [when `VERCEL === '1'` in production or non-prod without Cloudflare opt-in] | `cf-ipcountry` [only when `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel] | `request.geo`)` -> `x-bookarium-country` (only when `allowProxyHeader !== false`, which defaults to `allowCookieFallback`) -> `bookarium-geo-country` cookie (when `allowCookieFallback !== false`) -> `'US'`, mapping anonymous/Tor proxy codes (`T1`, `A1`, `A2`) explicitly to `'XX'` (`LIFE_70`) via `normalizeEdgeGeoCountry` so they never fail open to `'US'`, enforcing 2-letter uppercase ISO format (`^[A-Z]{2}$`) across both `NextRequest` and SSR `headers()`/`cookies()` callers (`resolveCountryFromHeaderAndCookieStore`), and keep `cf-ipcountry` out of `Vary` headers via `resolveVaryCountryHeader()` unless `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel.
 * @rationale Isolating dev overrides behind `NODE_ENV === 'development'` and sharing SSR header/cookie precedence prevents HTTP 451 copyright circumvention while allowing zero-network local jurisdiction testing.
 * @adr ADR-036, ADR-042, ADR-086
 */

import { type NextRequest } from 'next/server';
import { normalizeCountryCode } from '@/lib/copyright-engine';

export const GEO_COOKIE_NAME = 'bookarium-geo-country';
export const DEV_OVERRIDE_COOKIE_NAME = 'bookarium-dev-country-override';

const ANONYMOUS_PROXY_GEO_CODES = new Set(['T1', 'A1', 'A2']);

/**
 * Normalizes platform Edge Geo-IP country codes, mapping anonymous/Tor proxy codes
 * (`T1`, `A1`, `A2`) explicitly to `'XX'` (`LIFE_70`) so they never fail open to `'US'`.
 */
export function normalizeEdgeGeoCountry(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }
  const code = raw.trim().toUpperCase().slice(0, 2);
  if (ANONYMOUS_PROXY_GEO_CODES.has(code)) {
    return 'XX';
  }
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

/**
 * Common IANA Timezone to ISO 3166-1 alpha-2 country code dictionary.
 * Used in local development to automatically mirror the developer's physical jurisdiction
 * with 0ms latency, zero external network dependencies, and full offline resilience.
 */
export const TIMEZONE_COUNTRY_MAP: Record<string, string> = {
  // Eastern Europe
  'Europe/Bucharest': 'RO',
  'Europe/Chisinau': 'MD',
  'Europe/Kyiv': 'UA',
  'Europe/Sofia': 'BG',
  'Europe/Athens': 'GR',
  'Europe/Istanbul': 'TR',
  'Europe/Minsk': 'BY',

  // Central Europe
  'Europe/Berlin': 'DE',
  'Europe/Vienna': 'AT',
  'Europe/Zurich': 'CH',
  'Europe/Warsaw': 'PL',
  'Europe/Prague': 'CZ',
  'Europe/Bratislava': 'SK',
  'Europe/Budapest': 'HU',
  'Europe/Zagreb': 'HR',
  'Europe/Ljubljana': 'SI',
  'Europe/Belgrade': 'RS',
  'Europe/Sarajevo': 'BA',

  // Western & Northern Europe
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Paris': 'FR',
  'Europe/Brussels': 'BE',
  'Europe/Amsterdam': 'NL',
  'Europe/Luxembourg': 'LU',
  'Europe/Rome': 'IT',
  'Europe/Madrid': 'ES',
  'Europe/Lisbon': 'PT',
  'Europe/Copenhagen': 'DK',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Helsinki': 'FI',
  'Europe/Vilnius': 'LT',
  'Europe/Riga': 'LV',
  'Europe/Tallinn': 'EE',
  'Europe/Valletta': 'MT',
  'Atlantic/Reykjavik': 'IS',

  // Americas - United States
  'America/New_York': 'US',
  'America/Detroit': 'US',
  'America/Kentucky/Louisville': 'US',
  'America/Kentucky/Monticello': 'US',
  'America/Indiana/Indianapolis': 'US',
  'America/Chicago': 'US',
  'America/Indiana/Knox': 'US',
  'America/Menominee': 'US',
  'America/North_Dakota/Center': 'US',
  'America/North_Dakota/New_Salem': 'US',
  'America/North_Dakota/Beulah': 'US',
  'America/Denver': 'US',
  'America/Boise': 'US',
  'America/Phoenix': 'US',
  'America/Los_Angeles': 'US',
  'America/Anchorage': 'US',
  'America/Juneau': 'US',
  'America/Sitka': 'US',
  'America/Metlakatla': 'US',
  'America/Yakutat': 'US',
  'America/Nome': 'US',
  'America/Adak': 'US',
  'Pacific/Honolulu': 'US',

  // Americas - Canada
  'America/Toronto': 'CA',
  'America/Montreal': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Calgary': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/St_Johns': 'CA',

  // Americas - Latin America
  'America/Mexico_City': 'MX',
  'America/Cancun': 'MX',
  'America/Monterrey': 'MX',
  'America/Tijuana': 'MX',
  'America/Bogota': 'CO',
  'America/Sao_Paulo': 'BR',
  'America/Buenos_Aires': 'AR',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Santiago': 'CL',
  'America/Lima': 'PE',

  // Asia / Pacific
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Singapore': 'SG',
  'Asia/Hong_Kong': 'HK',
  'Asia/Taipei': 'TW',
  'Asia/Jerusalem': 'IL',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Pacific/Auckland': 'NZ',
};

/**
 * Resolves an ISO 2-letter country code from an IANA timezone string.
 */
export function getCountryFromTimezone(timezone?: string | null): string | null {
  if (!timezone || typeof timezone !== 'string') {
    return null;
  }
  const clean = timezone.trim();
  return TIMEZONE_COUNTRY_MAP[clean] || null;
}

export type CountryResolutionSource =
  | 'dev-query'
  | 'dev-env'
  | 'edge-header'
  | 'dev-cookie'
  | 'dev-timezone'
  | 'proxy-header'
  | 'geo-cookie'
  | 'default';

export interface ResolveCountryOptions {
  /**
   * When `false`, skips the client-controlled `bookarium-geo-country` cookie fallback so
   * stateless CDN-cached routes never vary or poison shared Edge cache entries on cookies.
   */
  allowCookieFallback?: boolean;
  /**
   * When `false`, skips Tier-6 `x-bookarium-country` header fallback so stateless routes
   * bypassed by `src/proxy.ts` cannot have jurisdiction spoofed via raw client headers.
   * Defaults to `allowCookieFallback`.
   */
  allowProxyHeader?: boolean;
}

export interface ResolvedClientCountry {
  country: string;
  source: CountryResolutionSource;
}

/**
 * Resolves the client country and its provenance tier through a deterministic priority cascade.
 */
export function resolveClientCountryWithSource(
  request: NextRequest,
  searchParams?: URLSearchParams,
  options?: ResolveCountryOptions
): ResolvedClientCountry {
  const isDev = process.env.NODE_ENV === 'development';
  const allowCookieFallback = options?.allowCookieFallback !== false;
  const allowProxyHeader = options?.allowProxyHeader ?? allowCookieFallback;

  // --- Tier 1: Development URL Query Override (?country=XX) ---
  if (isDev) {
    let queryCountry: string | null = null;
    if (searchParams) {
      queryCountry = searchParams.get('country');
    } else if (request.nextUrl?.searchParams) {
      queryCountry = request.nextUrl.searchParams.get('country');
    } else if (request.url) {
      try {
        queryCountry = new URL(request.url).searchParams.get('country');
      } catch {
        queryCountry = null;
      }
    }

    if (queryCountry && queryCountry.trim()) {
      const cleanOverride = queryCountry.trim().toUpperCase().slice(0, 2);
      if (/^[A-Z]{2}$/.test(cleanOverride)) {
        return { country: cleanOverride, source: 'dev-query' };
      }
    }
  }

  // --- Tier 2: Development Environment Variable Override (DEV_COUNTRY) ---
  if (isDev && process.env.DEV_COUNTRY && process.env.DEV_COUNTRY.trim()) {
    const envCountry = process.env.DEV_COUNTRY.trim().toUpperCase().slice(0, 2);
    if (/^[A-Z]{2}$/.test(envCountry)) {
      return { country: envCountry, source: 'dev-env' };
    }
  }

  // --- Tier 3: Platform Edge IP Country Headers (Vercel, Cloudflare [opt-in non-Vercel], Next.js Edge geo) ---
  // Trust `x-vercel-ip-country` strictly on Vercel (`VERCEL=1`) or non-production dev/test runs without
  // `TRUST_CLOUDFLARE_HEADERS=true`; ignore `cf-ipcountry` unless non-Vercel Cloudflare opt-in is enabled.
  const trustCloudflareHeaders =
    process.env.VERCEL !== '1' && process.env.TRUST_CLOUDFLARE_HEADERS === 'true';
  const trustVercelGeoHeader =
    process.env.VERCEL === '1' || (process.env.NODE_ENV !== 'production' && !trustCloudflareHeaders);
  const cfCountry = trustCloudflareHeaders
    ? normalizeEdgeGeoCountry(request.headers.get('cf-ipcountry'))
    : null;
  const vercelCountry = trustVercelGeoHeader
    ? normalizeEdgeGeoCountry(request.headers.get('x-vercel-ip-country'))
    : null;
  const reqGeoCountry = normalizeEdgeGeoCountry(
    (request as unknown as { geo?: { country?: string } }).geo?.country
  );
  const edgeCountry = vercelCountry || cfCountry || reqGeoCountry;

  if (edgeCountry) {
    return { country: edgeCountry, source: 'edge-header' };
  }

  // --- Tier 4: Development Stored Query Override Cookie ---
  if (isDev) {
    const devOverrideCookie = request.cookies.get(DEV_OVERRIDE_COOKIE_NAME)?.value?.trim().toUpperCase().slice(0, 2);
    if (devOverrideCookie && /^[A-Z]{2}$/.test(devOverrideCookie)) {
      return { country: devOverrideCookie, source: 'dev-cookie' };
    }
  }

  // --- Tier 5: Development System Timezone Inference ---
  // In development, the developer's physical timezone takes precedence over stale session cookies
  if (isDev) {
    try {
      const systemTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const tzCountry = getCountryFromTimezone(systemTimezone);
      if (tzCountry) {
        return { country: tzCountry, source: 'dev-timezone' };
      }
    } catch {
      // Gracefully continue to downstream tiers
    }
  }

  // --- Tier 6: Downstream Proxy Stamp Header (Trusted Proxy Handoff Only) ---
  if (allowProxyHeader) {
    const proxyHeader = request.headers.get('x-bookarium-country')?.trim().toUpperCase().slice(0, 2);
    if (proxyHeader && /^[A-Z]{2}$/.test(proxyHeader)) {
      return { country: proxyHeader, source: 'proxy-header' };
    }
  }

  // --- Tier 7: Session Cookie (Active/Stored Client Jurisdiction) ---
  if (allowCookieFallback) {
    const cookieCountry = request.cookies.get(GEO_COOKIE_NAME)?.value?.trim().toUpperCase().slice(0, 2);
    if (cookieCountry && /^[A-Z]{2}$/.test(cookieCountry)) {
      return { country: cookieCountry, source: 'geo-cookie' };
    }
  }

  // --- Tier 8: Safe Default Fallback ---
  return { country: 'US', source: 'default' };
}

/**
 * Resolves the client country through a deterministic priority cascade:
 *
 * In Development (`process.env.NODE_ENV === 'development'`):
 *   1. Explicit URL Query Override (`?country=XX`)
 *   2. Explicit Environment Override (`process.env.DEV_COUNTRY`)
 *   3. Stored Dev Override Cookie (`bookarium-dev-country-override`)
 *   4. System Timezone Inference (`Europe/Bucharest` -> `RO`)
 *   5. Fallback (`US`)
 *
 * In Production (`process.env.NODE_ENV === 'production'`):
 *   1. Edge IP Headers (`x-vercel-ip-country`, `cf-ipcountry` [non-Vercel], `request.geo?.country`)
 *   2. Downstream Proxy Stamp Header (`x-bookarium-country`, unless `allowProxyHeader === false`)
 *   3. Session Cookie (`bookarium-geo-country`, unless `allowCookieFallback === false`)
 *   4. Fallback (`US`)
 */
export function resolveClientCountry(
  request: NextRequest,
  searchParams?: URLSearchParams,
  options?: ResolveCountryOptions
): string {
  return resolveClientCountryWithSource(request, searchParams, options).country;
}

export function resolveVaryCountryHeader(): string {
  return process.env.VERCEL !== '1' && process.env.TRUST_CLOUDFLARE_HEADERS === 'true'
    ? 'cf-ipcountry, Accept-Encoding'
    : 'x-vercel-ip-country, Accept-Encoding';
}

/**
 * Resolves the SSR country from Next.js `headers()` and `cookies()` stores
 * in trusted platform edge header (`x-vercel-ip-country` on Vercel / dev, or opt-in non-Vercel `cf-ipcountry`) -> `x-bookarium-country` -> `GEO_COOKIE_NAME` -> `'US'` order.
 */
export function resolveCountryFromHeaderAndCookieStore(
  headerStore: Pick<Headers, 'get'>,
  cookieStoreOrValue?: { get(name: string): { value: string } | undefined } | string | null
): string {
  const trustCloudflareHeaders =
    process.env.VERCEL !== '1' && process.env.TRUST_CLOUDFLARE_HEADERS === 'true';
  const trustVercelGeoHeader =
    process.env.VERCEL === '1' || (process.env.NODE_ENV !== 'production' && !trustCloudflareHeaders);
  const edgeHeaderCountry =
    (trustVercelGeoHeader ? normalizeEdgeGeoCountry(headerStore.get('x-vercel-ip-country')) : null) ||
    (trustCloudflareHeaders ? normalizeEdgeGeoCountry(headerStore.get('cf-ipcountry')) : null) ||
    headerStore.get('x-bookarium-country');
  if (edgeHeaderCountry) {
    return normalizeCountryCode(edgeHeaderCountry);
  }
  const rawCountry =
    typeof cookieStoreOrValue === 'string'
      ? cookieStoreOrValue
      : cookieStoreOrValue?.get(GEO_COOKIE_NAME)?.value;
  if (rawCountry) {
    return normalizeCountryCode(rawCountry);
  }
  return 'US';
}
