import { describe, it, expect } from 'vitest';
import {
  extractProseTextFromNodes,
  collectBlocksFromNodes,
  deriveChapterHeadingFromBlocks,
  splitSingleHtmlBlocksIntoChapters,
  paginateRichChapterBlocks,
  buildPaginatedRichChapters,
  type EpubNode,
} from './epub-pagination';

describe('epub-pagination', () => {
  it('extracts normalized inline prose while excluding nonProse subtrees', () => {
    const nodes: EpubNode[] = [
      { type: 'text', text: 'Hello  ' },
      { type: 'element', tag: 'br', attrs: {}, children: [] },
      { type: 'element', tag: 'svg', attrs: {}, children: [{ type: 'text', text: 'SVG' }], nonProse: true },
      { type: 'element', tag: 'em', attrs: {}, children: [{ type: 'text', text: 'world' }] },
    ];
    expect(extractProseTextFromNodes(nodes)).toBe('Hello world');
  });

  it('collects blocks recursively through div/section containers and preserves visual plates', () => {
    const nodes: EpubNode[] = [
      {
        type: 'element',
        tag: 'section',
        attrs: {},
        children: [
          { type: 'element', tag: 'h1', attrs: {}, children: [{ type: 'text', text: 'Chapter One' }] },
          { type: 'element', tag: 'p', attrs: {}, children: [{ type: 'text', text: 'Opening text.' }] },
          { type: 'element', tag: 'img', attrs: { src: 'blob:1' }, children: [], nonProse: true },
        ],
      },
    ];
    const blocks = collectBlocksFromNodes(nodes);
    expect(blocks).toHaveLength(3);
    expect(deriveChapterHeadingFromBlocks(blocks, 'Fallback')).toEqual({
      title: 'Chapter One',
      startsWithHeading: true,
    });
    expect(deriveChapterHeadingFromBlocks([blocks[1]], 'Fallback')).toEqual({
      title: 'Fallback',
      startsWithHeading: false,
    });
  });

  it('splits single-file HTML-ZIP block streams on top-level h1/h2 headings', () => {
    const blocks = collectBlocksFromNodes([
      { type: 'element', tag: 'h1', attrs: {}, children: [{ type: 'text', text: 'Part I' }] },
      { type: 'element', tag: 'p', attrs: {}, children: [{ type: 'text', text: 'Body one.' }] },
      { type: 'element', tag: 'h2', attrs: {}, children: [{ type: 'text', text: 'Part II' }] },
      { type: 'element', tag: 'img', attrs: { src: 'blob:plate' }, children: [], nonProse: true },
    ]);

    const chapters = splitSingleHtmlBlocksIntoChapters(blocks, 10);
    expect(chapters).toHaveLength(2);
    expect(chapters[0]).toMatchObject({ id: 10, title: 'Part I', startsWithHeading: true, isPlateOnly: false });
    expect(chapters[1]).toMatchObject({ id: 11, title: 'Part II', startsWithHeading: true, isPlateOnly: false });
  });

  it('paginates rich blocks and computes cumulative ChapterSection coordinates', () => {
    expect(paginateRichChapterBlocks([])).toEqual({ pages: [''], richPages: [[]], pageCount: 1 });

    const longProse = 'A'.repeat(900);
    const blocks = collectBlocksFromNodes([
      { type: 'element', tag: 'p', attrs: {}, children: [{ type: 'text', text: longProse }] },
      { type: 'element', tag: 'p', attrs: {}, children: [{ type: 'text', text: longProse }] },
      { type: 'element', tag: 'p', attrs: {}, children: [{ type: 'text', text: longProse }] },
    ]);

    const chapters = splitSingleHtmlBlocksIntoChapters(blocks, 0, 'Chapter A');
    const result = buildPaginatedRichChapters(
      [
        ...chapters,
        { id: 1, title: 'Chapter B', displayTitle: 'Chapter B', blocks, isPlateOnly: false, startsWithHeading: false },
      ],
      22
    );

    expect(result.chaptersWithPagination).toHaveLength(2);
    expect(result.chaptersWithPagination[0].startPageNumber).toBe(1);
    expect(result.chaptersWithPagination[1].startPageNumber).toBe(
      1 + result.chaptersWithPagination[0].pageCount
    );
    expect(result.totalVolumePages).toBe(
      result.chaptersWithPagination[0].pageCount + result.chaptersWithPagination[1].pageCount
    );
    expect(result.richPagesByChapter[0].length).toBe(result.chaptersWithPagination[0].pageCount);
  });

  it('indexes epub-* fragment IDs and sourceDocPath coordinates across chapters and pages', () => {
    const ch1Blocks = collectBlocksFromNodes([
      {
        type: 'element',
        tag: 'p',
        attrs: { id: 'epub-fn-ref' },
        children: [{ type: 'text', text: 'First chapter footnote marker.' }],
      },
    ]);
    const ch2Blocks = collectBlocksFromNodes([
      {
        type: 'element',
        tag: 'p',
        attrs: { id: 'epub-note-1' },
        children: [{ type: 'text', text: 'Footnote body in appendix.' }],
      },
    ]);

    const result = buildPaginatedRichChapters([
      {
        id: 0,
        title: 'Chapter 1',
        displayTitle: 'Chapter 1',
        blocks: ch1Blocks,
        isPlateOnly: false,
        startsWithHeading: false,
        sourceDocPath: 'OEBPS/ch1.xhtml',
      },
      {
        id: 1,
        title: 'Notes',
        displayTitle: 'Notes',
        blocks: ch2Blocks,
        isPlateOnly: false,
        startsWithHeading: false,
        sourceDocPath: 'OEBPS/notes.xhtml',
      },
    ]);

    expect(result.fragmentLocations['OEBPS/ch1.xhtml']).toEqual({ chapterIndex: 0, page: 1 });
    expect(result.fragmentLocations['OEBPS/ch1.xhtml#epub-fn-ref']).toEqual({ chapterIndex: 0, page: 1 });
    expect(result.fragmentLocations['OEBPS/notes.xhtml#epub-note-1']).toEqual({ chapterIndex: 1, page: 1 });
    expect(result.fragmentLocations['epub-note-1']).toEqual({ chapterIndex: 1, page: 1 });
  });
});
