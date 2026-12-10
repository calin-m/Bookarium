import { describe, it, expect } from 'vitest';
import { buildBookShareUrl } from '@/lib/redirect-sanitizer';
import { buildBookHtmlDocument, normalizeHtmlExportTheme } from './export-html';
import type { ExportCoverAsset } from './export-shared';

const SAMPLE_RAW_BOOK = [
  'The Project Gutenberg eBook of Pride & Testing',
  '',
  '*** START OF THE PROJECT GUTENBERG EBOOK PRIDE & TESTING ***',
  '',
  'CHAPTER I.',
  '',
  'It is a truth _universally_ acknowledged that clean prose matters. '.repeat(18),
  '',
  '* * *',
  '',
  'Soft verse line one\n  Soft verse line two',
  '',
  '*** END OF THE PROJECT GUTENBERG EBOOK PRIDE & TESTING ***',
  '',
  'Updated editions will replace the previous one. Project Gutenberg license text remains intact.',
].join('\n');

describe('export-html', () => {
  it('generates a complete standalone HTML5 edition with Bookarium metadata, linked TOC, dark CSS, and closing attribution', () => {
    const result = buildBookHtmlDocument(
      SAMPLE_RAW_BOOK,
      {
        id: 1342,
        title: 'Pride & <Testing>',
        authors: [{ name: 'Austen, Jane' }],
        translators: [{ name: 'Doe, Translator' }],
        languages: ['en'],
        subjects: ['Domestic fiction', 'Courtship'],
      },
      null,
      { generatedIso: '2026-11-29T12:34:56.000Z' }
    );

    expect(result.filename).toBe('pride-testing-pg1342.html');
    expect(result.mimeType).toBe('text/html;charset=utf-8');

    const { content } = result;
    expect(content).toContain('<!DOCTYPE html>');
    expect(content).toContain('<meta name="generator" content="Bookarium" />');
    expect(content).toContain('<meta name="author" content="Jane Austen" />');
    expect(content).toContain('<meta name="bookarium:book-id" content="1342" />');
    expect(content).toContain('<meta name="keywords" content="Domestic fiction, Courtship" />');
    expect(content).toContain(`<link rel="canonical" href="${buildBookShareUrl(1342)}" />`);
    expect(content).not.toContain('prefers-color-scheme: dark');
    expect(content).not.toContain('<script');
    expect(content).toContain('id="bookarium-theme-light" value="light" checked="checked"');
    expect(content).toContain('aria-label="Reading Theme"');
    expect(content).toContain('@media print');
    expect(content).toContain('Translated by Translator Doe');
    expect(content).toContain('Pride &amp; &lt;Testing&gt;');
    expect(content).toContain('<em>universally</em>');
    expect(content).toContain('<hr class="scene-break" />');
    expect(content).toContain('<blockquote class="verse">');
    expect(content).toContain('href="#bookarium-edition"');

    // Closing Bookarium edition must appear strictly after the PG Colophon & License section
    const licenseIndex = content.indexOf('Colophon &amp; License');
    const colophonIndex = content.indexOf('id="bookarium-edition"');
    expect(licenseIndex).toBeGreaterThan(-1);
    expect(colophonIndex).toBeGreaterThan(licenseIndex);
    expect(content).toContain('not affiliated with, sponsored by, or endorsed by Project Gutenberg');
  });

  it('embeds valid JPEG and multi-chunk PNG cover assets cleanly as Base64 data URIs', () => {
    const jpegCover: ExportCoverAsset = {
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
      mimeType: 'image/jpeg',
    };
    const jpegHtml = buildBookHtmlDocument(SAMPLE_RAW_BOOK, { id: 10, title: 'With JPEG' }, jpegCover);
    expect(jpegHtml.content).toContain('src="data:image/jpeg;base64,/9j/4AAQ"');
    expect(jpegHtml.content).toContain('alt="Cover of With JPEG"');

    // > 0x8000 bytes exercises multi-chunk Base64 conversion without call-stack overflow
    const largePngBytes = new Uint8Array(40_000).fill(0xab);
    largePngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const pngCover: ExportCoverAsset = {
      bytes: largePngBytes,
      mimeType: 'image/png',
    };
    const pngHtml = buildBookHtmlDocument(SAMPLE_RAW_BOOK, { id: 11, title: 'Large PNG' }, pngCover);
    expect(pngHtml.content).toContain('src="data:image/png;base64,');
  });

  it('omits invalid, empty, or unsupported cover MIME types cleanly without failing', () => {
    const emptyCover: ExportCoverAsset = {
      bytes: new Uint8Array(0),
      mimeType: 'image/jpeg',
    };
    const unsupportedMimeCover = {
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'image/svg+xml',
    } as unknown as ExportCoverAsset;

    const resEmpty = buildBookHtmlDocument(SAMPLE_RAW_BOOK, { id: 12, title: 'No Cover' }, emptyCover);
    expect(resEmpty.content).not.toContain('data:image/');
    expect(resEmpty.content).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';" />`
    );

    // > 0x8000 bytes PNG needs real 8-byte PNG signature
    const largePngBytes = new Uint8Array(40_000).fill(0xab);
    largePngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const pngCover: ExportCoverAsset = {
      bytes: largePngBytes,
      mimeType: 'image/png',
    };
    const pngHtml = buildBookHtmlDocument(SAMPLE_RAW_BOOK, { id: 11, title: 'Large PNG' }, pngCover);
    expect(pngHtml.content).toContain('src="data:image/png;base64,');

    const resInvalidMime = buildBookHtmlDocument(
      SAMPLE_RAW_BOOK,
      { id: 13, title: 'Invalid Cover' },
      unsupportedMimeCover
    );
    expect(resInvalidMime.content).not.toContain('data:image/');
  });

  it('seeds initial CSS radio theme from Bookarium website theme (light/sepia/dark) with zero-JS switcher', () => {
    expect(normalizeHtmlExportTheme('light')).toBe('light');
    expect(normalizeHtmlExportTheme('sepia')).toBe('sepia');
    expect(normalizeHtmlExportTheme('dark')).toBe('dark');
    expect(normalizeHtmlExportTheme('invalid')).toBe('light');
    expect(normalizeHtmlExportTheme(null)).toBe('light');

    const sepiaHtml = buildBookHtmlDocument(SAMPLE_RAW_BOOK, { id: 14, title: 'Sepia Edition' }, null, {
      theme: 'sepia',
    });
    expect(sepiaHtml.content).toContain('id="bookarium-theme-sepia" value="sepia" checked="checked"');
    expect(sepiaHtml.content).not.toContain('id="bookarium-theme-light" value="light" checked="checked"');
    expect(sepiaHtml.content).toContain('--book-bg: #2b1d16;');
    expect(sepiaHtml.content).toContain('>Sepia</label>');

    const darkHtml = buildBookHtmlDocument(SAMPLE_RAW_BOOK, { id: 15, title: 'Dark Edition' }, null, {
      theme: 'dark',
    });
    expect(darkHtml.content).toContain('id="bookarium-theme-dark" value="dark" checked="checked"');
    expect(darkHtml.content).not.toContain('id="bookarium-theme-light" value="light" checked="checked"');
    expect(darkHtml.content).toContain('--book-bg: #0e1117;');
    expect(darkHtml.content).toContain('>Dark</label>');
  });
});
