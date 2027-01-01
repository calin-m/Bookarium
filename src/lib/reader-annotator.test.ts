import { describe, it, expect } from 'vitest';
import {
  clearCanonicalIndexMapCache,
  computeAnnotationSpans,
  areAnnotationsOverlapping,
  computeSharedQuoteSegments,
  pairOverlappingAnnotations,
  filterAndPairAnnotationsBySource,
  findMatchingOwnAnnotation,
  findCanonicalTextSpan,
  findAllCanonicalTextSpans,
  resolveInitialSelectionOffsets,
  countSpanOccurrencesInText,
  snapOffsetToWordBoundary,
  stepSelectionBoundaryByWord,
  expandSpanToSentenceBounds,
  expandSpanToParagraphBounds,
  resolveReflowedChapterPage,
  resolveSpoilerShieldBoundary,
  isFellowAnnotationVisibleUnderShield,
  resolveHighlightedSentenceSpan,
  splitSliceWithSpeechRange,
} from './reader-annotator';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';

describe('computeAnnotationSpans', () => {
  const createAnnotation = (id: string, text: string): Annotation => ({
    id,
    bookId: 1,
    chapterIndex: 0,
    chapterPage: 1,
    selectedText: text,
    color: 'yellow',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  });

  it('returns empty array when text or annotations are empty', () => {
    expect(computeAnnotationSpans('', [])).toEqual([]);
    expect(computeAnnotationSpans('Hello world', [])).toEqual([]);
    expect(computeAnnotationSpans('', [createAnnotation('1', 'test')])).toEqual([]);
  });

  it('returns empty array when no annotations match the text', () => {
    const text = 'Call me Ishmael.';
    const annotations = [createAnnotation('1', 'Ahab')];
    expect(computeAnnotationSpans(text, annotations)).toEqual([]);
  });

  it('matches single annotation with exact coordinates', () => {
    const text = 'Call me Ishmael.';
    const annotations = [createAnnotation('1', 'Ishmael')];
    const spans = computeAnnotationSpans(text, annotations);

    expect(spans).toHaveLength(1);
    expect(spans[0].start).toBe(8);
    expect(spans[0].end).toBe(15);
    expect(spans[0].annotation.id).toBe('1');
  });

  it('sorts multiple disjoint annotations in start order', () => {
    const text = 'The quick brown fox jumps over the lazy dog.';
    const annotations = [
      createAnnotation('2', 'lazy dog'),
      createAnnotation('1', 'quick brown'),
    ];
    const spans = computeAnnotationSpans(text, annotations);

    expect(spans).toHaveLength(2);
    expect(spans[0].annotation.id).toBe('1');
    expect(spans[0].start).toBe(4);
    expect(spans[0].end).toBe(15);

    expect(spans[1].annotation.id).toBe('2');
    expect(spans[1].start).toBe(35);
    expect(spans[1].end).toBe(43);
  });

  it('resolves overlapping annotations by prioritizing earlier non-overlapping spans', () => {
    const text = 'Pride and Prejudice and Zombies';
    // 'and Prejudice' (start: 5, end: 18)
    // 'Prejudice and' (start: 10, end: 23) -> overlaps with previous, should be dropped
    const annotations = [
      createAnnotation('1', 'and Prejudice'),
      createAnnotation('2', 'Prejudice and'),
    ];
    const spans = computeAnnotationSpans(text, annotations);

    expect(spans).toHaveLength(1);
    expect(spans[0].annotation.id).toBe('1');
    expect(spans[0].start).toBe(6);
    expect(spans[0].end).toBe(19);
  });

  it('captures multiple occurrences of the same phrase', () => {
    const text = 'to be or not to be';
    const annotations = [createAnnotation('1', 'to be')];
    const spans = computeAnnotationSpans(text, annotations);

    expect(spans).toHaveLength(2);
    expect(spans[0].start).toBe(0);
    expect(spans[0].end).toBe(5);
    expect(spans[1].start).toBe(13);
    expect(spans[1].end).toBe(18);
  });

  it('preserves both selfAnnotation and fellowAnnotation when identical text is highlighted', () => {
    const text = 'It is a truth universally acknowledged';
    const selfAnn = createAnnotation('self-1', 'truth universally');
    const fellowAnn = {
      ...createAnnotation('fellow-1', 'truth universally'),
      isFellow: true as const,
      fellowUsername: 'jane_austen',
    };

    const spans = computeAnnotationSpans(text, [selfAnn, fellowAnn]);
    expect(spans).toHaveLength(1);
    expect(spans[0].start).toBe(8);
    expect(spans[0].end).toBe(25);
    expect(spans[0].selfAnnotation?.id).toBe('self-1');
    expect(spans[0].fellowAnnotation?.id).toBe('fellow-1');
    expect(spans[0].fellowAnnotation?.fellowUsername).toBe('jane_austen');
    expect(spans[0].isFellowEnd).toBe(true);
  });

  it('splits intervals at exact boundaries when fellow annotation extends beyond self annotation', () => {
    const text = 'It is a truth universally acknowledged';
    const selfAnn = createAnnotation('self-1', 'truth universally');
    const fellowAnn = {
      ...createAnnotation('fellow-1', 'truth universally acknowledged'),
      isFellow: true as const,
      fellowUsername: 'jane_austen',
    };

    const spans = computeAnnotationSpans(text, [selfAnn, fellowAnn]);
    expect(spans).toHaveLength(2);

    // Segment 1: Dual overlapping segment
    expect(spans[0].start).toBe(8);
    expect(spans[0].end).toBe(25);
    expect(spans[0].selfAnnotation?.id).toBe('self-1');
    expect(spans[0].fellowAnnotation?.id).toBe('fellow-1');
    expect(spans[0].isFellowEnd).toBe(false);

    // Segment 2: Fellow-only continuation with single badge at the end
    expect(spans[1].start).toBe(25);
    expect(spans[1].end).toBe(38);
    expect(spans[1].selfAnnotation).toBeUndefined();
    expect(spans[1].fellowAnnotation?.id).toBe('fellow-1');
    expect(spans[1].isFellowEnd).toBe(true);
  });

  it('splits intervals when self annotation starts first and fellow overlaps beyond', () => {
    const text = 'Call me Ishmael, some years ago';
    const selfAnn = createAnnotation('self-1', 'Call me Ishmael');
    const fellowAnn = {
      ...createAnnotation('fellow-1', 'Ishmael, some years ago'),
      isFellow: true as const,
      fellowUsername: 'melville',
    };

    const spans = computeAnnotationSpans(text, [selfAnn, fellowAnn]);
    expect(spans).toHaveLength(3);

    // 1. Self-only prefix
    expect(spans[0].start).toBe(0);
    expect(spans[0].end).toBe(8);
    expect(spans[0].selfAnnotation?.id).toBe('self-1');
    expect(spans[0].fellowAnnotation).toBeUndefined();

    // 2. Dual overlapping shared segment
    expect(spans[1].start).toBe(8);
    expect(spans[1].end).toBe(15);
    expect(spans[1].selfAnnotation?.id).toBe('self-1');
    expect(spans[1].fellowAnnotation?.id).toBe('fellow-1');
    expect(spans[1].isFellowEnd).toBe(false);

    // 3. Fellow-only suffix with badge
    expect(spans[2].start).toBe(15);
    expect(spans[2].end).toBe(31);
    expect(spans[2].selfAnnotation).toBeUndefined();
    expect(spans[2].fellowAnnotation?.id).toBe('fellow-1');
    expect(spans[2].isFellowEnd).toBe(true);
  });
});

describe('areAnnotationsOverlapping', () => {
  it('returns false when books or chapters differ', () => {
    const a = { bookId: 1, chapterIndex: 0, selectedText: 'Ahab' };
    const b = { bookId: 2, chapterIndex: 0, selectedText: 'Ahab' };
    const c = { bookId: 1, chapterIndex: 1, selectedText: 'Ahab' };
    expect(areAnnotationsOverlapping(a, b)).toBe(false);
    expect(areAnnotationsOverlapping(a, c)).toBe(false);
  });

  it('returns true when selectedText matches exactly or as substring', () => {
    const a = { bookId: 1, chapterIndex: 0, selectedText: 'Call me Ishmael.' };
    const b = { bookId: 1, chapterIndex: 0, selectedText: 'Call me Ishmael.' };
    const c = { bookId: 1, chapterIndex: 0, selectedText: 'Ishmael.' };
    expect(areAnnotationsOverlapping(a, b)).toBe(true);
    expect(areAnnotationsOverlapping(a, c)).toBe(true);
    expect(areAnnotationsOverlapping(c, a)).toBe(true);
  });

  it('returns false when text passages do not overlap', () => {
    const a = { bookId: 1, chapterIndex: 0, selectedText: 'Call me Ishmael.' };
    const b = { bookId: 1, chapterIndex: 0, selectedText: 'Some years ago—never mind how long' };
    expect(areAnnotationsOverlapping(a, b)).toBe(false);
  });
});

describe('computeSharedQuoteSegments', () => {
  it('returns exact match structure when passages are identical', () => {
    const res = computeSharedQuoteSegments('Call me Ishmael.', 'Call me Ishmael.');
    expect(res.isExact).toBe(true);
    expect(res.fullQuote).toBe('Call me Ishmael.');
    expect(res.overlapText).toBeUndefined();
  });

  it('identifies sub-span when personal text contains fellow text', () => {
    const res = computeSharedQuoteSegments('Call me Ishmael, some years ago.', 'Ishmael');
    expect(res.isExact).toBe(false);
    expect(res.fullQuote).toBe('Call me Ishmael, some years ago.');
    expect(res.overlapText).toBe('Ishmael');
    expect(res.beforeText).toBe('Call me ');
    expect(res.afterText).toBe(', some years ago.');
  });

  it('identifies sub-span when fellow text contains personal text', () => {
    const res = computeSharedQuoteSegments('Ishmael', 'Call me Ishmael, some years ago.');
    expect(res.isExact).toBe(false);
    expect(res.fullQuote).toBe('Call me Ishmael, some years ago.');
    expect(res.overlapText).toBe('Ishmael');
    expect(res.beforeText).toBe('Call me ');
    expect(res.afterText).toBe(', some years ago.');
  });
});

describe('pairOverlappingAnnotations', () => {
  const ownAnn: Annotation = {
    id: 'own-1',
    bookId: 84,
    chapterIndex: 2,
    chapterPage: 4,
    selectedText: 'It is a truth universally acknowledged',
    color: 'yellow',
    note: 'Classic opening sentence',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const matchingFellow: FellowAnnotation = {
    id: 'fellow-1',
    bookId: 84,
    chapterIndex: 2,
    chapterPage: 4,
    selectedText: 'It is a truth universally acknowledged',
    color: 'amber',
    note: 'Irony at its best',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    isFellow: true,
    fellowUsername: 'hypatia',
    fellowDisplayName: 'Hypatia of Alexandria',
  };

  const standaloneFellow: FellowAnnotation = {
    id: 'fellow-2',
    bookId: 84,
    chapterIndex: 3,
    chapterPage: 1,
    selectedText: 'A single man in possession of a good fortune',
    color: 'amber',
    note: 'Second key theme',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    isFellow: true,
    fellowUsername: 'hypatia',
  };

  it('merges overlapping own and fellow annotations into a single unified item', () => {
    const result = pairOverlappingAnnotations([ownAnn], [matchingFellow]);
    expect(result).toHaveLength(1);
    expect(result[0].annotation.id).toBe('own-1');
    expect(result[0].selfAnnotation?.id).toBe('own-1');
    expect(result[0].pairedFellowAnnotation?.id).toBe('fellow-1');
    expect(result[0].pairedFellowAnnotation?.fellowDisplayName).toBe('Hypatia of Alexandria');
  });

  it('preserves standalone fellow annotations that do not overlap with own notes', () => {
    const result = pairOverlappingAnnotations([ownAnn], [matchingFellow, standaloneFellow]);
    expect(result).toHaveLength(2);

    // Item 1: Unified
    expect(result[0].annotation.id).toBe('own-1');
    expect(result[0].pairedFellowAnnotation?.id).toBe('fellow-1');

    // Item 2: Standalone fellow
    expect(result[1].annotation.id).toBe('fellow-2');
    expect(result[1].pairedFellowAnnotation).toBeUndefined();
  });
});

describe('findCanonicalTextSpan & findAllCanonicalTextSpans (Non-Breaking Typography Resilience)', () => {
  it('matches legacy annotations containing ASCII -- dashes, _italic_ underscores, hard newlines, and straight quotes against reflowed text', () => {
    const reflowedPage =
      'Call me Ishmael. “Some years ago—never mind how long precisely—having very little money in my purse.”';
    const legacySavedQuote =
      '"Some years ago--never mind\nhow long _precisely_--having _very little_ money in my purse."';

    const span = findCanonicalTextSpan(reflowedPage, legacySavedQuote);
    expect(span).not.toBeNull();
    expect(reflowedPage.slice(span!.start, span!.end)).toBe(
      '“Some years ago—never mind how long precisely—having very little money in my purse.”'
    );

    const allSpans = findAllCanonicalTextSpans(reflowedPage, legacySavedQuote);
    expect(allSpans).toHaveLength(1);
    expect(allSpans[0]).toEqual(span);
  });

  it('highlights legacy annotations in computeAnnotationSpans and detects Fellow overlaps across -- and — differences', () => {
    const reflowedPage = 'Some years ago—never mind how long precisely—having little money.';
    const legacySelf: Annotation = {
      id: 'self-legacy',
      bookId: 1,
      chapterIndex: 1,
      chapterPage: 1,
      selectedText: 'years ago--never mind\nhow long _precisely_',
      color: 'yellow',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const newFellow: FellowAnnotation = {
      id: 'fellow-new',
      bookId: 1,
      chapterIndex: 1,
      chapterPage: 1,
      selectedText: 'never mind how long precisely—having little',
      color: 'amber',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      isFellow: true,
      fellowUsername: 'melville',
    };

    expect(areAnnotationsOverlapping(legacySelf, newFellow)).toBe(true);
    const spans = computeAnnotationSpans(reflowedPage, [legacySelf, newFellow]);
    expect(spans.length).toBeGreaterThanOrEqual(2);
    expect(spans.some((s) => s.selfAnnotation && s.fellowAnnotation)).toBe(true);

    const shared = computeSharedQuoteSegments(
      'Some years ago—never mind how long',
      'years ago--never mind'
    );
    expect(shared.isExact).toBe(false);
    expect(shared.overlapText).toBe('years ago—never mind');

    // Also cover full-span canonical equivalence and reverse containment in computeSharedQuoteSegments
    const fullCanonical = computeSharedQuoteSegments(
      'years ago—never mind',
      'years ago--never mind'
    );
    expect(fullCanonical).toEqual({ isExact: true, fullQuote: 'years ago—never mind' });

    const ownSubInFellow = computeSharedQuoteSegments(
      'years ago--never mind',
      'Some years ago—never mind how long'
    );
    expect(ownSubInFellow.isExact).toBe(false);
    expect(ownSubInFellow.fullQuote).toBe('Some years ago—never mind how long');

    const disjointShared = computeSharedQuoteSegments('Alpha Beta', 'Gamma Delta');
    expect(disjointShared).toEqual({ isExact: true, fullQuote: 'Alpha Beta' });

    // Case-insensitive canonical overlap check in areAnnotationsOverlapping
    expect(
      areAnnotationsOverlapping(
        { bookId: 1, chapterIndex: 1, selectedText: 'CALL ME ISHMAEL—SOME YEARS AGO' },
        { bookId: 1, chapterIndex: 1, selectedText: 'call me ishmael--some' }
      )
    ).toBe(true);
  });
});

describe('findMatchingOwnAnnotation', () => {
  const ownAnn: Annotation = {
    id: 'own-1',
    bookId: 84,
    chapterIndex: 2,
    chapterPage: 4,
    selectedText: 'It is a truth universally acknowledged',
    color: 'yellow',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  it('finds exact matching own annotation', () => {
    const fellow: FellowAnnotation = {
      id: 'fellow-1',
      bookId: 84,
      chapterIndex: 2,
      chapterPage: 4,
      selectedText: 'It is a truth universally acknowledged',
      color: 'amber',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      isFellow: true,
      fellowUsername: 'plato',
    };

    const match = findMatchingOwnAnnotation([ownAnn], fellow);
    expect(match?.id).toBe('own-1');
  });

  it('finds substring overlapping own annotation', () => {
    const fellow: FellowAnnotation = {
      id: 'fellow-1',
      bookId: 84,
      chapterIndex: 2,
      chapterPage: 4,
      selectedText: 'truth universally',
      color: 'amber',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      isFellow: true,
      fellowUsername: 'plato',
    };

    const match = findMatchingOwnAnnotation([ownAnn], fellow);
    expect(match?.id).toBe('own-1');
  });

  it('returns undefined when bookId or chapter differs', () => {
    const differentBook: FellowAnnotation = {
      id: 'fellow-diff',
      bookId: 99,
      chapterIndex: 2,
      chapterPage: 4,
      selectedText: 'It is a truth universally acknowledged',
      color: 'amber',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      isFellow: true,
      fellowUsername: 'plato',
    };

    expect(findMatchingOwnAnnotation([ownAnn], differentBook)).toBeUndefined();
  });
});

describe('filterAndPairAnnotationsBySource', () => {
  const ownAnn: Annotation = {
    id: 'own-1',
    bookId: 84,
    chapterIndex: 2,
    chapterPage: 4,
    selectedText: 'It is a truth universally acknowledged',
    color: 'yellow',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const overlappingFellow: FellowAnnotation = {
    id: 'fellow-1',
    bookId: 84,
    chapterIndex: 2,
    chapterPage: 4,
    selectedText: 'truth universally acknowledged',
    color: 'amber',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    isFellow: true,
    fellowUsername: 'hypatia',
  };

  const standaloneFellow: FellowAnnotation = {
    id: 'fellow-2',
    bookId: 84,
    chapterIndex: 3,
    chapterPage: 1,
    selectedText: 'Distinct fellow quote',
    color: 'amber',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    isFellow: true,
    fellowUsername: 'plato',
  };

  it('filters "mine" and attaches pairedFellowAnnotation when overlapping', () => {
    const res = filterAndPairAnnotationsBySource(
      [ownAnn],
      [overlappingFellow, standaloneFellow],
      'mine'
    );
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('own-1');
    expect(res[0].pairedFellowAnnotation?.id).toBe('fellow-1');
  });

  it('filters "fellows" and attaches matchingOwnAnnotation when overlapping', () => {
    const res = filterAndPairAnnotationsBySource(
      [ownAnn],
      [overlappingFellow, standaloneFellow],
      'fellows'
    );
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe('fellow-1');
    expect(res[0].matchingOwnAnnotation?.id).toBe('own-1');
    expect(res[1].id).toBe('fellow-2');
    expect(res[1].matchingOwnAnnotation).toBeUndefined();
  });

  it('pairs and deduplicates overlapping items under "all"', () => {
    const res = filterAndPairAnnotationsBySource(
      [ownAnn],
      [overlappingFellow, standaloneFellow],
      'all'
    );
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe('own-1');
    expect(res[0].pairedFellowAnnotation?.id).toBe('fellow-1');
    expect(res[1].id).toBe('fellow-2');
    expect(res[1].matchingOwnAnnotation).toBeUndefined();
  });

  it('matches boundary-straddling highlights split across virtual page breaks', () => {
    const straddlingHighlight: Annotation = {
      id: 'straddle-1',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText:
        'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.\n\nHowever little known the feelings or views of such a man may be on his first entering a neighbourhood',
      color: 'yellow',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const page1Text =
      'Opening intro sentence.\n\nIt is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.\n';
    const page2Text =
      '\nHowever little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families.';

    const spansPage1 = computeAnnotationSpans(page1Text, [straddlingHighlight]);
    expect(spansPage1).toHaveLength(1);
    expect(page1Text.slice(spansPage1[0].start, spansPage1[0].end)).toBe(
      'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.'
    );

    const spansPage2 = computeAnnotationSpans(page2Text, [straddlingHighlight]);
    expect(spansPage2).toHaveLength(1);
    expect(page2Text.slice(spansPage2[0].start, spansPage2[0].end)).toBe(
      'However little known the feelings or views of such a man may be on his first entering a neighbourhood'
    );
  });

  it('normalizes curly single quotes, padded needles, empty text guards, and symmetric quote overlap containment', () => {
    // Curly left/right single quotes match straight apostrophes via canonical map
    const textWithCurly = '‘Twas the sailor’s own tale—written neatly.';
    const curlySpan = findCanonicalTextSpan(textWithCurly, "'Twas the sailor's own tale--written");
    expect(curlySpan).toEqual({
      start: 0,
      end: 35,
    });
    expect(textWithCurly.slice(curlySpan!.start, curlySpan!.end)).toBe(
      '‘Twas the sailor’s own tale—written'
    );

    // Trimmed whitespace needle matches fast path when surrounded by whitespace in annotation
    const trimmedSpans = findAllCanonicalTextSpans(textWithCurly, '  sailor’s own  ');
    expect(trimmedSpans).toEqual([{ start: 10, end: 22 }]);
    expect(textWithCurly.slice(trimmedSpans[0].start, trimmedSpans[0].end)).toBe('sailor’s own');

    // Empty / whitespace-only needles or underline-only canonical strings safely return empty
    expect(findAllCanonicalTextSpans('', 'test')).toEqual([]);
    expect(findAllCanonicalTextSpans(textWithCurly, '   ')).toEqual([]);
    expect(findAllCanonicalTextSpans(textWithCurly, '___')).toEqual([]);

    // Empty selectedText annotations are ignored cleanly across both own and fellow collections
    const fellowEmpty: FellowAnnotation = {
      id: 'fellow-empty',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: '',
      color: 'mint',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      isFellow: true,
      fellowUsername: 'scholar',
    };
    const ownEmpty: Annotation = {
      id: 'own-empty',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: '',
      color: 'yellow',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    expect(computeAnnotationSpans(textWithCurly, [ownEmpty, fellowEmpty])).toEqual([]);

    // areAnnotationsOverlapping edge cases: empty string, underscore-only string, canonical dash match, and lowercase variance
    expect(
      areAnnotationsOverlapping(
        { bookId: 1, chapterIndex: 0, selectedText: '   ' },
        { bookId: 1, chapterIndex: 0, selectedText: 'word' }
      )
    ).toBe(false);
    expect(
      areAnnotationsOverlapping(
        { bookId: 1, chapterIndex: 0, selectedText: '_' },
        { bookId: 1, chapterIndex: 0, selectedText: 'different' }
      )
    ).toBe(false);
    expect(
      areAnnotationsOverlapping(
        { bookId: 1, chapterIndex: 0, selectedText: 'a golden age—truly' },
        { bookId: 1, chapterIndex: 0, selectedText: 'a golden age--truly' }
      )
    ).toBe(true);
    expect(
      areAnnotationsOverlapping(
        { bookId: 1, chapterIndex: 0, selectedText: 'A GOLDEN AGE' },
        { bookId: 1, chapterIndex: 0, selectedText: 'a golden age' }
      )
    ).toBe(true);

    // computeSharedQuoteSegments handles canonical-exact match (retaining ownText), surrounding fellow containment, and disjoint fallback
    expect(computeSharedQuoteSegments('Sailor’s own tale', "Sailor's own tale")).toEqual({
      isExact: true,
      fullQuote: 'Sailor’s own tale',
    });
    expect(computeSharedQuoteSegments('Sailor’s own tale', "Opening Sailor's own tale closing")).toEqual({
      isExact: false,
      fullQuote: "Opening Sailor's own tale closing",
      overlapText: "Sailor's own tale",
      beforeText: 'Opening ',
      afterText: ' closing',
    });
    expect(computeSharedQuoteSegments('Unrelated one', 'Unrelated two')).toEqual({
      isExact: true,
      fullQuote: 'Unrelated one',
    });
  });

  it('resolves initial offsets, snaps word boundaries, and expands abbreviation-safe sentence and paragraph spans', () => {
    const chapter =
      'Mr. Bennet was among the earliest of those who waited on Mr. Bingley. He had always intended to visit him.\n\nMrs. Bennet smiled—warmly indeed—while tea was served.';

    const initial = resolveInitialSelectionOffsets(chapter, 'earliest of those');
    expect(initial).not.toBeNull();
    expect(chapter.slice(initial!.start, initial!.end)).toBe('earliest of those');
    expect(initial!.occurrenceCount).toBe(1);

    // Repeating short snippet surfaces ambiguity count accurately
    expect(countSpanOccurrencesInText(chapter, 'Bennet')).toBe(2);

    // Mid-word offsets snap outward/inward cleanly without slicing words or keeping spaces
    expect(snapOffsetToWordBoundary(chapter, initial!.start + 3, 'start')).toBe(initial!.start);
    expect(snapOffsetToWordBoundary(chapter, initial!.end - 2, 'end')).toBe(initial!.end);
    const emDashStart = chapter.indexOf('warmly');
    const snappedAfterDash = snapOffsetToWordBoundary(chapter, emDashStart, 'start');
    expect(chapter.slice(snappedAfterDash, emDashStart + 6)).toBe('warmly');

    // Keyboard step nudges expand/shrink cleanly word-by-word without shrinking below 2 chars
    const expandedRight = stepSelectionBoundaryByWord(
      chapter,
      initial!.start,
      initial!.end,
      'end',
      1
    );
    expect(chapter.slice(expandedRight.start, expandedRight.end)).toBe('earliest of those who');

    const shrunkRight = stepSelectionBoundaryByWord(
      chapter,
      expandedRight.start,
      expandedRight.end,
      'end',
      -1
    );
    expect(chapter.slice(shrunkRight.start, shrunkRight.end)).toBe('earliest of those');

    // + Sentence respects Mr./Mrs. abbreviations without breaking mid-sentence, and second click appends next sentence
    const oneSentence = expandSpanToSentenceBounds(chapter, initial!.start, initial!.end);
    expect(chapter.slice(oneSentence.start, oneSentence.end)).toBe(
      'Mr. Bennet was among the earliest of those who waited on Mr. Bingley.'
    );

    const twoSentences = expandSpanToSentenceBounds(chapter, oneSentence.start, oneSentence.end);
    expect(chapter.slice(twoSentences.start, twoSentences.end)).toBe(
      'Mr. Bennet was among the earliest of those who waited on Mr. Bingley. He had always intended to visit him.'
    );

    // + Paragraph expands to trimmed paragraph break, then appends second paragraph on repeat click
    const oneParagraph = expandSpanToParagraphBounds(chapter, initial!.start, initial!.end);
    expect(chapter.slice(oneParagraph.start, oneParagraph.end)).toBe(
      'Mr. Bennet was among the earliest of those who waited on Mr. Bingley. He had always intended to visit him.'
    );

    const twoParagraphs = expandSpanToParagraphBounds(
      chapter,
      oneParagraph.start,
      oneParagraph.end
    );
    expect(chapter.slice(twoParagraphs.start, twoParagraphs.end)).toBe(chapter);

    // Step Start boundary left/right, respect e.g. abbreviations & ellipsis, and clamp minimum bounds
    const startExpandedLeft = stepSelectionBoundaryByWord(chapter, initial!.start, initial!.end, 'start', -1);
    expect(chapter.slice(startExpandedLeft.start, startExpandedLeft.end)).toBe('the earliest of those');
    const startShrunkRight = stepSelectionBoundaryByWord(
      chapter,
      startExpandedLeft.start,
      startExpandedLeft.end,
      'start',
      1
    );
    expect(chapter.slice(startShrunkRight.start, startShrunkRight.end)).toBe('earliest of those');

    const abbrevProse = 'Wait... Dr. J. Smith wrote (e.g. notes) "quoted here." Next line!';
    const abbrevSpan = resolveInitialSelectionOffsets(abbrevProse, 'quoted here');
    expect(abbrevSpan).not.toBeNull();
    const sent = expandSpanToSentenceBounds(abbrevProse, abbrevSpan!.start, abbrevSpan!.end);
    expect(abbrevProse.slice(sent.start, sent.end)).toBe(
      'Wait... Dr. J. Smith wrote (e.g. notes) "quoted here."'
    );

    // Guard short/empty inputs cleanly
    expect(resolveInitialSelectionOffsets('', 'none')).toBeNull();
    expect(countSpanOccurrencesInText('', 'none')).toBe(0);
    expect(snapOffsetToWordBoundary('', 0, 'start')).toBe(0);
    expect(stepSelectionBoundaryByWord('Hi there', 0, 2, 'end', -1)).toEqual({ start: 0, end: 2 });

    // + Paragraph handles space-padded blank lines (\n  \n) and clamps within maxLength instead of silent no-op
    const paddedChapter = 'First para sentence one.\n  \nSecond para sentence one. Second para sentence two.';
    const paddedSpan = resolveInitialSelectionOffsets(paddedChapter, 'First para');
    const paddedPara = expandSpanToParagraphBounds(
      paddedChapter,
      paddedSpan!.start,
      paddedSpan!.end
    );
    expect(paddedChapter.slice(paddedPara.start, paddedPara.end)).toBe('First para sentence one.');

    const longBlock = `${'Alpha word. '.repeat(20)}Target phrase here. ${'Omega word. '.repeat(20)}`;
    const targetSpan = resolveInitialSelectionOffsets(longBlock, 'Target phrase here.');
    const cappedPara = expandSpanToParagraphBounds(longBlock, targetSpan!.start, targetSpan!.end, 160);
    expect(cappedPara.end - cappedPara.start).toBeLessThanOrEqual(160);
    expect(cappedPara.start).toBeLessThanOrEqual(targetSpan!.start);
    expect(cappedPara.end).toBeGreaterThanOrEqual(targetSpan!.end);
    expect(longBlock.slice(cappedPara.start, cappedPara.end)).toContain('Target phrase here.');

    // priorityAnnotationId keeps expanded paragraph highlight visible even when earlier highlight shares paraStart
    const paraWithTwo = 'Opening phrase and continuing sentence to paragraph end.';
    const earlierSelf: Annotation = {
      id: 'earlier-self',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Opening phrase',
      color: 'yellow',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const expandedPriority: Annotation = {
      id: 'expanded-self',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: paraWithTwo,
      color: 'sky',
      createdAt: '2026-01-01T00:01:00Z',
      updatedAt: '2026-01-01T00:01:00Z',
    };
    const withoutPriority = computeAnnotationSpans(paraWithTwo, [earlierSelf, expandedPriority]);
    expect(withoutPriority[0].annotation.id).toBe('earlier-self');
    const withPriority = computeAnnotationSpans(paraWithTwo, [earlierSelf, expandedPriority], {
      priorityAnnotationId: 'expanded-self',
    });
    expect(withPriority).toHaveLength(1);
    expect(withPriority[0].annotation.id).toBe('expanded-self');
    expect(withPriority[0].end).toBe(paraWithTwo.length);
  });

  it('handles separator-heavy boundary snapping, clamping bounds, sentence chaining, and CRLF paragraphs', () => {
    // 1. snapOffsetToWordBoundary on punctuation/whitespace (forward scan + backward fallback)
    expect(snapOffsetToWordBoundary('hello   world', 5, 'start')).toBe(8);
    expect(snapOffsetToWordBoundary('hello   ', 5, 'start')).toBe(0);
    expect(snapOffsetToWordBoundary('alpha  beta', 6, 'end')).toBe(5);
    expect(snapOffsetToWordBoundary('   ', 1, 'end')).toBe(3);

    // 2. stepSelectionBoundaryByWord edge clamping and maxLength enforcement
    const sample = 'One two three four';
    expect(stepSelectionBoundaryByWord('', 0, 0, 'start', 1)).toEqual({ start: 0, end: 0 });
    expect(stepSelectionBoundaryByWord(sample, 0, 3, 'start', -1)).toEqual({ start: 0, end: 3 });
    expect(stepSelectionBoundaryByWord(sample, 4, 13, 'start', -1, 10)).toEqual({ start: 4, end: 13 });
    expect(stepSelectionBoundaryByWord(sample, 4, 7, 'start', 1)).toEqual({ start: 4, end: 7 });
    expect(stepSelectionBoundaryByWord(sample, 14, 18, 'end', 1)).toEqual({ start: 14, end: 18 });
    expect(stepSelectionBoundaryByWord(sample, 4, 13, 'end', 1, 12)).toEqual({ start: 4, end: 13 });

    // 3. Sentence chaining when selection already aligns with a complete sentence + closing quotes
    const chained = 'First "quoted sentence.”  Second sentence closes!\r\n\r\nThird paragraph.';
    const first = resolveInitialSelectionOffsets(chained, 'First "quoted sentence.”');
    expect(first).not.toBeNull();
    const expandedChain = expandSpanToSentenceBounds(chained, first!.start, first!.end);
    expect(chained.slice(expandedChain.start, expandedChain.end)).toBe(
      'First "quoted sentence.”  Second sentence closes!'
    );

    // 4. Empty text guard + CRLF paragraph breaks + maxLength trimming returning base on tiny clamp
    expect(expandSpanToSentenceBounds('', 0, 1)).toEqual({ start: 0, end: 1 });
    const third = resolveInitialSelectionOffsets(chained, 'Third');
    const crlfPara = expandSpanToParagraphBounds(chained, third!.start, third!.end);
    expect(chained.slice(crlfPara.start, crlfPara.end)).toBe('Third paragraph.');

    // 5. Trailing unpunctuated sentence trim + long sentence clamping across sentence/word boundaries
    const trailingNoPeriod = 'Hello brave world   ';
    const noPeriodExp = expandSpanToSentenceBounds(trailingNoPeriod, 0, 5);
    expect(trailingNoPeriod.slice(noPeriodExp.start, noPeriodExp.end)).toBe('Hello brave world');

    const longSentence = `${'leadword '.repeat(10)}Target core phrase here. ${'tailword '.repeat(25)}`;
    const core = resolveInitialSelectionOffsets(longSentence, 'Target core phrase here.');
    const clampedLongSent = expandSpanToSentenceBounds(longSentence, core!.start, core!.end, 85);
    expect(clampedLongSent.end - clampedLongSent.start).toBeLessThanOrEqual(85);
    expect(longSentence.slice(clampedLongSent.start, clampedLongSent.end)).toContain('Target core phrase');

    // Tiny maxLength forcing fallback back to base span when trimmed target exceeds budget cleanly
    const shrunkBudget = expandSpanToParagraphBounds(trailingNoPeriod, 6, 11, 2);
    expect(shrunkBudget).toEqual({ start: 6, end: 11 });
  });
});

describe('resolveReflowedChapterPage & monotonic Spoiler Shield helpers', () => {
  it('resolves exact reflowed page preferring preferredPage before falling back across virtual pages', () => {
    const pages = ['Opening prose page one.', 'Middle quote target appears here.', 'Closing epilogue.'];

    expect(resolveReflowedChapterPage(pages, 'Middle quote target', 2)).toBe(2);
    expect(resolveReflowedChapterPage(pages, 'Middle quote target', 1)).toBe(2);
    expect(resolveReflowedChapterPage(pages, 'Non-existent excerpt', 1)).toBeNull();
    expect(resolveReflowedChapterPage([], 'Any text')).toBeNull();
    expect(resolveReflowedChapterPage(pages, '   ')).toBeNull();
  });

  it('computes monotonic high-water Spoiler Shield boundary and gates fellow annotations strictly', () => {
    const monotonicBoundary = resolveSpoilerShieldBoundary({
      activeChapterIndex: 0,
      activeChapterPage: 1,
      furthestChapterIndex: 1,
      furthestChapterPage: 4,
    });
    expect(monotonicBoundary).toEqual({ chapterIndex: 1, chapterPage: 4 });

    const sameChapterBoundary = resolveSpoilerShieldBoundary({
      activeChapterIndex: 2,
      activeChapterPage: 2,
      furthestChapterIndex: 2,
      furthestChapterPage: 5,
    });
    expect(sameChapterBoundary).toEqual({ chapterIndex: 2, chapterPage: 5 });

    expect(
      isFellowAnnotationVisibleUnderShield(
        { chapterIndex: 0, chapterPage: 10 },
        monotonicBoundary,
        true
      )
    ).toBe(true);
    expect(
      isFellowAnnotationVisibleUnderShield(
        { chapterIndex: 1, chapterPage: 4 },
        monotonicBoundary,
        true
      )
    ).toBe(true);
    expect(
      isFellowAnnotationVisibleUnderShield(
        { chapterIndex: 1, chapterPage: 5 },
        monotonicBoundary,
        true
      )
    ).toBe(false);
    expect(
      isFellowAnnotationVisibleUnderShield(
        { chapterIndex: 3, chapterPage: 1 },
        monotonicBoundary,
        false
      )
    ).toBe(true);
  });
});

describe('resolveHighlightedSentenceSpan & splitSliceWithSpeechRange', () => {
  it('resolves wrapped canonical sentences and disambiguates duplicate sentences using preferredStartRatio', () => {
    const prose =
      'She knocked at the door.\nThen\n_whispered_--quietly into the hall.\nPause here.\nShe knocked at the door.';

    expect(resolveHighlightedSentenceSpan(prose, undefined)).toBeNull();
    expect(resolveHighlightedSentenceSpan(prose, 'Missing sentence.')).toBeNull();

    const wrappedMatch = resolveHighlightedSentenceSpan(
      prose,
      'Then whispered—quietly into the hall.'
    );
    expect(wrappedMatch).not.toBeNull();
    expect(prose.slice(wrappedMatch!.start, wrappedMatch!.end)).toBe(
      'Then\n_whispered_--quietly into the hall.'
    );

    const earlyDuplicate = resolveHighlightedSentenceSpan(prose, 'She knocked at the door.', {
      preferredStartRatio: 0.02,
    });
    expect(earlyDuplicate?.start).toBe(0);

    const lateDuplicate = resolveHighlightedSentenceSpan(prose, 'She knocked at the door.', {
      preferredStartRatio: 0.85,
    });
    expect(lateDuplicate?.start).toBe(prose.lastIndexOf('She knocked at the door.'));
  });

  it('partitions slices against active speech spans cleanly across non-overlapping, partial, and contained ranges', () => {
    const slice = 'alpha beta gamma';
    expect(splitSliceWithSpeechRange('', 10, { start: 10, end: 15 })).toEqual([]);
    expect(splitSliceWithSpeechRange(slice, 10, null)).toEqual([
      { text: slice, isSpeechHighlighted: false },
    ]);
    expect(splitSliceWithSpeechRange(slice, 10, { start: 30, end: 40 })).toEqual([
      { text: slice, isSpeechHighlighted: false },
    ]);

    expect(splitSliceWithSpeechRange(slice, 10, { start: 16, end: 20 })).toEqual([
      { text: 'alpha ', isSpeechHighlighted: false },
      { text: 'beta', isSpeechHighlighted: true },
      { text: ' gamma', isSpeechHighlighted: false },
    ]);

    expect(splitSliceWithSpeechRange(slice, 10, { start: 5, end: 15 })).toEqual([
      { text: 'alpha', isSpeechHighlighted: true },
      { text: ' beta gamma', isSpeechHighlighted: false },
    ]);
  });

  it('Batch C (SEC-L8): clearCanonicalIndexMapCache executes cleanly and subsequent canonical lookups remain accurate', () => {
    const first = findCanonicalTextSpan('Hello -- world', 'Hello — world');
    expect(first).toEqual({ start: 0, end: 14 });
    clearCanonicalIndexMapCache();
    const second = findCanonicalTextSpan('Hello -- world', 'Hello — world');
    expect(second).toEqual({ start: 0, end: 14 });
  });
});



