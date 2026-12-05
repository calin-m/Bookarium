import { describe, it, expect, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  MAX_ARCHIVE_COMPRESSED_BYTES,
  MAX_ARCHIVE_ENTRY_COUNT,
  MAX_ARCHIVE_UNPACKED_BYTES,
  unzipBoundedArchive,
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

    await expect(unzipBoundedArchive(new Uint8Array(0))).rejects.toThrow(/empty/i);

    const macOsFiltered = await unzipBoundedArchive(
      zipSync({
        'OEBPS/': new Uint8Array(0),
        '__MACOSX/._ch1.xhtml': strToU8('junk'),
        'OEBPS/ch1.xhtml': strToU8('<p>valid</p>'),
      })
    );
    expect(Object.keys(macOsFiltered)).toEqual(['OEBPS/ch1.xhtml']);

    const tooManyEntries: Record<string, Uint8Array> = {};
    for (let i = 0; i <= MAX_ARCHIVE_ENTRY_COUNT; i++) {
      tooManyEntries[`f${i}.txt`] = new Uint8Array(0);
    }
    await expect(unzipBoundedArchive(zipSync(tooManyEntries, { level: 0 }))).rejects.toThrow(
      /entry count limit/i
    );

    const oversizedUnpacked = zipSync(
      { 'big.xhtml': new Uint8Array(MAX_ARCHIVE_UNPACKED_BYTES + 128) },
      { level: 1 }
    );
    await expect(unzipBoundedArchive(oversizedUnpacked)).rejects.toThrow(/64 MiB/i);
  });

  it('supports EPUB2 NCX TOCs, OPF discovery fallbacks, empty-spine fallback, and multi-page pagination', async () => {
    const ncxEpub = zipSync({
      'META-INF/container.xml': strToU8(
        '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>'
      ),
      'OEBPS/book.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
        <package xmlns="http://www.idpf.org/2007/opf" version="2.0">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>NCX Work</dc:title>
            <dc:creator>Ada Lovelace</dc:creator>
            <dc:language>en</dc:language>
          </metadata>
          <manifest>
            <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
            <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
            <item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine toc="ncx"></spine>
        </package>`),
      'OEBPS/toc.ncx': strToU8(`<?xml version="1.0" encoding="utf-8"?>
        <ncx xmlns="http://www.daisy.org/z3986/2005/ncx/">
          <navMap>
            <navPoint id="np1"><navLabel><text>Note A</text></navLabel><content src="text/ch1.xhtml#s1"/></navPoint>
            <navPoint id="np2"><navLabel><text>Note B</text></navLabel><content src="text/ch2.xhtml"/></navPoint>
          </navMap>
        </ncx>`),
      'OEBPS/text/ch1.xhtml': strToU8(
        `<html><body><p>${'Long paragraph sentence '.repeat(80)}</p><p>${'Second page paragraph '.repeat(80)}</p></body></html>`
      ),
      'OEBPS/text/ch2.xhtml': strToU8('<html><body><p>Brief closing note.</p></body></html>'),
    });

    const parsedNcx = await parseRichArchive(ncxEpub, 'epub', { createBlobUrls: false });
    expect(parsedNcx.title).toBe('NCX Work');
    expect(parsedNcx.chapters.map((c) => c.title)).toEqual(['Note A', 'Note B']);

    const multiPage = paginateRichChapterBlocks(parsedNcx.chapters[0].blocks, 28);
    expect(multiPage.pageCount).toBeGreaterThan(1);

    // Fallback when container.xml is absent -> discovers root .opf automatically
    const rootOpfOnly = zipSync({
      'package.opf': strToU8(`<?xml version="1.0"?>
        <package><manifest><item id="a" href="sec1.html" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`),
      'sec1.html': strToU8('<html><body><h1>Root OPF Found</h1><p>Body</p></body></html>'),
    });
    const parsedRootOpf = await parseRichArchive(rootOpfOnly, 'epub', { createBlobUrls: false });
    expect(parsedRootOpf.chapters[0].title).toBe('Root OPF Found');

    // Fallback when neither container.xml nor .opf exists -> sorted .html/.xhtml entries
    const noOpfZip = zipSync({
      'b.html': strToU8('<html><body><p>B Section</p></body></html>'),
      'a.html': strToU8('<html><body><p>A Section</p></body></html>'),
    });
    const parsedNoOpf = await parseRichArchive(noOpfZip, 'epub', { createBlobUrls: false });
    expect(parsedNoOpf.chapters).toHaveLength(2);
    expect(parsedNoOpf.chapters[0].title).toBe('Front Matter');
    expect(parsedNoOpf.chapters[1].title).toBe('Section 2');
  });

  it('unwraps unknown wrappers, flattens nested sections, detects inline equations, and revokes blobs on empty-chapter errors', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:inline-eq-1');

    try {
      const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
      const archive = zipSync({
        'OEBPS/package.opf': strToU8(
          '<package><manifest><item id="ch" href="ch.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch"/></spine></package>'
        ),
        'OEBPS/Images/Eq.GIF': gifBytes,
        'OEBPS/ch.xhtml': strToU8(`<html><body>
          <section>
            <div>
              <p id="p-1" class="intro">First line<br/>with <font size="3"><span>unwrapped inline</span></font> <img src="images/eq.gif" alt="a=b" width="40" height="20" /> and missing <img src="images/missing.png" alt="Missing" /> plus <img src="https://bad.invalid/x.png" alt="Remote"/> and <img src="../../etc/passwd" />.</p>
              <img src="images/eq.gif%ZZ" width="48" height="24" />
            </div>
          </section>
          <table><tr><td colspan="2" rowspan="1">Cell</td></tr></table>
        </body></html>`),
      });

      const parsed = await parseRichArchive(archive, 'epub', { collectInlineImages: true });
      const allNodes = parsed.chapters[0].blocks.flatMap((b) => b.nodes);
      expect(extractProseTextFromNodes(allNodes)).toContain('First line with unwrapped inline');
      expect(parsed.inlineImages?.['OEBPS/Images/Eq.GIF']).toBeDefined();
      expect(JSON.stringify(allNodes)).toContain('"inlineEquation":true');
      expect(JSON.stringify(allNodes)).not.toContain('missing.png');

      // Malformed/empty archive fails with clear chapter error
      const emptyArchive = zipSync({
        'empty.html': strToU8('<html><body><script>onlyBlocked()</script></body></html>'),
      });
      await expect(parseRichArchive(emptyArchive, 'html_zip')).rejects.toThrow(/No readable chapters/);

      // Unexpected error after creating a raster blob URL must revoke already-allocated URLs
      const imgBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const multiImgZip = zipSync({
        'OEBPS/package.opf': strToU8(
          '<package><manifest><item id="ch" href="ch.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch"/></spine></package>'
        ),
        'OEBPS/images/a.png': imgBytes,
        'OEBPS/images/b.png': imgBytes,
        'OEBPS/ch.xhtml': strToU8(
          '<html><body><p><img src="images/a.png" alt="a"/><img src="images/b.png" alt="b"/></p></body></html>'
        ),
      });
      createSpy.mockReset();
      createSpy
        .mockReturnValueOnce('blob:revoke-me-1')
        .mockImplementationOnce(() => {
          throw new Error('Blob quota failure');
        });
      await expect(parseRichArchive(multiImgZip, 'epub')).rejects.toThrow(/Blob quota failure/);
      expect(revokeSpy).toHaveBeenCalledWith('blob:revoke-me-1');
    } finally {
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });
});
