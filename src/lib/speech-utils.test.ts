import { describe, it, expect } from 'vitest';
import {
  isNaturalVoice,
  cleanVoiceName,
  normalizeSpeechLang,
  isVoiceLanguageCompatible,
  getVoiceQualityScore,
  sortVoicesByQuality,
  resolveBestVoice,
  selectBestLocalFallbackVoice,
  MAX_SPEECH_UTTERANCE_CHARS,
  segmentTextIntoSentenceSpans,
  resolveSpeechStartSentenceIndex,
} from './speech-utils';

describe('speech-utils', () => {
  describe('normalizeSpeechLang', () => {
    it('normalizes Android underscore locales to BCP-47 hyphenated tags', () => {
      expect(normalizeSpeechLang('en_US')).toBe('en-US');
      expect(normalizeSpeechLang('en_GB')).toBe('en-GB');
      expect(normalizeSpeechLang(' fr_FR ')).toBe('fr-FR');
      expect(normalizeSpeechLang(null)).toBe('');
      expect(normalizeSpeechLang(undefined)).toBe('');
    });
  });

  describe('isVoiceLanguageCompatible', () => {
    it('matches regional dialects of the target book language while rejecting unrelated languages', () => {
      expect(
        isVoiceLanguageCompatible({ lang: 'en-US' } as SpeechSynthesisVoice, 'en')
      ).toBe(true);
      expect(
        isVoiceLanguageCompatible({ lang: 'en_GB' } as SpeechSynthesisVoice, 'en-US')
      ).toBe(true);
      expect(
        isVoiceLanguageCompatible({ lang: 'en-AU' } as SpeechSynthesisVoice, 'en')
      ).toBe(true);
      expect(
        isVoiceLanguageCompatible({ lang: 'fr-FR' } as SpeechSynthesisVoice, 'en')
      ).toBe(false);
      expect(
        isVoiceLanguageCompatible({ lang: 'eo' } as SpeechSynthesisVoice, 'en')
      ).toBe(false);
      expect(isVoiceLanguageCompatible(null, 'en')).toBe(false);
    });
  });

  describe('isNaturalVoice', () => {
    it('returns true for high-definition neural, natural, voiceURI network/wavenet, and cloud voices', () => {
      expect(isNaturalVoice({ name: 'Microsoft Jenny Natural (Online)' } as any)).toBe(true);
      expect(isNaturalVoice({ name: 'Google US English' } as any)).toBe(true);
      expect(isNaturalVoice({ name: 'Apple Siri Voice 2' } as any)).toBe(true);
      expect(isNaturalVoice({ name: 'Samantha Enhanced' } as any)).toBe(true);
      expect(isNaturalVoice({ name: 'Neural Voice Engine' } as any)).toBe(true);
      expect(isNaturalVoice({ name: 'Aria Premium' } as any)).toBe(true);
      expect(
        isNaturalVoice({
          name: 'English (United States)',
          voiceURI: 'en-us-x-sfg-network',
          localService: true,
        } as any)
      ).toBe(true);
      expect(
        isNaturalVoice({
          name: 'English (United Kingdom)',
          voiceURI: 'en-gb-wavenet-a',
          localService: false,
        } as any)
      ).toBe(true);
    });

    it('returns false for standard mechanical or missing voice names', () => {
      expect(
        isNaturalVoice({ name: 'Microsoft David Desktop', localService: true } as any)
      ).toBe(false);
      expect(isNaturalVoice({ name: 'espeak-ng', localService: false } as any)).toBe(false);
      expect(isNaturalVoice({ name: 'Samantha', localService: true } as any)).toBe(false);
      expect(isNaturalVoice(null)).toBe(false);
      expect(isNaturalVoice(undefined)).toBe(false);
      expect(isNaturalVoice({} as any)).toBe(false);
    });
  });

  describe('cleanVoiceName', () => {
    it('removes vendor brand prefixes and trims whitespace', () => {
      expect(cleanVoiceName('Microsoft David Desktop')).toBe('David Desktop');
      expect(cleanVoiceName('Google UK English Female')).toBe('UK English Female');
      expect(cleanVoiceName('Apple Samantha')).toBe('Samantha');
      expect(cleanVoiceName('Natural Reader')).toBe('Natural Reader');
      expect(cleanVoiceName('')).toBe('');
    });
  });

  describe('getVoiceQualityScore', () => {
    it('awards highest points to natural/neural voices compatible with language and demotes mechanical', () => {
      const jenny = {
        name: 'Microsoft Jenny Natural (Online)',
        voiceURI: 'Microsoft Jenny Natural (Online)',
        lang: 'en-US',
      } as SpeechSynthesisVoice;
      const david = {
        name: 'Microsoft David Desktop',
        voiceURI: 'Microsoft David Desktop',
        lang: 'en-US',
      } as SpeechSynthesisVoice;
      const frenchVoice = {
        name: 'French Natural',
        voiceURI: 'fr-natural',
        lang: 'fr-FR',
      } as SpeechSynthesisVoice;

      expect(getVoiceQualityScore(jenny, 'en')).toBeGreaterThan(getVoiceQualityScore(david, 'en'));
      expect(getVoiceQualityScore(jenny, 'en')).toBeGreaterThan(getVoiceQualityScore(frenchVoice, 'en'));
      expect(getVoiceQualityScore(null, 'en')).toBe(0);
    });
  });

  describe('sortVoicesByQuality and resolveBestVoice', () => {
    const david = {
      name: 'Microsoft David Desktop',
      voiceURI: 'david-desktop',
      lang: 'en-US',
    } as SpeechSynthesisVoice;
    const jenny = {
      name: 'Microsoft Jenny Natural (Online)',
      voiceURI: 'jenny-natural',
      lang: 'en-US',
    } as SpeechSynthesisVoice;
    const standardGuy = {
      name: 'Standard Guy',
      voiceURI: 'standard-guy',
      lang: 'en-US',
    } as SpeechSynthesisVoice;
    const french = {
      name: 'Hortense Natural',
      voiceURI: 'fr-hortense',
      lang: 'fr-FR',
    } as SpeechSynthesisVoice;

    it('sorts voices prioritizing natural and language-matched voices first', () => {
      const sorted = sortVoicesByQuality([david, french, jenny, standardGuy], 'en');
      expect(sorted[0].voiceURI).toBe('jenny-natural');
      expect(sorted[1].voiceURI).toBe('standard-guy');
      expect(sortVoicesByQuality([] as any)).toEqual([]);
    });

    it('resolves best voice prioritizing preferredVoiceURI if compatible or defaulting to top ranked', () => {
      const bestAuto = resolveBestVoice([david, jenny, standardGuy], null, 'en');
      expect(bestAuto?.voiceURI).toBe('jenny-natural');

      const bestExplicit = resolveBestVoice([david, jenny, standardGuy], 'standard-guy', 'en');
      expect(bestExplicit?.voiceURI).toBe('standard-guy');

      expect(resolveBestVoice([])).toBeNull();
    });
  });

  describe('segmentTextIntoSentenceSpans & resolveSpeechStartSentenceIndex', () => {
    it('segments prose into normalized spoken sentences paired with exact raw start/end bounds', () => {
      const raw = '  First sentence   wraps cleanly.  \n---\nSecond sentence here!\n';
      const spans = segmentTextIntoSentenceSpans(raw);
      expect(spans).toHaveLength(2);
      expect(spans[0].text).toBe('First sentence wraps cleanly.');
      expect(raw.slice(spans[0].start, spans[0].end)).toBe('First sentence   wraps cleanly.');
      expect(spans[1].text).toBe('Second sentence here!');
      expect(raw.slice(spans[1].start, spans[1].end)).toBe('Second sentence here!');

      // Preserves existing newline-split segmentation parity
      const multiline = 'Heading line\nBody sentence.';
      expect(segmentTextIntoSentenceSpans(multiline).map((s) => s.text)).toEqual([
        'Heading line',
        'Body sentence.',
      ]);
      expect(segmentTextIntoSentenceSpans('')).toEqual([]);
    });

    it('prioritizes active silk bookmarks (with duplicate row-ratio disambiguation), then scroll offset, then page start', () => {
      const text =
        'Echoing bell. Middle passage waits patiently. Echoing bell. Final quiet line.';
      const spans = segmentTextIntoSentenceSpans(text);
      expect(spans).toHaveLength(4);

      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: [],
          textToRead: text,
        })
      ).toBe(0);

      // Duplicate bookmark text near top vs bottom disambiguates accurately
      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: spans,
          textToRead: text,
          bookmarkText: 'Echoing bell.',
          bookmarkRow: 1,
          maxBookmarkRows: 10,
        })
      ).toBe(0);

      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: spans,
          textToRead: text,
          bookmarkText: 'Echoing bell.',
          bookmarkRow: 7,
          maxBookmarkRows: 10,
        })
      ).toBe(2);

      // Proportional row fallback when bookmarkText is omitted
      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: spans,
          textToRead: text,
          bookmarkRow: 7,
          maxBookmarkRows: 10,
        })
      ).toBe(2);

      // Scroll viewport offset fallback when no bookmark applies
      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: spans,
          textToRead: text,
          viewportStartOffset: spans[1].start + 2,
        })
      ).toBe(1);

      // Offset beyond final sentence clamps safely to final sentence
      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: spans,
          textToRead: text,
          viewportStartOffset: text.length + 50,
        })
      ).toBe(3);

      // Paginated page without bookmark starts at sentence 0
      expect(
        resolveSpeechStartSentenceIndex({
          sentenceSpans: spans,
          textToRead: text,
          bookmarkRow: 0,
          viewportStartOffset: 0,
        })
      ).toBe(0);
    });

    it('sub-splits oversized Victorian sentences beyond MAX_SPEECH_UTTERANCE_CHARS while preserving exact raw bounds and ranks local voices offline', () => {
      const clauseA =
        'It was in the autumn of the year when the ancient bells across the valley rang slowly through the heavy mist';
      const clauseB =
        'yet every traveler paused beside the stone bridge to listen until the distant echo faded along the quiet river bank';
      const clauseC =
        'and only when the lantern flickered behind the inn window did anyone dare resume the long road home';
      const longSentence = `${clauseA}; ${clauseB}, ${clauseC}.`;
      expect(longSentence.length).toBeGreaterThan(MAX_SPEECH_UTTERANCE_CHARS);

      const spans = segmentTextIntoSentenceSpans(longSentence);
      expect(spans.length).toBeGreaterThanOrEqual(2);
      for (const span of spans) {
        expect(span.text.length).toBeLessThanOrEqual(MAX_SPEECH_UTTERANCE_CHARS);
        expect(longSentence.slice(span.start, span.end).replace(/\s+/g, ' ').trim()).toBe(span.text);
      }

      const cloudVoice = {
        name: 'Microsoft Jenny Natural (Online)',
        lang: 'en-US',
        localService: false,
        voiceURI: 'cloud-jenny',
      } as SpeechSynthesisVoice;
      const localVoice = {
        name: 'Microsoft David Desktop',
        lang: 'en-US',
        localService: true,
        voiceURI: 'local-david',
      } as SpeechSynthesisVoice;

      expect(getVoiceQualityScore(localVoice, 'en', { isOffline: true })).toBeGreaterThan(
        getVoiceQualityScore(cloudVoice, 'en', { isOffline: true })
      );
      expect(resolveBestVoice([cloudVoice, localVoice], 'cloud-jenny', 'en', { isOffline: true })?.voiceURI).toBe(
        'local-david'
      );
      expect(selectBestLocalFallbackVoice([cloudVoice, localVoice], 'en', 'cloud-jenny')?.voiceURI).toBe(
        'local-david'
      );
    });

    it('covers edge guards for voice lang, sorting, preferred voice URI, and hard-cut mega-token splitting', () => {
      // Null / missing lang / non-array inputs
      expect(isVoiceLanguageCompatible(null, 'en')).toBe(false);
      expect(isVoiceLanguageCompatible({ name: 'NoLang', lang: '' } as SpeechSynthesisVoice, 'en')).toBe(false);
      expect(isVoiceLanguageCompatible({ name: 'Any', lang: 'en-US' } as SpeechSynthesisVoice, '')).toBe(true);
      expect(isNaturalVoice(null)).toBe(false);
      expect(cleanVoiceName('')).toBe('');
      expect(getVoiceQualityScore(null)).toBe(0);
      expect(sortVoicesByQuality(null as unknown as SpeechSynthesisVoice[])).toEqual([]);
      expect(resolveBestVoice([])).toBeNull();
      expect(selectBestLocalFallbackVoice([])).toBeNull();

      // Offline pool containing only cloud voices still falls back to preferred voiceURI
      const cloudA = { name: 'Cloud A', lang: 'fr-FR', localService: false, voiceURI: 'c-a' } as SpeechSynthesisVoice;
      const cloudB = { name: 'Cloud B', lang: 'fr-FR', localService: false, voiceURI: 'c-b' } as SpeechSynthesisVoice;
      expect(resolveBestVoice([cloudA, cloudB], 'c-b', 'fr', { isOffline: true })?.voiceURI).toBe('c-b');
      expect(selectBestLocalFallbackVoice([cloudA, cloudB], 'fr')).toBeNull();

      // Unbroken mega-token without punctuation or spaces triggers hard-cut branch cleanly
      const megaToken = 'x'.repeat(MAX_SPEECH_UTTERANCE_CHARS + 50);
      const splitMega = segmentTextIntoSentenceSpans(megaToken);
      expect(splitMega.length).toBeGreaterThanOrEqual(2);
      expect(splitMega[0].text.length).toBe(MAX_SPEECH_UTTERANCE_CHARS);

      // Word-boundary split when no punctuation exists
      const wordSpaced = Array.from({ length: 60 }, () => 'alpha').join(' ');
      const splitWords = segmentTextIntoSentenceSpans(wordSpaced);
      expect(splitWords.length).toBeGreaterThanOrEqual(2);
      expect(segmentTextIntoSentenceSpans('')).toEqual([]);
      expect(segmentTextIntoSentenceSpans('---***===')).toEqual([]);
    });
  });
});

