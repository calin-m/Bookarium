// @vitest-environment node
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const extractor = require('./quote-extractor');

describe('scripts/lib/quotes/quote-extractor', () => {
  it('strips Gutenberg boilerplate markers and splits readable prose paragraphs', () => {
    const raw = [
      'Header line before start marker.',
      '*** START OF THE PROJECT GUTENBERG EBOOK PRIDE ***',
      '',
      'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood.',
      '',
      '*** END OF THE PROJECT GUTENBERG EBOOK PRIDE ***',
      'Footer license text.',
    ].join('\n');
    const paragraphs = extractor.stripBoilerplateAndSplitParagraphs(raw);
    expect(paragraphs.length).toBeGreaterThanOrEqual(1);
    expect(paragraphs[0]).toContain('truth universally acknowledged');
  });

  it('wraps clean quotes, extracts spreads, builds sentinels, deduplicates, and emits SQL', () => {
    const wrapped = extractor.wrapCleanQuote('A very simple classic sentence that stands completely alone.', 220);
    expect(wrapped).toContain('classic sentence');

    const book = { id: 1342, title: 'Pride and Prejudice', authors: [{ name: 'Jane Austen' }] };
    const sentinel = extractor.buildSentinelQuoteSpread(book);
    expect(sentinel.openingLine).toContain('Pride and Prejudice');

    const merged = extractor.mergeDistinctQuoteSpreads([sentinel], [sentinel], 16);
    expect(merged).toHaveLength(1);

    const sql = extractor.buildSqlQuoteSeedStatement(1342, [sentinel]);
    expect(sql).toContain('UPDATE public.books SET quotes =');
    expect(sql).toContain('WHERE id = 1342;');
  });
});
