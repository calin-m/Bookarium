import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  collectContentTextSegments,
  measureCharRect,
  findBestTextMatch,
  extractRowTextFromElement,
  resolveTextRowSpanInElement,
  buildSourceToDomOffsetMap,
  resolveTextOffsetFromClientPoint,
  stepDomOffsetByRow,
  measureSelectionEndpointRects,
  resolveFirstVisibleSourceOffset,
} from './reader-bookmark-geometry';

describe('reader-bookmark-geometry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('collectContentTextSegments', () => {
    it('collects contiguous text segments while excluding fellow scholar highlight badges', () => {
      const root = document.createElement('div');
      const p1 = document.createElement('span');
      p1.textContent = 'Call me Ishmael. ';
      const mark = document.createElement('mark');
      mark.appendChild(document.createTextNode('Some years ago'));
      const badge = document.createElement('sup');
      badge.setAttribute('data-testid', 'fellow-highlight-badge');
      badge.textContent = '@melville';
      mark.appendChild(badge);
      root.appendChild(p1);
      root.appendChild(mark);

      const segments = collectContentTextSegments(root);
      expect(segments).toHaveLength(2);
      expect(segments[0].start).toBe(0);
      expect(segments[0].end).toBe(17);
      expect(segments[1].start).toBe(17);
      expect(segments[1].end).toBe(31);
    });
  });

  describe('findBestTextMatch', () => {
    it('returns null when needle or haystack is empty or needle is not found', () => {
      expect(findBestTextMatch('', 'needle', 0.5)).toBeNull();
      expect(findBestTextMatch('haystack', '   ', 0.5)).toBeNull();
      expect(findBestTextMatch('haystack', 'missing', 0.5)).toBeNull();
    });

    it('selects the occurrence closest to targetRatio when needle appears multiple times', () => {
      const text = 'Alpha Beta Gamma. Middle text here. Alpha Beta Gamma.';
      const early = findBestTextMatch(text, 'Alpha Beta Gamma', 0.05);
      expect(early).toEqual({ start: 0, end: 16 });

      const late = findBestTextMatch(text, 'Alpha Beta Gamma', 0.9);
      expect(late).toEqual({ start: 36, end: 52 });
    });
  });

  describe('measureCharRect, extractRowTextFromElement, and resolveTextRowSpanInElement', () => {
    it('extracts row text and resolves row spans using range bounding rects', () => {
      const root = document.createElement('div');
      const text = 'First row content here. Second row content here. Third row content here.';
      root.textContent = text;

      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const offset = this.startOffset;
        const row = offset < 24 ? 1 : offset < 49 ? 2 : 3;
        return {
          top: row * 28,
          bottom: row * 28 + 20,
          left: 0,
          right: 100,
          width: 100,
          height: 20,
          x: 0,
          y: row * 28,
          toJSON: () => ({}),
        } as DOMRect;
      });

      const segments = collectContentTextSegments(root);
      const rect = measureCharRect(segments, 30);
      expect(rect?.top).toBe(56);
      expect(measureCharRect(segments, 999)).toBeNull();

      const computeRow = (clientY: number) => Math.floor(clientY / 28);
      const row2Text = extractRowTextFromElement(root, text, 2, computeRow);
      expect(row2Text).toBe('Second row content here.');

      const span = resolveTextRowSpanInElement(
        root,
        text,
        'Second row content here.',
        2,
        10,
        computeRow
      );
      expect(span).toEqual({ startRow: 2, endRow: 2 });
    });

    it('returns undefined or null gracefully when targetRow <= 0 or range measurement is empty', () => {
      const root = document.createElement('div');
      root.textContent = 'Sample line';
      const computeRow = () => 1;

      expect(extractRowTextFromElement(root, 'Sample line', 0, computeRow)).toBeUndefined();
      expect(extractRowTextFromElement(null, 'Sample line', 1, computeRow)).toBeUndefined();
      expect(resolveTextRowSpanInElement(null, 'Sample line', 'Sample', 1, 5, computeRow)).toBeNull();
    });

    it('disambiguates duplicate phrases on the same page by picking the occurrence closest to fallbackRow', () => {
      const root = document.createElement('div');
      const text = 'Yes, indeed. Middle paragraph filler text here. Yes, indeed.';
      root.textContent = text;

      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const offset = this.startOffset;
        const row = offset < 15 ? 2 : offset < 45 ? 5 : 9;
        return {
          top: row * 28,
          bottom: row * 28 + 20,
          left: 0,
          right: 100,
          width: 100,
          height: 20,
          x: 0,
          y: row * 28,
          toJSON: () => ({}),
        } as DOMRect;
      });

      const computeRow = (clientY: number) => Math.floor(clientY / 28);

      // When fallbackRow is near row 2, selects the first occurrence at row 2
      expect(
        resolveTextRowSpanInElement(root, text, 'Yes, indeed.', 3, 12, computeRow)
      ).toEqual({ startRow: 2, endRow: 2 });

      // When fallbackRow is near row 9, selects the second occurrence at row 9
      expect(
        resolveTextRowSpanInElement(root, text, 'Yes, indeed.', 8, 12, computeRow)
      ).toEqual({ startRow: 9, endRow: 9 });
    });

    it('resolves legacy bookmark_text containing -- dashes and _italic_ wrappers against reflowed content', () => {
      const root = document.createElement('div');
      const reflowedText =
        'Opening line. Some years ago—never mind how long precisely—having little money.';
      root.textContent = reflowedText;

      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const offset = this.startOffset;
        const row = offset >= 14 ? 4 : 1;
        return {
          top: row * 28,
          bottom: row * 28 + 20,
          left: 0,
          right: 100,
          width: 100,
          height: 20,
          x: 0,
          y: row * 28,
          toJSON: () => ({}),
        } as DOMRect;
      });

      const computeRow = (clientY: number) => Math.floor(clientY / 28);
      expect(
        resolveTextRowSpanInElement(
          root,
          reflowedText,
          'Some years ago--never mind how long _precisely_',
          3,
          10,
          computeRow
        )
      ).toEqual({ startRow: 4, endRow: 4 });
    });

    it('falls back to nearest row slice in extractRowTextFromElement when targetRow falls in an inter-line gap', () => {
      const root = document.createElement('div');
      const text = 'Row one text. Row three text.';
      root.textContent = text;

      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const offset = this.startOffset;
        const row = offset < 14 ? 1 : 3;
        return {
          top: row * 28,
          bottom: row * 28 + 20,
          left: 0,
          right: 100,
          width: 100,
          height: 20,
          x: 0,
          y: row * 28,
          toJSON: () => ({}),
        } as DOMRect;
      });

      const computeRow = (clientY: number) => Math.floor(clientY / 28);
      // Row 2 has no exact match (firstIdx falls on row 3, lastIdx falls on row 1 -> firstIdx > lastIdx)
      const fallback = extractRowTextFromElement(root, text, 2, computeRow);
      expect(fallback).toBe('Row three text.');

      // Zero-dimension rect returns null from measureCharRect
      Range.prototype.getBoundingClientRect = vi.fn(
        () =>
          ({
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            width: 0,
            height: 0,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          }) as DOMRect
      );
      expect(measureCharRect(collectContentTextSegments(root), 0)).toBeNull();
    });

    it('hits exact 0-hit source-to-DOM whitespace/mismatch alignment, null-rect binary search abort, and rightward neighbor fallback', () => {
      const root = document.createElement('div');
      // DOM has extra space and a changed character vs. sourceText (hits L306-313)
      root.textContent = 'abc  xef';
      const segs = collectContentTextSegments(root);
      const map = buildSourceToDomOffsetMap('abc def', segs);
      expect(map.domTotalChars).toBe(8);
      expect(map.sourceToDom[0]).toBe(0);

      // Binary search returns undefined when midpoint rect is null (hits L146, L161)
      let callCount = 0;
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        callCount += 1;
        // First probe (index 0) returns valid rect; subsequent probes return zero rect
        if (callCount <= 1) {
          return { top: 20, bottom: 40, left: 0, right: 10, width: 10, height: 20, x: 0, y: 20, toJSON: () => ({}) } as DOMRect;
        }
        return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      });
      expect(
        extractRowTextFromElement(root, 'abc  xef', 2, (y) => Math.floor(y / 28))
      ).toBeUndefined();

      // Rightward neighbor fallback inside measureNearestCharRect (hits L342)
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        if (this.startOffset === 0) {
          return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
        }
        return { top: 28, bottom: 48, left: 10, right: 20, width: 10, height: 20, x: 10, y: 28, toJSON: () => ({}) } as DOMRect;
      });
      expect(
        extractRowTextFromElement(root, 'abc  xef', 1, (y) => Math.floor(y / 28))
      ).toBeDefined();
    });

    it('resolves row-snapped DOM client points, steps vertically by row, and aligns source-to-DOM endpoint rects around fellow badges', () => {
      const root = document.createElement('div');
      const row1Text = 'Alpha beta gamma ';
      const row2Text = 'delta epsilon zeta.';
      const mark = document.createElement('mark');
      mark.appendChild(document.createTextNode(row1Text));
      const badge = document.createElement('sup');
      badge.setAttribute('data-testid', 'fellow-highlight-badge');
      badge.textContent = '@austen';
      mark.appendChild(badge);
      root.appendChild(mark);
      root.appendChild(document.createTextNode(row2Text));

      const sourceText = `${row1Text}${row2Text}`;
      const segments = collectContentTextSegments(root);
      const offsetMap = buildSourceToDomOffsetMap(sourceText, segments);
      expect(offsetMap.sourceToDom).toBeInstanceOf(Int32Array);
      expect(offsetMap.domToSource).toBeInstanceOf(Int32Array);
      expect(offsetMap.sourceToDom[0]).toBe(0);
      expect(offsetMap.sourceToDom[sourceText.length - 1]).toBe(sourceText.length - 1);

      const splitIdx = row1Text.length;
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const nodeIdx = segments.findIndex((s) => s.node === this.startContainer);
        const globalOffset = (segments[nodeIdx]?.start ?? 0) + this.startOffset;
        const isRow2 = globalOffset >= splitIdx;
        const col = isRow2 ? globalOffset - splitIdx : globalOffset;
        const left = 20 + col * 10;
        const top = isRow2 ? 56 : 20;
        return {
          top,
          bottom: top + 20,
          left,
          right: left + 9,
          width: 9,
          height: 20,
          x: left,
          y: top,
          toJSON: () => ({}),
        } as DOMRect;
      });

      // Dragging vertically onto row 2 around X=85 (inside margin/inter-line space) snaps cleanly to row 2
      const hitRow2 = resolveTextOffsetFromClientPoint(root, 85, 65);
      expect(hitRow2).not.toBeNull();
      expect(hitRow2!).toBeGreaterThanOrEqual(splitIdx);

      // Stepping vertically from row 2 col 0 up to row 1 lands on row 1
      const steppedUp = stepDomOffsetByRow(root, splitIdx, -1, 24);
      expect(steppedUp).not.toBeNull();
      expect(steppedUp!).toBeLessThan(splitIdx);

      // Endpoint rect measurement skips trailing whitespace and excludes @austen badge
      const startOffset = sourceText.indexOf('beta');
      const endOffset = sourceText.indexOf('delta') + 'delta'.length;
      const rects = measureSelectionEndpointRects(root, sourceText, startOffset, endOffset);
      expect(rects).not.toBeNull();
      expect(rects!.startRect.top).toBe(20);
      expect(rects!.endRect.top).toBe(56);

      // Stepping downward from row 1 lands on row 2
      const steppedDown = stepDomOffsetByRow(root, 6, 1, 24);
      expect(steppedDown).not.toBeNull();
      expect(steppedDown!).toBeGreaterThanOrEqual(splitIdx);

      // Whitespace normalization fallback aligns stripped paragraph breaks cleanly
      const sourceWithGap = 'First para.\n\nSecond para.';
      const domEl = document.createElement('div');
      domEl.appendChild(document.createTextNode('First para.Second para.'));
      const gapMap = buildSourceToDomOffsetMap(sourceWithGap, collectContentTextSegments(domEl));
      expect(gapMap.sourceToDom[sourceWithGap.indexOf('Second')]).toBe(11);
      expect(gapMap.domToSource[11]).toBe(sourceWithGap.indexOf('Second'));

      // caretPositionFromPoint fast-path returns directly matched text offset
      const docWithCaret = document as Document & {
        caretPositionFromPoint?: (x: number, y: number) => CaretPosition | null;
      };
      const originalCaret = docWithCaret.caretPositionFromPoint;
      docWithCaret.caretPositionFromPoint = vi.fn(() => ({
        offsetNode: segments[0].node,
        offset: 6,
        getClientRect: () =>
          ({
            top: 20,
            bottom: 40,
            left: 80,
            right: 89,
            width: 9,
            height: 20,
            x: 80,
            y: 20,
            toJSON: () => ({}),
          }) as DOMRect,
      }));
      try {
        expect(resolveTextOffsetFromClientPoint(root, 84, 28)).toBe(6);
      } finally {
        docWithCaret.caretPositionFromPoint = originalCaret;
      }

      // Clamping on top row (-1) and bottom row (+1), null container guards, and empty/whitespace endpoints
      expect(stepDomOffsetByRow(null, 0, 1)).toBeNull();
      expect(stepDomOffsetByRow(root, 2, -1)).toBe(2);
      expect(stepDomOffsetByRow(root, splitIdx + 2, 1)).toBe(splitIdx + 2);

      const paddedEndpoint = measureSelectionEndpointRects(
        root,
        `  ${sourceText}  `,
        0,
        sourceText.length + 4
      );
      expect(paddedEndpoint).not.toBeNull();
      expect(paddedEndpoint!.startRect.top).toBe(20);
      expect(paddedEndpoint!.endRect.top).toBe(56);
      expect(measureSelectionEndpointRects(null, sourceText, 0, 4)).toBeNull();

      // When only character 0 is non-zero (partial rect availability), fallback hits nearest measurable char
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const nodeIdx = segments.findIndex((s) => s.node === this.startContainer);
        const globalOffset = (segments[nodeIdx]?.start ?? 0) + this.startOffset;
        if (globalOffset === 0 || globalOffset === 2) {
          return {
            top: 30,
            bottom: 50,
            left: 20 + globalOffset * 10,
            right: 29 + globalOffset * 10,
            width: 9,
            height: 20,
            x: 20 + globalOffset * 10,
            y: 30,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      });
      expect(resolveTextOffsetFromClientPoint(root, 500, 900)).toBe(0);
      const sparseRects = measureSelectionEndpointRects(root, sourceText, 1, 3);
      expect(sparseRects).not.toBeNull();
      expect(sparseRects!.startRect.left).toBe(40);

      // Empty container guards and falling through out-of-bounds caretPositionFromPoint results
      const emptyEl = document.createElement('div');
      expect(resolveTextOffsetFromClientPoint(null, 10, 10)).toBeNull();
      expect(resolveTextOffsetFromClientPoint(emptyEl, 10, 10)).toBeNull();
      expect(stepDomOffsetByRow(emptyEl, 0, 1)).toBeNull();
      expect(measureSelectionEndpointRects(emptyEl, 'abc', 0, 2)).toBeNull();

      const docWithMismatchCaret = document as Document & {
        caretPositionFromPoint?: (x: number, y: number) => CaretPosition | null;
      };
      const origCaret = docWithMismatchCaret.caretPositionFromPoint;
      docWithMismatchCaret.caretPositionFromPoint = vi.fn(() => ({
        offsetNode: document.createTextNode('unrelated node'),
        offset: 0,
        getClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
      }));
      try {
        expect(resolveTextOffsetFromClientPoint(root, 24, 40)).toBe(0);
      } finally {
        docWithMismatchCaret.caretPositionFromPoint = origCaret;
      }
    });
  });

  describe('resolveFirstVisibleSourceOffset', () => {
    it('returns 0 near scroll top, maps geometric visible lines, and falls back proportionally without layout rects', () => {
      const mainEl = document.createElement('main');
      const contentEl = document.createElement('div');
      const sourceText = 'Opening line zero. Middle visible line one. Closing line two.';
      contentEl.textContent = sourceText;
      mainEl.appendChild(contentEl);

      expect(resolveFirstVisibleSourceOffset(null, contentEl, sourceText)).toBe(0);
      Object.defineProperty(mainEl, 'scrollTop', { value: 25, configurable: true });
      expect(resolveFirstVisibleSourceOffset(mainEl, contentEl, sourceText)).toBe(0);

      // Proportional fallback in layoutless JSDOM (getBoundingClientRect -> all zeros)
      Object.defineProperty(mainEl, 'scrollTop', { value: 400, configurable: true });
      Object.defineProperty(mainEl, 'scrollHeight', { value: 1000, configurable: true });
      expect(resolveFirstVisibleSourceOffset(mainEl, contentEl, sourceText)).toBe(
        Math.floor(0.4 * sourceText.length)
      );

      // Geometric DOM resolution when container and glyph rects are populated
      Object.defineProperty(mainEl, 'getBoundingClientRect', {
        value: () => ({
          top: 0,
          bottom: 700,
          left: 0,
          right: 600,
          width: 600,
          height: 700,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }),
        configurable: true,
      });
      Object.defineProperty(contentEl, 'getBoundingClientRect', {
        value: () => ({
          top: 0,
          bottom: 900,
          left: 20,
          right: 580,
          width: 560,
          height: 900,
          x: 20,
          y: 0,
          toJSON: () => ({}),
        }),
        configurable: true,
      });
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        const offset = this.startOffset;
        const midLine = sourceText.indexOf('Middle visible');
        const endLine = sourceText.indexOf('Closing');
        const top = offset < midLine ? 20 : offset < endLine ? 88 : 160;
        return {
          top,
          bottom: top + 20,
          left: 36 + offset,
          right: 45 + offset,
          width: 9,
          height: 20,
          x: 36 + offset,
          y: top,
          toJSON: () => ({}),
        } as DOMRect;
      });

      const resolved = resolveFirstVisibleSourceOffset(mainEl, contentEl, sourceText);
      expect(resolved).toBe(sourceText.indexOf('Middle visible'));
    });

    it('handles empty segments, out-of-range offsets, and throwing Range.getBoundingClientRect gracefully', () => {
      const empty = document.createElement('div');
      expect(collectContentTextSegments(empty)).toEqual([]);
      expect(measureCharRect([], 0)).toBeNull();
      expect(extractRowTextFromElement(null, 'text', 1, () => 1)).toBeUndefined();

      const node = document.createElement('div');
      node.textContent = 'abc';
      const segs = collectContentTextSegments(node);
      expect(measureCharRect(segs, 99)).toBeNull();

      Range.prototype.getBoundingClientRect = vi.fn(() => {
        throw new Error('layout unavailable');
      });
      expect(measureCharRect(segs, 0)).toBeNull();
    });

    it('covers missing TreeWalker/createRange guards, empty row span, whitespace row slice, leftward neighbor fallback, and caretRangeFromPoint', () => {
      const root = document.createElement('div');
      root.textContent = '   ';
      const empty = document.createElement('div');

      // L212: empty element returns null for resolveTextRowSpanInElement
      expect(
        resolveTextRowSpanInElement(empty, 'Sample', 'Sample', 1, 5, () => 1)
      ).toBeNull();

      // L191: whitespace-only row text returns undefined from extractRowTextFromElement
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        return {
          top: 28,
          bottom: 48,
          left: this.startOffset * 8,
          right: this.startOffset * 8 + 8,
          width: 8,
          height: 20,
          x: this.startOffset * 8,
          y: 28,
          toJSON: () => ({}),
        } as DOMRect;
      });
      expect(extractRowTextFromElement(root, '   ', 1, (y) => Math.floor(y / 28))).toBeUndefined();

      // L346: measureNearestCharRect falls back leftward when last char rect is null
      const neighborRoot = document.createElement('div');
      neighborRoot.textContent = 'ab';
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        if (this.startOffset === 1) {
          return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
        }
        return { top: 28, bottom: 48, left: 0, right: 10, width: 10, height: 20, x: 0, y: 28, toJSON: () => ({}) } as DOMRect;
      });
      expect(
        resolveTextRowSpanInElement(neighborRoot, 'ab', 'b', 1, 5, (y) => Math.floor(y / 28))
      ).toEqual({ startRow: 1, endRow: 1 });

      // L161: second binary search returns undefined when a probe flips to null mid-search
      const multiRoot = document.createElement('div');
      multiRoot.textContent = 'abcdef';
      let probeCalls = 0;
      Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
        probeCalls += 1;
        // First call (getCharRow(0)) and first binary search pass (<= 4 calls) succeed;
        // second binary search pass returns null rects for all probe radii.
        if (probeCalls <= 4) {
          return { top: 28, bottom: 48, left: 0, right: 10, width: 10, height: 20, x: 0, y: 28, toJSON: () => ({}) } as DOMRect;
        }
        return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      });
      expect(
        extractRowTextFromElement(multiRoot, 'abcdef', 1, (y) => Math.floor(y / 28))
      ).toBeUndefined();

      // L442-443: resolveTextOffsetFromClientPoint uses caretRangeFromPoint when caretPositionFromPoint is absent
      const segRoot = document.createElement('div');
      segRoot.textContent = 'Hello world';
      const segs = collectContentTextSegments(segRoot);
      Range.prototype.getBoundingClientRect = vi.fn(
        () => ({ top: 20, bottom: 40, left: 10, right: 20, width: 10, height: 20, x: 10, y: 20, toJSON: () => ({}) }) as DOMRect
      );
      const docCaret = document as Document & {
        caretPositionFromPoint?: (x: number, y: number) => CaretPosition | null;
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
      };
      const origPos = Object.getOwnPropertyDescriptor(docCaret, 'caretPositionFromPoint');
      const origRange = Object.getOwnPropertyDescriptor(docCaret, 'caretRangeFromPoint');
      Object.defineProperty(docCaret, 'caretPositionFromPoint', { value: undefined, configurable: true });
      Object.defineProperty(docCaret, 'caretRangeFromPoint', {
        value: vi.fn(() => {
          const r = document.createRange();
          r.setStart(segs[0].node, 3);
          r.setEnd(segs[0].node, 3);
          return r;
        }),
        configurable: true,
      });
      try {
        expect(resolveTextOffsetFromClientPoint(segRoot, 14, 28)).toBe(3);
      } finally {
        if (origPos) {
          Object.defineProperty(docCaret, 'caretPositionFromPoint', origPos);
        } else {
          delete (docCaret as { caretPositionFromPoint?: unknown }).caretPositionFromPoint;
        }
        if (origRange) {
          Object.defineProperty(docCaret, 'caretRangeFromPoint', origRange);
        } else {
          delete (docCaret as { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
        }
      }

      // L24 & L61: missing createTreeWalker / createRange return [] and null safely
      const origWalker = Object.getOwnPropertyDescriptor(document, 'createTreeWalker');
      const origCreateRange = Object.getOwnPropertyDescriptor(document, 'createRange');
      Object.defineProperty(document, 'createTreeWalker', { value: undefined, configurable: true });
      Object.defineProperty(document, 'createRange', { value: undefined, configurable: true });
      try {
        expect(collectContentTextSegments(segRoot)).toEqual([]);
        expect(measureCharRect(segs, 0)).toBeNull();
      } finally {
        if (origWalker) {
          Object.defineProperty(document, 'createTreeWalker', origWalker);
        } else {
          delete (document as Partial<Document>).createTreeWalker;
        }
        if (origCreateRange) {
          Object.defineProperty(document, 'createRange', origCreateRange);
        } else {
          delete (document as Partial<Document>).createRange;
        }
      }
    });
  });
});
