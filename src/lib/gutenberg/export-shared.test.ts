import { describe, it, expect } from 'vitest';
import {
  buildExportFilename,
  escapeXmlText,
  formatGutenbergInlineXhtml,
  normalizeExportLanguage,
  prepareBookExportDocument,
  renderBookariumColophonXhtml,
  renderGutenbergSectionBodyToXhtml,
  isValidExportCoverAsset,
  renderExportChapterHeaderXhtml,
  renderBookTitlePageXhtml,
} from './export-shared';

describe('export-shared', () => {
  describe('buildExportFilename', () => {
    it('builds sanitized deterministic filenames across .txt, .html, and .epub', () => {
      expect(buildExportFilename(1342, 'Pride & Prejudice!', '.txt')).toBe(
        'pride-prejudice-pg1342.txt'
      );
      expect(buildExportFilename(1342, 'Pride & Prejudice!', '.html')).toBe(
        'pride-prejudice-pg1342.html'
      );
      expect(buildExportFilename(1342, 'Pride & Prejudice!', '.epub')).toBe(
        'pride-prejudice-pg1342.epub'
      );
    });

    it('falls back to bookarium-pg<id> for empty/non-Latin titles and clamps invalid IDs', () => {
      expect(buildExportFilename(84, '   ***   ', '.epub')).toBe('bookarium-pg84.epub');
      expect(buildExportFilename(0, 'A'.repeat(100), '.html')).toBe(`${'a'.repeat(60)}-pg1.html`);
    });
  });

  describe('escapeXmlText', () => {
    it('escapes XML special characters in a single pass without double-escaping', () => {
      expect(escapeXmlText(null)).toBe('');
      expect(escapeXmlText(undefined)).toBe('');
      expect(escapeXmlText(`<script>alert("x" & 'y')</script>`)).toBe(
        '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
      );
      expect(escapeXmlText('Romeo & Juliet')).toBe('Romeo &amp; Juliet');
    });
  });

  describe('normalizeExportLanguage', () => {
    it('normalizes valid BCP-47 tags and falls back to en on empty or malformed values', () => {
      expect(normalizeExportLanguage(['FR'])).toBe('fr');
      expect(normalizeExportLanguage(['pt-BR'])).toBe('pt-br');
      expect(normalizeExportLanguage([])).toBe('en');
      expect(normalizeExportLanguage(['<bad>'])).toBe('en');
    });
  });

  describe('formatGutenbergInlineXhtml', () => {
    it('converts Gutenberg italic wrappers into escaped <em> spans while preserving snake_case', () => {
      expect(formatGutenbergInlineXhtml('It is _very_ & "remarkably" true_value.')).toBe(
        'It is <em>very</em> &amp; &quot;remarkably&quot; true_value.'
      );
      expect(formatGutenbergInlineXhtml('"_Speak <a & b!_"')).toBe(
        '&quot;<em>Speak &lt;a &amp; b!</em>&quot;'
      );
      expect(formatGutenbergInlineXhtml('')).toBe('');
    });
  });

  describe('renderGutenbergSectionBodyToXhtml', () => {
    it('renders paragraphs, scene breaks, verse stanzas, and ASCII tables into well-formed XHTML', () => {
      const sampleBody = [
        'CHAPTER I',
        '',
        'A _bold_ <note> in prose.',
        '',
        '* * * * *',
        '',
        'First line of _verse_\n  Indented line of verse',
        '',
        '+-------+-------+\n| Col 1 | Col 2 |\n+-------+-------+',
      ].join('\n');

      const xhtml = renderGutenbergSectionBodyToXhtml(sampleBody, {
        title: 'CHAPTER I',
        displayTitle: 'Chapter I',
      });

      expect(xhtml).not.toContain('CHAPTER I');
      expect(xhtml).toContain('<p>A <em>bold</em> &lt;note&gt; in prose.</p>');
      expect(xhtml).toContain('<hr class="scene-break" />');
      expect(xhtml).toContain('<blockquote class="verse">');
      expect(xhtml).toContain('<p class="verse-line">First line of <em>verse</em></p>');
      expect(xhtml).toContain('<p class="verse-line verse-indent">Indented line of verse</p>');
      expect(xhtml).toContain('<pre class="ascii-block">+-------+-------+');
    });

    it('returns empty string when body has only whitespace', () => {
      expect(renderGutenbergSectionBodyToXhtml('   \n\n  ')).toBe('');
    });
  });

  describe('prepareBookExportDocument and renderBookariumColophonXhtml', () => {
    it('prepares chapters with italics preserved, deduplicated subjects, translators, and PG license detection', () => {
      const rawText = [
        'The Project Gutenberg eBook of Sample Tale',
        '',
        '*** START OF THE PROJECT GUTENBERG EBOOK SAMPLE TALE ***',
        '',
        'CHAPTER I.',
        '',
        'It was an _unusual_ morning across the valley. '.repeat(18),
        '',
        'CHAPTER II.',
        '',
        'Night fell swiftly over the old stone bridge. '.repeat(18),
        '',
        '*** END OF THE PROJECT GUTENBERG EBOOK SAMPLE TALE ***',
        '',
        'Updated editions -- with _verbatim_ legal tokens -- will replace the previous one.',
      ].join('\n');

      const subjects = Array.from({ length: 15 }, (_, idx) => `Subject ${idx + 1}`);
      const prepared = prepareBookExportDocument(
        rawText,
        {
          id: 999,
          title: 'Sample & Tale',
          authors: [{ name: 'Austen, Jane' }],
          translators: [{ name: 'Garnett, Constance' }],
          languages: ['en'],
          subjects: ['  Fiction ', ...subjects],
          bookshelves: ['fiction', 'Classics'],
        },
        { generatedIso: '2026-11-29T10:00:00.000Z' }
      );

      expect(prepared.bookId).toBe(999);
      expect(prepared.title).toBe('Sample & Tale');
      expect(prepared.authorsLabel).toBe('Jane Austen');
      expect(prepared.translatorsLabel).toBe('Constance Garnett');
      expect(prepared.subjects).toHaveLength(12);
      expect(prepared.subjects[0]).toBe('Fiction');
      expect(prepared.generatedIso).toBe('2026-11-29T10:00:00Z');
      expect(prepared.shareUrl).toContain('/read/999');

      const chapterOne = prepared.chapters.find((ch) => /Chapter I/i.test(ch.displayTitle));
      expect(chapterOne?.bodyXhtml).toContain('<em>unusual</em>');
      const licenseChapter = prepared.chapters.find((ch) => ch.isLicenseSection);
      expect(licenseChapter).toBeDefined();
      expect(prepared.hasLicenseSection).toBe(true);
      expect(licenseChapter?.bodyXhtml).toContain('Updated editions -- with _verbatim_ legal tokens -- will replace the previous one.');
      expect(licenseChapter?.bodyXhtml).not.toContain('<em>verbatim</em>');

      const colophon = renderBookariumColophonXhtml(prepared, 'EPUB 3');
      expect(colophon).toContain('About This Bookarium Edition');
      expect(colophon).toContain('This EPUB 3 edition was formatted and packaged dynamically');
      expect(colophon).toContain('License shown above are preserved');
      expect(colophon).toContain('Constance Garnett');
      expect(colophon).toContain('Project Gutenberg Literary Archive Foundation (PGLAF)');
      expect(colophon).toContain('Sample &amp; Tale');
    });

    it('falls back cleanly to Anonymous and authorNames when structured authors are empty', () => {
      const prepared = prepareBookExportDocument('Simple short body text.', {
        id: 12,
        title: '   ',
        authorNames: ['Historical Chronicler'],
      });
      expect(prepared.title).toBe('Project Gutenberg Volume #12');
      expect(prepared.authorsLabel).toBe('Historical Chronicler');
      expect(prepared.hasLicenseSection).toBe(false);

      const unfooteredColophon = renderBookariumColophonXhtml(prepared, 'Web HTML');
      expect(unfooteredColophon).not.toContain('shown above');
      expect(unfooteredColophon).toContain('official Project Gutenberg&#8482; License and full terms remain published');

      const anonymousPrepared = prepareBookExportDocument('Another short text.', {
        id: 13,
        title: 'Unknown Author Work',
      });
      expect(anonymousPrepared.authorsLabel).toBe('Anonymous');

      // Strips XML 1.0 disallowed control characters while normalizing form-feeds and preserving tab/newline
      expect(escapeXmlText('Hello\x00\x0B\x1F\uFFFE\f\t\nWorld')).toBe('Hello\n\t\nWorld');
    });

    it('validates binary export cover assets and renders standardized XHTML title page and chapter headers', () => {
      expect(isValidExportCoverAsset(null)).toBe(false);
      expect(isValidExportCoverAsset({ bytes: new Uint8Array(), mimeType: 'image/jpeg' })).toBe(
        false
      );
      expect(
        isValidExportCoverAsset({
          bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          mimeType: 'image/png',
        })
      ).toBe(true);
      expect(
        isValidExportCoverAsset({
          bytes: new Uint8Array([0x3c, 0x73, 0x76, 0x67]),
          mimeType: 'image/png',
        })
      ).toBe(false);

      const prepared = prepareBookExportDocument('Chapter body.', {
        id: 2701,
        title: 'Moby-Dick <Illustrated>',
        authors: [{ name: 'Herman Melville' }],
        translators: [{ name: 'Translator One' }],
      });
      const titlePage = renderBookTitlePageXhtml(prepared, {
        editionLabel: 'Archive Edition',
        coverSrc: 'cover.jpg" onerror="alert(1)',
        wrapperTag: 'header',
      });
      expect(titlePage).toContain('cover.jpg&quot; onerror=&quot;alert(1)');
      expect(titlePage).not.toContain('" onerror="alert(1)');
      expect(titlePage).toContain('<header class="title-page">');
      expect(titlePage).toContain('Moby-Dick &lt;Illustrated&gt;');
      expect(titlePage).toContain('Translated by Translator One');
      expect(titlePage).toContain('PG #2701');

      const chapterHeader = renderExportChapterHeaderXhtml(
        { displayTitle: 'Chapter I & II', isLicenseSection: false },
        0,
        5,
        '  '
      );
      expect(chapterHeader).toContain('Section 1 of 5');
      expect(chapterHeader).toContain('<h2>Chapter I &amp; II</h2>');

      const licenseHeader = renderExportChapterHeaderXhtml(
        { displayTitle: 'Project Gutenberg License', isLicenseSection: true },
        4,
        5
      );
      expect(licenseHeader).toContain('License &amp; Distribution Notice');
    });
  });
});
