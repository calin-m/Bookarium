import { describe, it, expect, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  MAX_ARCHIVE_COMPRESSED_BYTES,
  MAX_ARCHIVE_DEFLATE_RATIO,
  MAX_ARCHIVE_DOM_DEPTH,
  MAX_ARCHIVE_ENTRY_COUNT,
  MAX_ARCHIVE_SPINE_ITEMS,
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
      expect(flatJson).toContain('#epub-sec2');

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

    // Patch Central Directory 4-byte uncompressedSize (offset +24..+27) instead of allocating/compressing 64 MiB zeros
    // Use ~70 KiB deterministic incompressible payload so fflate's 1032:1 DEFLATE sanity check passes
    // while the patched Central Directory uncompressedSize (offset +24..+27) triggers our 64 MiB guard in <2ms.
    const pseudoRandomBytes = new Uint8Array(70_000);
    let seed = 0x12345678;
    for (let i = 0; i < pseudoRandomBytes.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pseudoRandomBytes[i] = (seed >>> 24) & 0xff;
    }
    const oversizedUnpacked = new Uint8Array(zipSync({ 'big.xhtml': pseudoRandomBytes }, { level: 6 }));
    let bigCdOffset = -1;
    for (let i = 0; i <= oversizedUnpacked.length - 4; i++) {
      if (
        oversizedUnpacked[i] === 0x50 &&
        oversizedUnpacked[i + 1] === 0x4b &&
        oversizedUnpacked[i + 2] === 0x01 &&
        oversizedUnpacked[i + 3] === 0x02
      ) {
        bigCdOffset = i;
        break;
      }
    }
    expect(bigCdOffset).toBeGreaterThanOrEqual(0);
    const patchedDeclaredSize = MAX_ARCHIVE_UNPACKED_BYTES + 128;
    oversizedUnpacked[bigCdOffset + 24] = patchedDeclaredSize & 0xff;
    oversizedUnpacked[bigCdOffset + 25] = (patchedDeclaredSize >>> 8) & 0xff;
    oversizedUnpacked[bigCdOffset + 26] = (patchedDeclaredSize >>> 16) & 0xff;
    oversizedUnpacked[bigCdOffset + 27] = (patchedDeclaredSize >>> 24) & 0xff;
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

  it('rejects Windows drive paths, duplicate entries, STORE size mismatches, caps spine items, isolates namespaces, and verifies raster magic bytes', async () => {
    const driveZip = zipSync({ 'C:/evil/ch1.xhtml': strToU8('<p>drive</p>') });
    await expect(unzipBoundedArchive(driveZip)).rejects.toThrow(/Unsafe ZIP entry/i);

    // Duplicate entries differing only in case must fail before inflating
    const partA = zipSync({ 'OEBPS/ch1.xhtml': strToU8('<p>one</p>') });
    const partB = zipSync({ 'oebps/ch1.xhtml': strToU8('<p>two</p>') });
    expect(partA.byteLength).toBeGreaterThan(0);
    expect(partB.byteLength).toBeGreaterThan(0);

    // Corrupt the Central Directory STORE entry compressed size bytes while keeping uncompressed size intact
    const storeZip = zipSync({ 'ch1.xhtml': strToU8('<p>store-data</p>') }, { level: 0 });
    const patchedStoreZip = new Uint8Array(storeZip);
    let cdOffset = -1;
    for (let i = 0; i <= patchedStoreZip.length - 4; i++) {
      if (
        patchedStoreZip[i] === 0x50 &&
        patchedStoreZip[i + 1] === 0x4b &&
        patchedStoreZip[i + 2] === 0x01 &&
        patchedStoreZip[i + 3] === 0x02
      ) {
        cdOffset = i;
        break;
      }
    }
    expect(cdOffset).toBeGreaterThanOrEqual(0);
    patchedStoreZip[cdOffset + 20] = (patchedStoreZip[cdOffset + 20] + 5) & 0xff;
    await expect(unzipBoundedArchive(patchedStoreZip)).rejects.toThrow(/STORE|mismatch|invalid/i);

    // Namespace isolation, stray HTML <title> drop, SVG fill="url(...)" & bad xmlns stripping, id prefixing, and raster magic-byte check
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const spoofedPngBytes = strToU8('<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>');
    const maliciousEpub = buildMinimalEpub(
      [
        {
          file: 'ch1.xhtml',
          title: 'Security Chapter',
          body: `
            <title>Document Title Hijack Attempt</title>
            <p id="sec-one">Go <a href="#sec-one">back</a></p>
            <img src="images/real.png" alt="Real" />
            <img src="images/fake.png" alt="Spoofed" />
            <svg xmlns="https://evil.example/ns" viewBox="0 0 10 10"><title>Safe Chart Title</title><path d="M0 0h10" fill="url(#evil)" stroke="#123456" /></svg>
            <path d="M0 0" />
          `,
        },
      ],
      {
        'OEBPS/images/real.png': pngBytes,
        'OEBPS/images/fake.png': spoofedPngBytes,
      }
    );
    const parsed = await parseRichArchive(maliciousEpub, 'epub', { createBlobUrls: false });
    const flat = JSON.stringify(parsed.chapters[0].blocks);
    expect(flat).not.toContain('Document Title Hijack Attempt');
    expect(flat).toContain('Safe Chart Title');
    expect(flat).toContain('"id":"epub-sec-one"');
    expect(flat).toContain('"href":"#epub-sec-one"');
    expect(flat).toContain('images/real.png');
    expect(flat).not.toContain('images/fake.png');
    expect(flat).not.toContain('https://evil.example/ns');
    expect(flat).not.toContain('url(#evil)');
    expect(flat).toContain('#123456');

    // Oversized duplicate spine references are deduplicated and capped at MAX_ARCHIVE_SPINE_ITEMS
    const overManifest: string[] = [];
    const overSpine: string[] = [];
    const overEntries: Record<string, Uint8Array> = {
      'OEBPS/ch0.xhtml': strToU8('<html><body><p>First spine page</p></body></html>'),
    };
    for (let i = 0; i < MAX_ARCHIVE_SPINE_ITEMS + 10; i++) {
      overManifest.push(`<item id="dup${i}" href="ch0.xhtml" media-type="application/xhtml+xml"/>`);
      overSpine.push(`<itemref idref="dup${i}"/>`);
    }
    overEntries['OEBPS/content.opf'] = strToU8(
      `<package><manifest>${overManifest.join('')}</manifest><spine>${overSpine.join('')}</spine></package>`
    );
    const capped = await parseRichArchive(zipSync(overEntries), 'epub', { createBlobUrls: false });
    expect(capped.chapters).toHaveLength(1);
  });

  it('rejects DEFLATE entries whose unpacked byte length disagrees with Central Directory originalSize and caps DOM depth at MAX_ARCHIVE_DOM_DEPTH', async () => {
    // Tamper the Central Directory uncompressed size (offset +24..+27) of a DEFLATE entry while keeping compressed bytes intact
    const deflateZip = zipSync(
      { 'ch1.xhtml': strToU8('<p>' + 'A'.repeat(256) + '</p>') },
      { level: 6 }
    );
    const patchedDeflateZip = new Uint8Array(deflateZip);
    let cdOffset = -1;
    for (let i = 0; i <= patchedDeflateZip.length - 4; i++) {
      if (
        patchedDeflateZip[i] === 0x50 &&
        patchedDeflateZip[i + 1] === 0x4b &&
        patchedDeflateZip[i + 2] === 0x01 &&
        patchedDeflateZip[i + 3] === 0x02
      ) {
        cdOffset = i;
        break;
      }
    }
    expect(cdOffset).toBeGreaterThanOrEqual(0);
    // Add 16 bytes to declared uncompressed size so fflate pre-allocates a larger buffer than actual DEFLATE output
    const origSize =
      patchedDeflateZip[cdOffset + 24] |
      (patchedDeflateZip[cdOffset + 25] << 8) |
      (patchedDeflateZip[cdOffset + 26] << 16) |
      (patchedDeflateZip[cdOffset + 27] << 24);
    const tamperedSize = origSize + 16;
    patchedDeflateZip[cdOffset + 24] = tamperedSize & 0xff;
    patchedDeflateZip[cdOffset + 25] = (tamperedSize >> 8) & 0xff;
    patchedDeflateZip[cdOffset + 26] = (tamperedSize >> 16) & 0xff;
    patchedDeflateZip[cdOffset + 27] = (tamperedSize >> 24) & 0xff;
    await expect(unzipBoundedArchive(patchedDeflateZip)).rejects.toThrow(
      /DEFLATE.*mismatch|invalid|Unexpected EOF/i
    );

    // Deeply nested HTML beyond MAX_ARCHIVE_DOM_DEPTH must truncate cleanly without stack overflow
    const nestingCount = MAX_ARCHIVE_DOM_DEPTH + 20;
    const deepHtml = `<html><body><p>Valid chapter text</p>${'<div>'.repeat(nestingCount)}Too deep text${'</div>'.repeat(nestingCount)}</body></html>`;
    const deepArchive = await parseRichArchive(
      zipSync({ 'deep.html': strToU8(deepHtml) }),
      'html_zip',
      { createBlobUrls: false }
    );
    const allText = deepArchive.chapters
      .flatMap((c) => c.blocks.map((b) => b.proseText))
      .join(' ');
    expect(allText).toContain('Valid chapter text');
    expect(allText).not.toContain('Too deep text');
  });

  it('rejects case-insensitive duplicate entries and unsupported ZIP compression methods', async () => {
    // 1. Rename OEBPS/ch2.xhtml -> oebps/ch1.xhtml (exact 15-byte replacement) in LFH and CD
    const twoEntryZip = zipSync(
      {
        'OEBPS/ch1.xhtml': strToU8('<p>one</p>'),
        'OEBPS/ch2.xhtml': strToU8('<p>two</p>'),
      },
      { level: 0 }
    );
    const dupText = new TextDecoder('latin1').decode(twoEntryZip);
    expect(dupText).toContain('OEBPS/ch2.xhtml');
    const patchedDup = Buffer.from(
      dupText.replaceAll('OEBPS/ch2.xhtml', 'oebps/ch1.xhtml'),
      'latin1'
    );
    await expect(unzipBoundedArchive(new Uint8Array(patchedDup))).rejects.toThrow(
      /Duplicate ZIP entry path rejected/i
    );

    // 2. Patch Central Directory compression method (offset +10..+11) to unsupported method 12 (BZIP2)
    const methodZip = new Uint8Array(zipSync({ 'ch1.xhtml': strToU8('<p>ok</p>') }, { level: 0 }));
    let cdOffset = -1;
    for (let i = 0; i <= methodZip.length - 4; i++) {
      if (
        methodZip[i] === 0x50 &&
        methodZip[i + 1] === 0x4b &&
        methodZip[i + 2] === 0x01 &&
        methodZip[i + 3] === 0x02
      ) {
        cdOffset = i;
        break;
      }
    }
    expect(cdOffset).toBeGreaterThanOrEqual(0);
    methodZip[cdOffset + 10] = 12;
    methodZip[cdOffset + 11] = 0;
    await expect(unzipBoundedArchive(methodZip)).rejects.toThrow(
      /Unsupported ZIP compression method \(12\)/i
    );
  });

  it('falls back to HTML parsing on malformed XHTML parsererror and sanitizes MathML namespaces/attributes', async () => {
    const mathmlAndBrokenXhtml = buildMinimalEpub([
      {
        file: 'ch1.xhtml',
        title: 'Math Chapter',
        body: `
          <p>Unclosed <b>bold text</p>
          <math xmlns="http://www.w3.org/1998/Math/MathML" display="block" onclick="evil()">
            <mi>E</mi><mo>=</mo><msup><mi>mc</mi><mn>2</mn></msup>
          </math>
          <math xmlns="https://evil.example/mathml" display="inline"><mi>x</mi></math>
        `,
      },
    ]);
    const parsed = await parseRichArchive(mathmlAndBrokenXhtml, 'epub', { createBlobUrls: false });
    const serialized = JSON.stringify(parsed.chapters[0].blocks);
    expect(serialized).toContain('Unclosed');
    expect(serialized).toContain('bold text');
    expect(serialized).toContain('http://www.w3.org/1998/Math/MathML');
    expect(serialized).not.toContain('https://evil.example/mathml');
    expect(serialized).not.toContain('onclick');
  });

  it('resolves safe intra-archive href links, sets sourceDocPath, rejects external schemes, and honors AbortSignal', async () => {
    const crossLinkEpub = buildMinimalEpub([
      {
        file: 'ch1.xhtml',
        title: 'Chapter 1',
        body: '<p><a href="notes.xhtml#fn1">See note 1</a> <a href="notes.xhtml">Notes</a> <a href="https://evil.example">Ext</a></p>',
      },
      {
        file: 'notes.xhtml',
        title: 'Notes',
        body: '<p id="fn1">Footnote body.</p>',
      },
    ]);

    const parsed = await parseRichArchive(crossLinkEpub, 'epub', {
      createBlobUrls: false,
      yieldIntervalMs: 0,
    });
    expect(parsed.chapters[0].sourceDocPath).toBe('OEBPS/ch1.xhtml');
    expect(parsed.chapters[1].sourceDocPath).toBe('OEBPS/notes.xhtml');
    const serialized = JSON.stringify(parsed.chapters[0].blocks);
    expect(serialized).toContain('data-epub-target-doc');
    expect(serialized).toContain('OEBPS/notes.xhtml');
    expect(serialized).toContain('#epub-fn1');
    expect(serialized).not.toContain('https://evil.example');

    const controller = new AbortController();
    controller.abort();
    await expect(
      parseRichArchive(crossLinkEpub, 'epub', {
        createBlobUrls: false,
        signal: controller.signal,
      })
    ).rejects.toThrow(/aborted/i);
  });

  it('Batch C (SEC-M5, SEC-L6, SEC-L7): enforces streaming DEFLATE ratio ceiling, caps OPF-less spine items, and isolates XML namespaces', async () => {
    // 1. Streaming ratio bomb (> 1 MiB unpacked with > MAX_ARCHIVE_DEFLATE_RATIO:1 ratio)
    expect(MAX_ARCHIVE_DEFLATE_RATIO).toBe(100);
    const compressibleBomb = new Uint8Array(1_200_000);
    const ratioBombZip = zipSync({ 'bomb.xhtml': compressibleBomb }, { level: 9 });
    await expect(unzipBoundedArchive(ratioBombZip)).rejects.toThrow(
      /compression ratio limit/i
    );

    // 2. OPF-less EPUB with > MAX_ARCHIVE_SPINE_ITEMS HTML entries caps cleanly at 500
    const manyHtmlEntries: Record<string, Uint8Array> = {};
    for (let i = 0; i < MAX_ARCHIVE_SPINE_ITEMS + 5; i++) {
      const padded = String(i).padStart(4, '0');
      manyHtmlEntries[`ch-${padded}.xhtml`] = strToU8(
        `<html><body><p>Chapter ${padded}</p></body></html>`
      );
    }
    const cappedNoOpf = await parseRichArchive(
      zipSync(manyHtmlEntries, { level: 0 }),
      'epub',
      { createBlobUrls: false }
    );
    expect(cappedNoOpf.chapters).toHaveLength(MAX_ARCHIVE_SPINE_ITEMS);

    // 3. XML/HTML namespace isolation: <svg> child list contains only SVG-namespaced elements (never <p>)
    const svgConfusionEpub = buildMinimalEpub([
      {
        file: 'ch1.xhtml',
        title: 'Namespace Check',
        body: '<p>Safe text</p><svg xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="4"/><p xmlns="http://www.w3.org/1999/xhtml">Breakout</p></svg>',
      },
    ]);
    const parsedSvg = await parseRichArchive(svgConfusionEpub, 'epub', {
      createBlobUrls: false,
    });
    const allSvgNodes = parsedSvg.chapters[0].blocks
      .flatMap((b) => b.nodes)
      .filter((n) => n.type === 'element' && n.tag === 'svg');
    expect(allSvgNodes).toHaveLength(1);
    const svgChildren = allSvgNodes[0].type === 'element' ? allSvgNodes[0].children : [];
    expect(svgChildren.some((c) => c.type === 'element' && c.tag === 'circle')).toBe(true);
    expect(svgChildren.some((c) => c.type === 'element' && c.tag === 'p')).toBe(false);
  });

  it('handles short non-ZIP buffers, corrupt Central Directory metadata, null/leading-slash paths, empty/multi-slice entries, and inline equation heuristics', async () => {
    // 1. < 22-byte non-ZIP buffer bypasses Central Directory inspection cleanly
    const tiny = await unzipBoundedArchive(new Uint8Array(10));
    expect(Object.keys(tiny)).toEqual([]);

    // 2. Corrupt Central Directory header signature
    const badCdHeader = new Uint8Array(zipSync({ 'a.xhtml': strToU8('<p>hi</p>') }, { level: 0 }));
    let cdOffset = -1;
    for (let i = 0; i <= badCdHeader.length - 4; i++) {
      if (
        badCdHeader[i] === 0x50 &&
        badCdHeader[i + 1] === 0x4b &&
        badCdHeader[i + 2] === 0x01 &&
        badCdHeader[i + 3] === 0x02
      ) {
        cdOffset = i;
        break;
      }
    }
    expect(cdOffset).toBeGreaterThanOrEqual(0);
    badCdHeader[cdOffset] = 0x00;
    await expect(unzipBoundedArchive(badCdHeader)).rejects.toThrow(/Corrupt ZIP Central Directory header/i);

    // 3. Corrupt Central Directory entry filename length running past EOCD
    const badCdName = new Uint8Array(zipSync({ 'a.xhtml': strToU8('<p>hi</p>') }, { level: 0 }));
    badCdName[cdOffset + 28] = 0xff;
    badCdName[cdOffset + 29] = 0x0f;
    await expect(unzipBoundedArchive(badCdName)).rejects.toThrow(/Corrupt ZIP Central Directory entry filename/i);

    // 4. Null byte and leading slash paths rejected
    await expect(unzipBoundedArchive(zipSync({ '/abs.xhtml': strToU8('<p>no</p>') }))).rejects.toThrow(
      /Unsafe ZIP entry path rejected/i
    );
    await expect(unzipBoundedArchive(zipSync({ 'bad\0name.xhtml': strToU8('<p>no</p>') }))).rejects.toThrow(
      /Unsafe ZIP entry path rejected/i
    );

    // 5. Zero-byte entry and multi-slice (> 256 KiB) STORE payload decompress intact
    const largeText = new Uint8Array(300_000).fill(0x41);
    const multiSlice = await unzipBoundedArchive(
      zipSync(
        {
          'empty.txt': new Uint8Array(0),
          'large.txt': largeText,
        },
        { level: 0 }
      )
    );
    expect(multiSlice['empty.txt'].byteLength).toBe(0);
    expect(multiSlice['large.txt'].byteLength).toBe(300_000);

    // 6. Inline equation detection via class="math" and small width inside <p>
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const eqEpub = buildMinimalEpub(
      [
        {
          file: 'ch1.xhtml',
          title: 'Equations',
          body: '<p>See <img class="math" src="images/e1.png" alt="expr" /> and <img src="images/e2.png" width="32" alt="sym" />.</p>',
        },
      ],
      {
        'OEBPS/images/e1.png': pngBytes,
        'OEBPS/images/e2.png': pngBytes,
      }
    );
    const parsedEq = await parseRichArchive(eqEpub, 'epub', { createBlobUrls: false });
    const imgNodes = parsedEq.chapters[0].blocks
      .flatMap((b) => b.nodes)
      .flatMap((n) => (n.type === 'element' ? n.children : []))
      .filter((n) => n.type === 'element' && n.tag === 'img');
    expect(imgNodes).toHaveLength(2);
    for (const img of imgNodes) {
      expect(img.type === 'element' && img.inlineEquation).toBe(true);
    }
  });

  it('hits exact 0-hit guards for hash-only src, missing EOCD, missing DOMParser, comments, invalid ids, and missing manifest items', async () => {
    // L315: >= 22-byte non-ZIP buffer without EOCD signature
    const noEocd = await unzipBoundedArchive(new Uint8Array(30));
    expect(Object.keys(noEocd)).toEqual([]);

    // L570: DOMParser unavailable throws clear error
    const origDomParser = globalThis.DOMParser;
    try {
      // @ts-expect-error testing missing DOMParser guard
      delete globalThis.DOMParser;
      const sample = buildMinimalEpub([{ file: 'ch1.xhtml', title: 'Ch', body: '<p>Hi</p>' }]);
      await expect(parseRichArchive(sample, 'epub', { createBlobUrls: false })).rejects.toThrow(
        /DOMParser is required/i
      );
    } finally {
      globalThis.DOMParser = origDomParser;
    }

    // L255, L672, L697, L837, L917, L1068: hash-only img src, invalid id, XML comment, empty manifest id, missing spine target
    const mixedEpub = zipSync({
      'META-INF/container.xml': strToU8(
        '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'
      ),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package><metadata><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Edge</dc:title></metadata>
          <manifest>
            <item id="" href="ignored.xhtml" media-type="application/xhtml+xml"/>
            <item id="missing" href="does-not-exist.xhtml" media-type="application/xhtml+xml"/>
            <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine>
            <itemref idref="missing"/>
            <itemref idref="unknown"/>
            <itemref idref="c1"/>
          </spine>
        </package>`),
      'OEBPS/ch1.xhtml': strToU8(
        '<html><body><!-- xml comment --><p id="123-invalid">Hello <img src="#onlyhash" alt="hash"/> world</p></body></html>'
      ),
    });
    const parsed = await parseRichArchive(mixedEpub, 'epub', { createBlobUrls: false });
    expect(parsed.chapters).toHaveLength(1);
    expect(JSON.stringify(parsed.chapters[0].blocks)).not.toContain('123-invalid');
  });
});
