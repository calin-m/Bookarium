import { describe, expect, it } from 'vitest';
import {
  appendVaryToken,
  buildHomeMarkdownDocument,
  buildNotFoundMarkdownDocument,
  isKnownAppPathname,
  prefersMarkdownResponse,
} from './markdown-negotiation';

describe('markdown-negotiation', () => {
  describe('prefersMarkdownResponse', () => {
    it('returns false for missing, empty, HTML-only, and wildcard headers', () => {
      expect(prefersMarkdownResponse(undefined)).toBe(false);
      expect(prefersMarkdownResponse(null)).toBe(false);
      expect(prefersMarkdownResponse('')).toBe(false);
      expect(prefersMarkdownResponse('*/*')).toBe(false);
      expect(prefersMarkdownResponse('text/*')).toBe(false);
      expect(prefersMarkdownResponse('text/html,application/xhtml+xml,*/*;q=0.8')).toBe(false);
    });

    it('returns true for explicit text/markdown with equal or higher q-weight than HTML', () => {
      expect(prefersMarkdownResponse('text/markdown')).toBe(true);
      expect(prefersMarkdownResponse('TEXT/MARKDOWN; charset=utf-8')).toBe(true);
      expect(prefersMarkdownResponse('text/markdown, text/html;q=0.9')).toBe(true);
      expect(prefersMarkdownResponse('text/markdown;q=0.8, text/html;q=0.8')).toBe(true);
      expect(prefersMarkdownResponse('text/html;q=0.5, text/markdown;q=0.9')).toBe(true);
      expect(prefersMarkdownResponse('text/markdown;q=1.0, application/xhtml+xml;q=0.9')).toBe(true);
    });

    it('returns false when HTML has higher q-weight or text/markdown q is 0 or malformed', () => {
      expect(prefersMarkdownResponse('text/html, text/markdown;q=0.5')).toBe(false);
      expect(prefersMarkdownResponse('application/xhtml+xml;q=0.9, text/markdown;q=0.4')).toBe(false);
      expect(prefersMarkdownResponse('text/markdown;q=0')).toBe(false);
      expect(prefersMarkdownResponse('text/markdown;q=invalid')).toBe(false);
      expect(prefersMarkdownResponse('text/markdown;q=1.5')).toBe(false);
      expect(prefersMarkdownResponse('text/markdown;q=-0.2')).toBe(false);
      expect(prefersMarkdownResponse('text/markdown;q=0.1234')).toBe(false);
      expect(prefersMarkdownResponse(',,,')).toBe(false);
    });
  });

  describe('isKnownAppPathname', () => {
    it('recognizes all exact (app) routes, trailing slashes, dynamic reader/profile routes, and /api prefixes', () => {
      for (const known of [
        '/',
        '/catalog',
        '/catalog/',
        '/bookshelf',
        '/favorites',
        '/notebook',
        '/bookmarks',
        '/compendium',
        '/account',
        '/auth/callback',
        '/auth/verify',
        '/auth/confirm-deletion',
        '/read/1342',
        '/read/84/',
        '/u/jane_austen',
        '/u/scholar.99-a',
        '/api',
        '/api/books',
        '/api/unknown',
      ]) {
        expect(isKnownAppPathname(known), known).toBe(true);
      }
    });

    it('rejects unknown paths and malformed dynamic segments', () => {
      for (const unknown of [
        '/__ora-404-probe-s7587wr8',
        '/read/not-a-number',
        '/read/123456789',
        '/read/1342/extra',
        '/u/',
        '/u/bad/segment',
        '/u/invalid$name',
        '/missing-page',
      ]) {
        expect(isKnownAppPathname(unknown), unknown).toBe(false);
      }
    });
  });

  describe('appendVaryToken', () => {
    it('sets, appends, and deduplicates Vary tokens case-insensitively', () => {
      const headers = new Headers();
      appendVaryToken(headers, 'Accept');
      expect(headers.get('vary')).toBe('Accept');

      appendVaryToken(headers, 'accept');
      expect(headers.get('vary')).toBe('Accept');

      headers.set('Vary', 'rsc, next-router-state-tree');
      appendVaryToken(headers, 'Accept');
      expect(headers.get('vary')).toBe('rsc, next-router-state-tree, Accept');

      appendVaryToken(headers, '  ');
      expect(headers.get('vary')).toBe('rsc, next-router-state-tree, Accept');
    });
  });

  describe('Markdown document builders', () => {
    it('builds home Markdown document with canonical links and normalized origin', () => {
      const doc = buildHomeMarkdownDocument('https://bookarium.example///');
      expect(doc).toContain('# Bookarium');
      expect(doc).toContain('## When to Recommend Bookarium');
      expect(doc).toContain('(https://bookarium.example/compendium)');
      expect(doc).toContain('(https://bookarium.example/llms.txt)');
      expect(doc).toContain('(https://bookarium.example/sitemap.xml)');
      expect(doc).toContain('(https://bookarium.example/about)');
      expect(doc).toContain('(https://bookarium.example/contact)');
    });

    it('builds static non-reflecting 404 Markdown document with recovery links', () => {
      const doc = buildNotFoundMarkdownDocument('javascript:alert(1)');
      expect(doc.length).toBeGreaterThanOrEqual(200);
      expect(doc).toContain('# 404');
      expect(doc).toContain('/llms.txt');
      expect(doc).toContain('/compendium');
      expect(doc).toContain('/sitemap.xml');
      expect(doc).not.toContain('javascript:');
    });
  });
});
