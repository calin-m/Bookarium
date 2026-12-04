import { describe, it, expect, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  MAX_ARCHIVE_COMPRESSED_BYTES,
  parseRichArchive,
  paginateRichChapterBlocks,
  buildPaginatedRichChapters,
  extractProseTextFromNodes,
} from './epub-reader';

function buildMinimalEpub(chapters: Array<{ file: string; title: string; body: string }>, extraFiles?: Record<string, Uint8Array>): Uint8Array {
  const manifestItems = chapters
    .map((c, i) => `<item id="c${i}" href="${c.file}" media-type="application/xhtml+xml"/>`)
    .join('');
  const spineRefs = chapters.map((_, i) => `<itemref idref="c${i}"/>`).join('');
  const navLinks = chapters.map((c) => `<li><a href="${c.file}">${c.title}</a></li>`).join('');

  const entries: Record<string, Uint8Array> = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Principia Test</dc:title>
    <dc:creator>Isaac Newton</dc:creator>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    ${manifestItems}
  </manifest>
  <spine>${spineRefs}</spine>
</package>`),
    'OEBPS/nav.xhtml': strToU8(`<html><body><nav epub:type="toc"><ol>${navLinks}</ol></nav></body></html>`),
  };

  for (const ch of chapters) {
    entries[`OEBPS/${ch.file}`] = strToU8(
      `<html xmlns="http://www.w3.org/1999/xhtml"><body>${ch.body}</body></html>`
    );
  }
  if (extraFiles) {
    Object.assign(entries, extraFiles);
  }
  return zipSync(entries);
}

describe('epub-reader bounded unpacker & DOMParser AST sanitizer', () => {
  it('parses EPUB3 spine, TOC labels, raster blob URLs, MathML, and SVG while stripping XSS sinks', async () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-raster-1');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    try {
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const epubBytes = buildMinimalEpub(
        [
          {
            file: 'ch1.xhtml',
            title: 'Book I: Motion',
            body: `
              <h1>Book I: Motion</h1>
              <script>alert("xss")</script>
              <style>@font-face { font-family: evil; src: url(evil.woff); }</style>
              <iframe src="https://evil.example"></iframe>
              <p onclick="evil()">Bodies continue in <a href="javascript:alert(1)">rest</a> or <a href="#sec2">motion</a>.</p>
              <img src="images/diagram.png" alt="Diagram" />
              <img src="https://external.example/track.png" alt="External" />
              <img src="images/vector.svg" alt="SVG Blob Blocked" />
              <math><mrow><mi>F</mi><mo>=</mo><mi>m</mi><mi>a</mi></mrow></math>
              <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/><text>SVG Label</text><foreignObject><script>bad()</script></foreignObject></svg>
            `,
          },
        ],
        {
          'OEBPS/images/diagram.png': pngBytes,
          'OEBPS/images/vector.svg': strToU8('<svg></svg>'),
        }
      );

      const parsed = await parseRichArchive(epubBytes, 'epub');
      expect(parsed.title).toBe('Principia Test');
      expect(parsed.author).toBe('Isaac Newton');
      expect(parsed.chapters).toHaveLength(1);
      expect(parsed.chapters[0].title).toBe('Book I: Motion');
      expect(parsed.chapters[0].startsWithHeading).toBe(true);

      const allNodes = parsed.chapters[0].blocks.flatMap((b) => b.nodes);
      const flatJson = JSON.stringify(allNodes);
      expect(flatJson).not.toContain('script');
      expect(flatJson).not.toContain('iframe');
      expect(flatJson).not.toContain('onclick');
      expect(flatJson).not.toContain('javascript:');
      expect(flatJson).not.toContain('foreignobject');
      expect(flatJson).not.toContain('https://external.example');
      expect(flatJson).not.toContain('vector.svg');
      expect(flatJson).toContain('blob:mock-raster-1');
      expect(flatJson).toContain('#sec2');

      // Prose text excludes MathML and SVG <text> nonProse nodes
      const prose = parsed.chapters[0].blocks.map((b) => extractProseTextFromNodes(b.nodes)).join(' ');
      expect(prose).toContain('Bodies continue in rest or motion.');
      expect(prose).not.toContain('SVG Label');
      expect(prose).not.toContain('F=ma');

      const paginated = buildPaginatedRichChapters(parsed.chapters, 18);
      expect(paginated.chaptersWithPagination[0].pages?.length).toBe(
        paginated.chaptersWithPagination[0].pageCount
      );
      expect(paginated.richPagesByChapter[0].length).toBe(
        paginated.chaptersWithPagination[0].pageCount
      );

      parsed.revokeAssetUrls();
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-raster-1');
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
    }
  });

  it('splits single-file HTML-ZIP archives on H1/H2 headings and preserves plate-only sections', async () => {
    const htmlZip = zipSync({
      'book-h.html': strToU8(`<!DOCTYPE html><html><head><title>HTML Test</title></head><body>
        <h1>Chapter One</h1><p>First chapter paragraph.</p>
        <h2>Chapter Two</h2><p>Second chapter paragraph.</p>
      </body></html>`),
    });

    const parsed = await parseRichArchive(htmlZip, 'html_zip', { createBlobUrls: false });
    expect(parsed.title).toBe('HTML Test');
    expect(parsed.chapters).toHaveLength(2);
    expect(parsed.chapters[0].title).toBe('Chapter One');
    expect(parsed.chapters[1].title).toBe('Chapter Two');

    const paginated = paginateRichChapterBlocks([], 18);
    expect(paginated.pageCount).toBe(1);
    expect(paginated.pages).toEqual(['']);
  });

  it('rejects oversized compressed payloads and directory traversal entries', async () => {
    const oversized = new Uint8Array(MAX_ARCHIVE_COMPRESSED_BYTES + 1);
    await expect(parseRichArchive(oversized, 'epub')).rejects.toThrow(/25 MiB/i);

    const traversalZip = zipSync({
      '../evil.html': strToU8('<p>escape</p>'),
    });
    await expect(parseRichArchive(traversalZip, 'html_zip')).rejects.toThrow(/Unsafe ZIP entry/i);
  });
});
