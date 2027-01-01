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

  it('supports light/dark themes, authorNames & empty metadata defaults, EPUB fallbackLanguage, and repeated image cache hits', async () => {
    const htmlWithDupImg = zipSync({
      'book-h.html': strToU8(`<!DOCTYPE html><html><body>
        <h1>Opticks</h1>
        <img src="images/prism.png" alt="First prism" />
        <img src="images/prism.png" alt="Second prism" />
        <img src="images/missing.png" alt="Missing" />
      </body></html>`),
      'images/prism.png': pngBytes,
    });

    const lightHtml = await buildRichHtmlFromArchive(
      htmlWithDupImg,
      'html_zip',
      { id: 33504, title: 'Opticks', authorNames: ['Sir Isaac Newton'], languages: ['en'] },
      { theme: 'light' }
    );
    expect(lightHtml.content).toContain('id="bookarium-theme-light" checked');
    expect(lightHtml.content).toContain('Sir Isaac Newton');
    expect(lightHtml.content.match(/data:image\/png;base64,/g)).toHaveLength(2);

    const epubArchive = await buildEpubFromHtmlZipArchive(sampleHtmlZip, {
      id: 777,
      title: 'Essais',
      authors: [{ name: 'Montaigne, Michel de', birth_year: 1533, death_year: 1592 }],
      languages: ['fr'],
    });

    const darkFromEpub = await buildRichHtmlFromArchive(
      epubArchive.bytes,
      'epub',
      { id: 99, title: '' },
      { theme: 'dark' }
    );
    expect(darkFromEpub.content).toContain('id="bookarium-theme-dark" checked');
    expect(darkFromEpub.content).toContain('<html lang="fr">');
    expect(darkFromEpub.content).toContain('Public Domain Author');
    expect(darkFromEpub.content).toContain('Bookarium Volume #99');

    const htmlDefaultLang = await buildRichHtmlFromArchive(sampleHtmlZip, 'html_zip', {
      id: 101,
      title: 'Untitled',
    });
    expect(htmlDefaultLang.content).toContain('<html lang="en">');
  });

  it('embeds png, gif, webp, and jpeg images with matching OPF media types when building EPUB 3', async () => {
    const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

    const multiMediaZip = zipSync({
      'book-h.html': strToU8(`<!DOCTYPE html><html><body>
        <h1>Plates</h1>
        <img src="images/a.png" alt="PNG" />
        <img src="images/b.gif" alt="GIF" />
        <img src="images/c.webp" alt="WEBP" />
        <img src="images/d.jpg" alt="JPG" />
      </body></html>`),
      'images/a.png': pngBytes,
      'images/b.gif': gifBytes,
      'images/c.webp': webpBytes,
      'images/d.jpg': jpgBytes,
    });

    const epubOut = await buildEpubFromHtmlZipArchive(multiMediaZip, metadata);
    const unzipped = unzipSync(epubOut.bytes);
    const opfXml = new TextDecoder().decode(unzipped['OEBPS/content.opf']);

    expect(opfXml).toContain('media-type="image/png"');
    expect(opfXml).toContain('media-type="image/gif"');
    expect(opfXml).toContain('media-type="image/webp"');
    expect(opfXml).toContain('media-type="image/jpeg"');
    expect(unzipped['OEBPS/images/img-1.png']).toBeDefined();
    expect(unzipped['OEBPS/images/img-2.gif']).toBeDefined();
    expect(unzipped['OEBPS/images/img-3.webp']).toBeDefined();
    expect(unzipped['OEBPS/images/img-4.jpg']).toBeDefined();

    const roundTripHtml = await buildRichHtmlFromArchive(epubOut.bytes, 'epub', metadata);
    expect(roundTripHtml.content).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';" />`
    );
  });

  it('Batch C (SEC-L7): strips internal data-epub-target-doc attributes from exported HTML and EPUB files', async () => {
    const linkedZip = zipSync({
      'OEBPS/ch1.xhtml': strToU8(
        '<html><body><p><a href="notes.xhtml#n1">Footnote</a></p></body></html>'
      ),
      'OEBPS/notes.xhtml': strToU8('<html><body><p id="n1">Note text.</p></body></html>'),
    });

    const htmlOut = await buildRichHtmlFromArchive(linkedZip, 'epub', metadata);
    expect(htmlOut.content).not.toContain('data-epub-target-doc');
    expect(htmlOut.content).not.toContain('data-archive-path');

    const epubOut = await buildEpubFromHtmlZipArchive(linkedZip, metadata);
    const unzipped = unzipSync(epubOut.bytes);
    const ch1 = new TextDecoder().decode(unzipped['OEBPS/chapter-1.xhtml']);
    expect(ch1).not.toContain('data-epub-target-doc');
    expect(ch1).not.toContain('data-archive-path');
  });
});
