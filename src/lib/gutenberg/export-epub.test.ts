import { describe, it, expect } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildBookShareUrl } from '@/lib/redirect-sanitizer';
import { buildBookEpubArchive } from './export-epub';
import type { ExportCoverAsset } from './export-shared';

const SAMPLE_EPUB_BOOK = [
  'The Project Gutenberg eBook of Frankenstein; or, The Modern Prometheus',
  '',
  '*** START OF THE PROJECT GUTENBERG EBOOK FRANKENSTEIN ***',
  '',
  'LETTER I',
  '',
  'You will _rejoice_ to hear that no disaster has accompanied the commencement of an enterprise. '.repeat(18),
  '',
  'LETTER II',
  '',
  'How slowly the time passes here, encompassed as I am by frost and snow. '.repeat(18),
  '',
  '*** END OF THE PROJECT GUTENBERG EBOOK FRANKENSTEIN ***',
  '',
  'Updated editions will replace the previous one. Project Gutenberg License text.',
].join('\n');

describe('export-epub', () => {
  it('packages a valid EPUB 3 archive with uncompressed first-entry mimetype, Dublin Core OPF, nav, toc.ncx, and closing Bookarium colophon', () => {
    const jpegCover: ExportCoverAsset = {
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x12, 0x34]),
      mimeType: 'image/jpeg',
    };

    const result = buildBookEpubArchive(
      SAMPLE_EPUB_BOOK,
      {
        id: 84,
        title: 'Frankenstein & <Notes>',
        authors: [{ name: 'Shelley, Mary Wollstonecraft' }],
        translators: [{ name: 'Editor, Sample' }],
        languages: ['en'],
        subjects: ['Horror', 'Science fiction'],
      },
      jpegCover,
      { generatedIso: '2026-11-29T09:15:00.000Z' }
    );

    expect(result.filename).toBe('frankenstein-notes-pg84.epub');
    expect(result.mimeType).toBe('application/epub+zip');

    // Verify ZIP signature and strictly uncompressed `mimetype` as entry #0
    expect(result.bytes[0]).toBe(0x50); // 'P'
    expect(result.bytes[1]).toBe(0x4b); // 'K'
    const headerSlice = strFromU8(result.bytes.subarray(0, 96));
    expect(headerSlice).toContain('mimetypeapplication/epub+zip');

    const entries = unzipSync(result.bytes);
    expect(Object.keys(entries)[0]).toBe('mimetype');
    expect(strFromU8(entries['mimetype'])).toBe('application/epub+zip');

    expect(strFromU8(entries['META-INF/container.xml'])).toContain('OEBPS/content.opf');

    // Verify OPF metadata, cover manifest, and spine reading order
    const opf = strFromU8(entries['OEBPS/content.opf']);
    expect(opf).toContain('<dc:identifier id="bookid">urn:bookarium:pg:84</dc:identifier>');
    expect(opf).toContain('<dc:title>Frankenstein &amp; &lt;Notes&gt;</dc:title>');
    expect(opf).toContain('<dc:creator>Mary Wollstonecraft Shelley</dc:creator>');
    expect(opf).toContain('<dc:contributor id="translator-1">Sample Editor</dc:contributor>');
    expect(opf).toContain('<dc:publisher>Bookarium</dc:publisher>');
    expect(opf).toContain('<dc:rights>Public domain text sourced from Project Gutenberg; check local copyright laws before redistribution. Packaged cleanly with full Project Gutenberg License intact.</dc:rights>');
    expect(opf).toContain('<dc:subject>Horror</dc:subject>');
    expect(opf).toContain('<meta property="dcterms:modified">2026-11-29T09:15:00Z</meta>');
    expect(opf).toContain('<meta name="cover" content="cover-image" />');
    expect(opf).toContain('href="cover.jpg" media-type="image/jpeg" properties="cover-image"');
    expect(entries['OEBPS/cover.jpg']).toEqual(jpegCover.bytes);

    // Colophon must sit cleanly at the very end of the spine after chapters/license
    const spineStart = opf.indexOf('<spine toc="ncx">');
    const colophonRefIndex = opf.indexOf('<itemref idref="bookarium-colophon" />', spineStart);
    const lastChapterRefIndex = opf.lastIndexOf('<itemref idref="chapter-');
    expect(colophonRefIndex).toBeGreaterThan(lastChapterRefIndex);

    // Navigation & NCX parity
    const navXhtml = strFromU8(entries['OEBPS/nav.xhtml']);
    expect(navXhtml).toContain('href="titlepage.xhtml"');
    expect(navXhtml).toContain('href="bookarium-colophon.xhtml"');

    const tocNcx = strFromU8(entries['OEBPS/toc.ncx']);
    expect(tocNcx).toContain('<content src="titlepage.xhtml" />');
    expect(tocNcx).toContain('<content src="bookarium-colophon.xhtml" />');

    // Theme-neutral stylesheet & XHTML content checks
    const css = strFromU8(entries['OEBPS/styles.css']);
    expect(css).not.toContain('background:');

    const titlePage = strFromU8(entries['OEBPS/titlepage.xhtml']);
    expect(titlePage).toContain('<img src="cover.jpg"');
    expect(titlePage).toContain('Frankenstein &amp; &lt;Notes&gt;');

    const chapterXhtml = Object.entries(entries)
      .filter(([name]) => /^OEBPS\/chapter-\d+\.xhtml$/.test(name))
      .map(([, buf]) => strFromU8(buf))
      .join('\n');
    expect(chapterXhtml).toContain('<em>rejoice</em>');
    expect(chapterXhtml).toContain('Project Gutenberg License text.');

    const colophon = strFromU8(entries['OEBPS/bookarium-colophon.xhtml']);
    expect(colophon).toContain('About This Bookarium Edition');
    expect(colophon).toContain('This EPUB 3 edition');
    expect(colophon).toContain(buildBookShareUrl(84));
    expect(colophon).toContain('Project Gutenberg Literary Archive Foundation (PGLAF)');
  });

  it('supports PNG cover artwork and omits cover entries cleanly when absent', () => {
    const pngCover: ExportCoverAsset = {
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      mimeType: 'image/png',
    };

    const withPng = buildBookEpubArchive(
      'Short plain prose.',
      { id: 202, title: 'PNG Edition' },
      pngCover
    );
    const pngEntries = unzipSync(withPng.bytes);
    expect(pngEntries['OEBPS/cover.png']).toEqual(pngCover.bytes);
    expect(strFromU8(pngEntries['OEBPS/content.opf'])).toContain('href="cover.png" media-type="image/png"');

    const coverless = buildBookEpubArchive('Short plain prose.', {
      id: 203,
      title: 'Coverless Edition',
    });
    const coverlessEntries = unzipSync(coverless.bytes);
    expect(coverlessEntries['OEBPS/cover.jpg']).toBeUndefined();
    expect(coverlessEntries['OEBPS/cover.png']).toBeUndefined();
    const coverlessOpf = strFromU8(coverlessEntries['OEBPS/content.opf']);
    expect(coverlessOpf).not.toContain('cover-image');
    expect(coverlessOpf).not.toContain('License intact');
    expect(coverlessOpf).toContain('Full Project Gutenberg License terms apply via https://www.gutenberg.org.');
    expect(strFromU8(coverlessEntries['OEBPS/titlepage.xhtml'])).not.toContain('<img');
  });
});
