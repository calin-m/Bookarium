import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  enforceBookAssetJurisdictionGate,
  resolveBookAssetVaryHeader,
} from './jurisdiction-gate';
import * as metadataCache from './metadata-cache';

vi.mock('./metadata-cache', () => ({
  resolveBookMetadataStatus: vi.fn(),
}));

describe('jurisdiction-gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('resolveBookAssetVaryHeader', () => {
    it('collapses Vary to Accept-Encoding for globally cleared Life+100 classics', () => {
      const austenBook = {
        id: 1342,
        copyright: false,
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      };
      expect(resolveBookAssetVaryHeader(austenBook)).toBe('Accept-Encoding');
    });

    it('preserves country Vary header when metadata is null, borderline modern, or copyright: true even with old authors', () => {
      const modernBook = {
        id: 64317,
        copyright: false,
        authors: [{ name: 'Fitzgerald, F. Scott', birth_year: 1896, death_year: 1940 }],
      };
      const copyrightedOldAuthorBook = {
        id: 999001,
        copyright: true,
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      };
      expect(resolveBookAssetVaryHeader(null)).toContain('x-vercel-ip-country');
      expect(resolveBookAssetVaryHeader(modernBook)).toContain('x-vercel-ip-country');
      expect(resolveBookAssetVaryHeader(copyrightedOldAuthorBook)).toContain('x-vercel-ip-country');
    });
  });

  describe('enforceBookAssetJurisdictionGate', () => {
    it('fails closed with 503 on unavailable metadata status (including concurrent US callers)', async () => {
      vi.mocked(metadataCache.resolveBookMetadataStatus)
        .mockResolvedValueOnce({ status: 'unavailable' })
        .mockResolvedValueOnce({ status: 'unavailable' });
      const req1 = new NextRequest('http://localhost/api/books/content?id=1342', {
        headers: { 'x-vercel-ip-country': 'US' },
      });
      const req2 = new NextRequest('http://localhost/api/books/content?id=1342', {
        headers: { 'x-vercel-ip-country': 'US' },
      });
      const [res1, res2] = await Promise.all([
        enforceBookAssetJurisdictionGate(1342, req1, new URL(req1.url).searchParams),
        enforceBookAssetJurisdictionGate(1342, req2, new URL(req2.url).searchParams),
      ]);
      expect(res1.allowed).toBe(false);
      expect(res2.allowed).toBe(false);
      if (!res1.allowed) expect(res1.response.status).toBe(503);
      if (!res2.allowed) expect(res2.response.status).toBe(503);
    });

    it('returns 404 on confirmed missing metadata (including concurrent US callers)', async () => {
      vi.mocked(metadataCache.resolveBookMetadataStatus)
        .mockResolvedValueOnce({ status: 'not_found' })
        .mockResolvedValueOnce({ status: 'not_found' });
      const req1 = new NextRequest('http://localhost/api/books/content?id=999999', {
        headers: { 'x-vercel-ip-country': 'US' },
      });
      const req2 = new NextRequest('http://localhost/api/books/content?id=999999', {
        headers: { 'x-vercel-ip-country': 'US' },
      });
      const [res1, res2] = await Promise.all([
        enforceBookAssetJurisdictionGate(999999, req1, new URL(req1.url).searchParams),
        enforceBookAssetJurisdictionGate(999999, req2, new URL(req2.url).searchParams),
      ]);
      expect(res1.allowed).toBe(false);
      expect(res2.allowed).toBe(false);
      if (!res1.allowed) expect(res1.response.status).toBe(404);
      if (!res2.allowed) expect(res2.response.status).toBe(404);
    });

    it('returns 503 for non-US caller when metadata is unconfigured/null', async () => {
      vi.mocked(metadataCache.resolveBookMetadataStatus).mockResolvedValueOnce({
        status: 'unconfigured',
      });
      const req = new NextRequest('http://localhost/api/books/content?id=1342', {
        headers: { 'x-vercel-ip-country': 'FR' },
      });
      const res = await enforceBookAssetJurisdictionGate(1342, req, new URL(req.url).searchParams);
      expect(res.allowed).toBe(false);
      if (!res.allowed) {
        expect(res.response.status).toBe(503);
      }
    });

    it('returns 451 when restricted in caller jurisdiction and allows when cleared', async () => {
      const restrictedBook = {
        id: 64317,
        copyright: false,
        authors: [{ name: 'Fitzgerald, F. Scott', birth_year: 1896, death_year: 1940 }],
      };
      vi.mocked(metadataCache.resolveBookMetadataStatus).mockResolvedValueOnce({
        status: 'found',
        book: restrictedBook,
      });
      const mxReq = new NextRequest('http://localhost/api/books/content?id=64317', {
        headers: { 'x-vercel-ip-country': 'MX' },
      });
      const mxRes = await enforceBookAssetJurisdictionGate(
        64317,
        mxReq,
        new URL(mxReq.url).searchParams
      );
      expect(mxRes.allowed).toBe(false);
      if (!mxRes.allowed) {
        expect(mxRes.response.status).toBe(451);
        expect(mxRes.response.headers.get('Vercel-Cache-Tag')).toBe('book-content,book:64317');
      }

      vi.mocked(metadataCache.resolveBookMetadataStatus).mockResolvedValueOnce({
        status: 'found',
        book: restrictedBook,
      });
      const ogMxRes = await enforceBookAssetJurisdictionGate(
        64317,
        mxReq,
        new URL(mxReq.url).searchParams,
        { cacheTagScope: 'book-og' }
      );
      expect(ogMxRes.allowed).toBe(false);
      if (!ogMxRes.allowed) {
        expect(ogMxRes.response.status).toBe(451);
        expect(ogMxRes.response.headers.get('Vercel-Cache-Tag')).toBe('book-og,book:64317');
      }

      vi.mocked(metadataCache.resolveBookMetadataStatus).mockResolvedValueOnce({
        status: 'found',
        book: restrictedBook,
      });
      const usReq = new NextRequest('http://localhost/api/books/content?id=64317', {
        headers: { 'x-vercel-ip-country': 'US' },
      });
      const usRes = await enforceBookAssetJurisdictionGate(
        64317,
        usReq,
        new URL(usReq.url).searchParams
      );
      expect(usRes.allowed).toBe(true);
    });
  });
});
