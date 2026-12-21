import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  enforceBookAssetJurisdictionGate,
  resolveBookAssetVaryHeader,
} from './jurisdiction-gate';
import * as metadataCache from './metadata-cache';

vi.mock('./metadata-cache', () => ({
  resolveBookMetadata: vi.fn(),
  consumeBookMetadataStatus: vi.fn(),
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

    it('preserves country Vary header when metadata is null or borderline modern', () => {
      const modernBook = {
        id: 64317,
        copyright: false,
        authors: [{ name: 'Fitzgerald, F. Scott', birth_year: 1896, death_year: 1940 }],
      };
      expect(resolveBookAssetVaryHeader(null)).toContain('x-vercel-ip-country');
      expect(resolveBookAssetVaryHeader(modernBook)).toContain('x-vercel-ip-country');
    });
  });

  describe('enforceBookAssetJurisdictionGate', () => {
    it('fails closed with 503 on unavailable metadata status', async () => {
      vi.mocked(metadataCache.resolveBookMetadata).mockResolvedValueOnce(null);
      vi.mocked(metadataCache.consumeBookMetadataStatus).mockReturnValueOnce('unavailable');
      const req = new NextRequest('http://localhost/api/books/content?id=1342');
      const res = await enforceBookAssetJurisdictionGate(1342, req, new URL(req.url).searchParams);
      expect(res.allowed).toBe(false);
      if (!res.allowed) {
        expect(res.response.status).toBe(503);
      }
    });

    it('returns 404 on confirmed missing metadata', async () => {
      vi.mocked(metadataCache.resolveBookMetadata).mockResolvedValueOnce(null);
      vi.mocked(metadataCache.consumeBookMetadataStatus).mockReturnValueOnce('not_found');
      const req = new NextRequest('http://localhost/api/books/content?id=999999');
      const res = await enforceBookAssetJurisdictionGate(999999, req, new URL(req.url).searchParams);
      expect(res.allowed).toBe(false);
      if (!res.allowed) {
        expect(res.response.status).toBe(404);
      }
    });

    it('returns 503 for non-US caller when metadata is unconfigured/null', async () => {
      vi.mocked(metadataCache.resolveBookMetadata).mockResolvedValueOnce(null);
      vi.mocked(metadataCache.consumeBookMetadataStatus).mockReturnValueOnce('unconfigured');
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
      vi.mocked(metadataCache.resolveBookMetadata).mockResolvedValueOnce(restrictedBook);
      vi.mocked(metadataCache.consumeBookMetadataStatus).mockReturnValueOnce('found');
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
      }

      vi.mocked(metadataCache.resolveBookMetadata).mockResolvedValueOnce(restrictedBook);
      vi.mocked(metadataCache.consumeBookMetadataStatus).mockReturnValueOnce('found');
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
