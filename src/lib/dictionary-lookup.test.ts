import { describe, it, expect } from 'vitest';
import {
  isEnglishBookLanguage,
  extractSingleLookupWord,
  resolveDictionaryShardPrefix,
  buildEnglishLemmaCandidates,
  resolveDefinitionFromShard,
} from './dictionary-lookup';

describe('dictionary-lookup', () => {
  it('gates English vs non-English book languages accurately', () => {
    expect(isEnglishBookLanguage(undefined)).toBe(true);
    expect(isEnglishBookLanguage('')).toBe(true);
    expect(isEnglishBookLanguage('en')).toBe(true);
    expect(isEnglishBookLanguage('en-GB')).toBe(true);
    expect(isEnglishBookLanguage('fr')).toBe(false);
    expect(isEnglishBookLanguage('de')).toBe(false);
  });

  it('extracts single words cleanly and rejects multi-word phrases, numbers, or punctuation', () => {
    expect(extractSingleLookupWord('  “Countenance,”  ')).toBe('countenance');
    expect(extractSingleLookupWord("Darcy’s")).toBe('darcy');
    expect(extractSingleLookupWord('well-known')).toBe('well-known');
    expect(extractSingleLookupWord('two words')).toBeNull();
    expect(extractSingleLookupWord('1813')).toBeNull();
    expect(extractSingleLookupWord('a')).toBeNull();
    expect(extractSingleLookupWord('')).toBeNull();
  });

  it('derives 1–2 letter shard prefixes and archaic/inflected English lemma candidates', () => {
    expect(resolveDictionaryShardPrefix('Countenance')).toBe('co');
    expect(resolveDictionaryShardPrefix('123')).toBeNull();
    expect(resolveDictionaryShardPrefix(null)).toBeNull();
    expect(extractSingleLookupWord(null)).toBeNull();

    expect(buildEnglishLemmaCandidates('')).toEqual([]);
    expect(buildEnglishLemmaCandidates('maketh')).toEqual(expect.arrayContaining(['maketh', 'mak', 'make']));
    expect(buildEnglishLemmaCandidates('walkest')).toEqual(expect.arrayContaining(['walkest', 'walk', 'walke']));
    expect(buildEnglishLemmaCandidates('criest')).toEqual(expect.arrayContaining(['criest', 'cry']));
    expect(buildEnglishLemmaCandidates('running')).toEqual(expect.arrayContaining(['running', 'runn', 'run']));
    expect(buildEnglishLemmaCandidates('cities')).toEqual(expect.arrayContaining(['cities', 'city']));
    expect(buildEnglishLemmaCandidates('boxes')).toEqual(expect.arrayContaining(['boxes', 'box', 'boxe']));
    expect(buildEnglishLemmaCandidates('books')).toEqual(expect.arrayContaining(['books', 'book']));
    expect(buildEnglishLemmaCandidates('happily')).toEqual(expect.arrayContaining(['happily', 'happy']));
    expect(buildEnglishLemmaCandidates('swiftly')).toEqual(expect.arrayContaining(['swiftly', 'swift']));
    expect(buildEnglishLemmaCandidates('tarried')).toEqual(expect.arrayContaining(['tarried', 'tarry']));
    expect(buildEnglishLemmaCandidates('stopped')).toEqual(expect.arrayContaining(['stopped', 'stopp', 'stop']));
    expect(buildEnglishLemmaCandidates('happier')).toEqual(expect.arrayContaining(['happier', 'happy']));
    expect(buildEnglishLemmaCandidates('braver')).toEqual(expect.arrayContaining(['braver', 'brav', 'brave']));
    expect(buildEnglishLemmaCandidates('pass')).toEqual(['pass']);
  });

  it('resolves definitions from R2 shard ahead of CLASSIC_ARCHAIC_GLOSSARY and falls back cleanly', () => {
    const shard = {
      countenance: {
        pos: 'n.',
        defs: ['Expression of the face.', 'Moral support.', 'Composure.', 'Truncated 4th def.'],
      },
      make: {
        pos: 'v.',
        defs: ['To form or bring into existence.'],
      },
    };

    expect(resolveDefinitionFromShard('   ', shard)).toBeNull();

    const exact = resolveDefinitionFromShard('Countenance', shard);
    expect(exact).toMatchObject({
      word: 'countenance',
      matchedLemma: 'countenance',
      pos: 'n.',
      source: 'websters-1913',
    });
    expect(exact?.defs).toHaveLength(3);

    const archaic = resolveDefinitionFromShard('maketh', shard);
    expect(archaic).toMatchObject({
      word: 'maketh',
      matchedLemma: 'make',
      source: 'websters-1913',
    });

    const fallback = resolveDefinitionFromShard('perchance', null);
    expect(fallback).toMatchObject({
      word: 'perchance',
      matchedLemma: 'perchance',
      source: 'classic-glossary',
    });

    expect(resolveDefinitionFromShard('xyznonexistent', shard)).toBeNull();
  });
});
