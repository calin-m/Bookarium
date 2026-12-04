import { describe, it, expect } from 'vitest';
import { strToU8, zipSync, unzipSync } from 'fflate';
import {
  buildRichHtmlFromArchive,
  buildEpubFromHtmlZipArchive,
} from './export-rich-formats';

describe('export-rich-formats client cross-converter', () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const sampleHtmlZip = zipSync({
    'book-h.html': strToU8(`<!DOCTYPE html><html><head><title>Opticks</title></head><body>
      <h1>Proposition I</h1>
      <p>Light consists of rays differently refrangible.</p>
      <img src="images/prism.png" alt="Prism diagram" />
      <svg viewBox="0 0 10 10"><path d="M0 0 L10 10"/></svg>
      <script>alert("xss")</script>
    </body></html>`),
    'images/prism.png': pngBytes,
  });

  const metadata = {
    id: 33504,
    title: 'Opticks',
    authors: [{ name: 'Newton, Isaac', birth_year: 1643, death_year: 1727 }],
    languages: ['en'],
  };

  it('converts HTML-ZIP / EPUB archives to standalone Day/Sepia/Dark HTML with inline raster Base64 images and zero script tags', async () => {
    const result = await buildRichHtmlFromArchive(sampleHtmlZip, 'html_zip', metadata, {
      theme: 'sepia',
    });

    expect(result.mimeType).toBe('text/html;charset=utf-8');
    expect(result.filename).toMatch(/opticks.*\.html$/i);
    expect(result.content).toContain('id="bookarium-theme-sepia" checked');
    expect(result.content).toContain('data:image/png;base64,');
    expect(result.content).toContain('<svg viewBox="0 0 10 10">');
    expect(result.content).toContain('Bookarium');
    expect(result.content).not.toContain('<script');
    expect(result.content).not.toContain('alert("xss")');
  });

  it('converts HTML-ZIP archive into a valid EPUB 3 package with uncompressed mimetype and embedded images', async () => {
    const result = await buildEpubFromHtmlZipArchive(sampleHtmlZip, metadata);

    expect(result.mimeType).toBe('application/epub+zip');
    expect(result.filename).toMatch(/opticks.*\.epub$/i);

    const unzipped = unzipSync(result.bytes);
    expect(new TextDecoder().decode(unzipped.mimetype)).toBe('application/epub+zip');
    expect(unzipped['META-INF/container.xml']).toBeDefined();
    expect(unzipped['OEBPS/content.opf']).toBeDefined();
    expect(unzipped['OEBPS/nav.xhtml']).toBeDefined();
    expect(unzipped['OEBPS/chapter-1.xhtml']).toBeDefined();
    expect(unzipped['OEBPS/images/img-1.png']).toEqual(pngBytes);
  });
});
