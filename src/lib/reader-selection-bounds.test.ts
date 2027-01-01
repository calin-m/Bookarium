import { describe, it, expect } from 'vitest';
import {
  MIN_ADJUSTED_SELECTION_LENGTH,
  MAX_ADJUSTED_SELECTION_LENGTH,
  snapOffsetToWordBoundary,
  stepSelectionBoundaryByWord,
  expandSpanToSentenceBounds,
  expandSpanToParagraphBounds,
} from './reader-selection-bounds';

describe('reader-selection-bounds', () => {
  it('exposes canonical selection length limits', () => {
    expect(MIN_ADJUSTED_SELECTION_LENGTH).toBe(2);
    expect(MAX_ADJUSTED_SELECTION_LENGTH).toBe(5000);
  });

  describe('snapOffsetToWordBoundary', () => {
    it('snaps start and end offsets to whole-word boundaries across spaces and em-dashes', () => {
      const text = 'Call me Ishmael—some years ago.';
      expect(snapOffsetToWordBoundary('', 0, 'start')).toBe(0);
      expect(snapOffsetToWordBoundary(text, 9, 'start')).toBe(8);
      expect(snapOffsetToWordBoundary(text, 10, 'end')).toBe(15);
      expect(snapOffsetToWordBoundary(text, 7, 'start')).toBe(8);
      expect(snapOffsetToWordBoundary(text, 7, 'end')).toBe(7);
      expect(text.slice(snapOffsetToWordBoundary(text, 17, 'start'), snapOffsetToWordBoundary(text, 18, 'end'))).toBe(
        'some'
      );
    });

    it('handles trailing and leading whitespace safely', () => {
      const text = '   alpha beta   ';
      expect(snapOffsetToWordBoundary(text, 0, 'start')).toBe(3);
      expect(snapOffsetToWordBoundary(text, 15, 'start')).toBe(9);
      expect(snapOffsetToWordBoundary(text, 0, 'end')).toBe(8);
    });
  });

  describe('stepSelectionBoundaryByWord', () => {
    const text = 'It was the best of times, it was the worst.';

    it('steps start and end boundaries left and right by one word', () => {
      const baseStart = text.indexOf('best');
      const baseEnd = baseStart + 'best'.length;

      const expandLeft = stepSelectionBoundaryByWord(text, baseStart, baseEnd, 'start', -1);
      expect(text.slice(expandLeft.start, expandLeft.end)).toBe('the best');

      const expandRight = stepSelectionBoundaryByWord(text, baseStart, baseEnd, 'end', 1);
      expect(text.slice(expandRight.start, expandRight.end)).toBe('best of');

      const shrinkLeft = stepSelectionBoundaryByWord(
        text,
        expandLeft.start,
        expandLeft.end,
        'start',
        1
      );
      expect(text.slice(shrinkLeft.start, shrinkLeft.end)).toBe('best');

      const shrinkRight = stepSelectionBoundaryByWord(
        text,
        expandRight.start,
        expandRight.end,
        'end',
        -1
      );
      expect(text.slice(shrinkRight.start, shrinkRight.end)).toBe('best');
    });

    it('enforces maxLength and refuses stepping past document edges', () => {
      expect(stepSelectionBoundaryByWord('', 0, 0, 'start', -1)).toEqual({ start: 0, end: 0 });
      expect(stepSelectionBoundaryByWord(text, 0, 6, 'start', -1)).toEqual({ start: 0, end: 6 });
      expect(stepSelectionBoundaryByWord(text, 0, text.length, 'end', 1)).toEqual({
        start: 0,
        end: text.length,
      });

      const capped = stepSelectionBoundaryByWord(text, 11, 15, 'end', 1, 5);
      expect(capped).toEqual({ start: 11, end: 15 });
    });
  });

  describe('expandSpanToSentenceBounds', () => {
    it('respects literary abbreviations, initials, ellipses, and closing quote wrappers', () => {
      const text = 'Dr. J. Smith said, "Wait... is it really Mr. Darcy?" Yes, indeed. Next line.';
      const probe = text.indexOf('really');
      const firstExpand = expandSpanToSentenceBounds(text, probe, probe + 6);
      expect(text.slice(firstExpand.start, firstExpand.end)).toBe(
        'Dr. J. Smith said, "Wait... is it really Mr. Darcy?"'
      );

      const secondExpand = expandSpanToSentenceBounds(text, firstExpand.start, firstExpand.end);
      expect(text.slice(secondExpand.start, secondExpand.end)).toBe(
        'Dr. J. Smith said, "Wait... is it really Mr. Darcy?" Yes, indeed.'
      );
    });

    it('clamps oversized sentence expansions cleanly to maxLength', () => {
      const text = 'First sentence here. A very long second clause word word word word word word.';
      const start = text.indexOf('second');
      const expanded = expandSpanToSentenceBounds(text, start, start + 6, 25);
      expect(expanded.end - expanded.start).toBeLessThanOrEqual(25);
      expect(expanded.start).toBeLessThanOrEqual(start);
      expect(expanded.end).toBeGreaterThanOrEqual(start + 6);
    });
  });

  describe('expandSpanToParagraphBounds', () => {
    it('expands to paragraph breaks and appends the next paragraph on repeat trigger', () => {
      const text = 'First paragraph line one.\nSecond line.\n \nSecond paragraph text.\n\nThird.';
      const probe = text.indexOf('line one');
      const first = expandSpanToParagraphBounds(text, probe, probe + 4);
      expect(text.slice(first.start, first.end)).toBe('First paragraph line one.\nSecond line.');

      const second = expandSpanToParagraphBounds(text, first.start, first.end);
      expect(text.slice(second.start, second.end)).toBe(
        'First paragraph line one.\nSecond line.\n \nSecond paragraph text.'
      );
    });

    it('returns original bounds on empty text', () => {
      expect(expandSpanToParagraphBounds('', 0, 0)).toEqual({ start: 0, end: 0 });
    });

    it('steps start boundary backward/forward and clamps single-word & short selections cleanly', () => {
      const sample = 'Alpha beta gamma delta epsilon.';
      // Step start backward and forward
      const expandedStart = stepSelectionBoundaryByWord(sample, sample.indexOf('gamma'), sample.indexOf('delta') + 5, 'start', -1);
      expect(sample.slice(expandedStart.start, expandedStart.end)).toContain('beta');

      const shrunkStart = stepSelectionBoundaryByWord(sample, sample.indexOf('beta'), sample.indexOf('delta') + 5, 'start', 1);
      expect(sample.slice(shrunkStart.start, shrunkStart.end)).toContain('gamma');

      // Step end backward
      const shrunkEnd = stepSelectionBoundaryByWord(sample, sample.indexOf('Alpha'), sample.indexOf('delta') + 5, 'end', -1);
      expect(sample.slice(shrunkEnd.start, shrunkEnd.end)).toContain('gamma');

      // Sentence bounds on empty text and single paragraph with no breaks
      expect(expandSpanToSentenceBounds('', 0, 0)).toEqual({ start: 0, end: 0 });
      const single = 'Just one continuous phrase without any terminal mark';
      const sent = expandSpanToSentenceBounds(single, 5, 8);
      expect(sent.start).toBe(0);
      expect(sent.end).toBe(single.length);
    });
  });
});
