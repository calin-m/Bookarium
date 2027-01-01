/**
 * @module src/lib/dictionary-lookup
 * @scope Pure client+server classic English dictionary helpers (`CLASSIC_ARCHAIC_GLOSSARY`, `isEnglishBookLanguage`, `extractSingleLookupWord`, `resolveDictionaryShardPrefix`, `buildEnglishLemmaCandidates`, `resolveDefinitionFromShard`) supporting 2-letter private R2 Webster's 1913 shard lookups and archaic/inflected English stemming.
 * @invariant Contain zero React, DOM, network, or store imports; normalize single-word lookups strictly to ASCII/Unicode letter tokens (`2..40` chars); derive 1–2 lowercase ASCII shard prefixes matching `/^[a-z]{1,2}$/`; cap returned definitions cleanly to at most 3 entries per headword; and serve built-in `CLASSIC_ARCHAIC_GLOSSARY` offline or before full R2 shard upload.
 * @rationale Keeping extraction, prefix sharding, archaic stemming, and offline fallback pure lets the API route, React Query hook, popover UI, and unit tests share one deterministic lexical contract without external API keys.
 * @adr ADR-080, ADR-084, ADR-095
 */

export interface DictionaryShardEntry {
  pos?: string;
  defs: string[];
}

export type DictionaryShardMap = Record<string, DictionaryShardEntry>;

export interface DictionaryLookupResult {
  word: string;
  matchedLemma: string;
  pos?: string;
  defs: string[];
  source: 'websters-1913' | 'classic-glossary';
}

export const DICTIONARY_PREFIX_REGEX = /^[a-z]{1,2}$/;
const SINGLE_WORD_REGEX = /^[a-z](?:[a-z'’-]{0,38}[a-z])?$/i;

/**
 * Built-in compact glossary of classic/archaic literary terms for instant offline reading
 * and Day-1 fallback ahead of uploading full Webster's 1913 R2 shards.
 */
export const CLASSIC_ARCHAIC_GLOSSARY: Readonly<DictionaryShardMap> = Object.freeze({
  alack: { pos: 'interj.', defs: ['An exclamation expressive of sorrow or regret; alas.'] },
  anon: { pos: 'adv.', defs: ['Soon; in a short time; at another time.'] },
  arrant: { pos: 'adj.', defs: ['Notoriously bad; downright; thoroughgoing.'] },
  behest: { pos: 'n.', defs: ['A command, mandate, or earnest bidding.'] },
  beseech: { pos: 'v.', defs: ['To entreat or implore earnestly; to beg of.'] },
  betide: { pos: 'v.', defs: ['To happen to; to befall.'] },
  blithe: { pos: 'adj.', defs: ['Joyous, glad, cheerful, or lighthearted.'] },
  chide: { pos: 'v.', defs: ['To rebuke, scold, or reprove gently or sharply.'] },
  countenance: { pos: 'n.', defs: ['Appearance or expression of the face; moral support or favor.'] },
  doughty: { pos: 'adj.', defs: ['Marked by fearless resolution; valiant and stouthearted.'] },
  ere: { pos: 'prep.', defs: ['Before (in time); sooner than.'] },
  erstwhile: { pos: 'adv.', defs: ['Formerly; in time past; previously.'] },
  fain: { pos: 'adv.', defs: ['Gladly; willingly; by preference.'] },
  feign: { pos: 'v.', defs: ['To pretend, invent, or make a false show of.'] },
  forsooth: { pos: 'adv.', defs: ['In truth; indeed (often used ironically).'] },
  gainsay: { pos: 'v.', defs: ['To contradict, deny, or oppose.'] },
  haply: { pos: 'adv.', defs: ['By chance; perhaps; perchance.'] },
  hearken: { pos: 'v.', defs: ['To listen attentively; to give heed.'] },
  hence: { pos: 'adv.', defs: ['From this place or time; therefore; as a consequence.'] },
  hither: { pos: 'adv.', defs: ['To or toward this place.'] },
  impecunious: { pos: 'adj.', defs: ['Having little or no money; perpetually penniless.'] },
  lugubrious: { pos: 'adj.', defs: ['Mournful, dismal, or sorrowful in excess.'] },
  methinks: { pos: 'v.', defs: ['It seems to me (archaic impersonal construction).'] },
  morrow: { pos: 'n.', defs: ['The morning; the day following a given day.'] },
  naught: { pos: 'n.', defs: ['Nothing; zero; of no value or consequence.'] },
  perchance: { pos: 'adv.', defs: ['By chance; perhaps; possibly.'] },
  pernicious: { pos: 'adj.', defs: ['Highly injurious, destructive, or fatal in effect.'] },
  perspicacity: { pos: 'n.', defs: ['Acuteness of sight or discernment; keen mental insight.'] },
  quoth: { pos: 'v.', defs: ['Said; spoke (archaic past tense used only before its subject).'] },
  salubrious: { pos: 'adj.', defs: ['Favorable to or promoting health; wholesome.'] },
  sanguine: { pos: 'adj.', defs: ['Cheerfully optimistic and confident; ruddy in complexion.'] },
  sooth: { pos: 'n.', defs: ['Truth; reality; fact.'] },
  tarry: { pos: 'v.', defs: ['To stay behind, delay, or linger in expectation.'] },
  thence: { pos: 'adv.', defs: ['From that place or time; therefore.'] },
  thither: { pos: 'adv.', defs: ['To or toward that place; yonder.'] },
  umbrage: { pos: 'n.', defs: ['Offense, resentment, or a sense of slight; shade or shadow.'] },
  verily: { pos: 'adv.', defs: ['In truth; certainly; assuredly.'] },
  visage: { pos: 'n.', defs: ['The face, countenance, or outward appearance of a person.'] },
  wherefore: { pos: 'adv.', defs: ['For what reason; why; because of which.'] },
  wont: { pos: 'adj.', defs: ['Accustomed; in the habit of doing something.'] },
  yonder: { pos: 'adv.', defs: ['At or in that distant place within sight.'] },
});

/**
 * Returns true when a book's BCP-47 language tag represents English (or is unspecified).
 */
export function isEnglishBookLanguage(lang?: string | null): boolean {
  if (!lang || !lang.trim()) return true;
  const normalized = lang.trim().toLowerCase();
  return normalized === 'en' || normalized.startsWith('en-') || normalized.startsWith('en_');
}

/**
 * Normalizes a reader text selection to a single ASCII English lookup word,
 * returning `null` for multi-word phrases, numbers, or overly short/long selections.
 */
export function extractSingleLookupWord(rawSelection: string | null | undefined): string | null {
  if (typeof rawSelection !== 'string') return null;
  const trimmed = rawSelection
    .trim()
    .replace(/^[\s"'“”‘’()[\]{},.;:!?—–-]+/, '')
    .replace(/[\s"'“”‘’()[\]{},.;:!?—–-]+$/, '');
  if (!trimmed || /\s/.test(trimmed)) return null;
  const normalized = trimmed.replace(/[’]/g, "'");
  if (!SINGLE_WORD_REGEX.test(normalized)) return null;
  const withoutPossessive = normalized.replace(/'s$/i, '').toLowerCase();
  if (withoutPossessive.length < 2 || withoutPossessive.length > 40) return null;
  if (!/^[a-z](?:[a-z'-]*[a-z])?$/.test(withoutPossessive)) return null;
  return withoutPossessive;
}

/**
 * Returns the 1–2 letter lowercase ASCII shard prefix for a normalized word (`dict/en/<prefix>.json.gz`).
 */
export function resolveDictionaryShardPrefix(word: string | null | undefined): string | null {
  if (typeof word !== 'string') return null;
  const letters = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return null;
  const prefix = letters.slice(0, 2);
  return DICTIONARY_PREFIX_REGEX.test(prefix) ? prefix : null;
}

/**
 * Generates deterministic exact, archaic (`-eth`/`-est`), and inflected English lemma candidates.
 */
export function buildEnglishLemmaCandidates(word: string): string[] {
  const clean = word.trim().toLowerCase().replace(/[’]/g, "'").replace(/'s$/, '');
  if (!clean) return [];

  const candidates: string[] = [];
  const add = (candidate: string) => {
    if (candidate.length >= 2 && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  };

  add(clean);

  // Strip archaic Early Modern English verb endings (-eth / -est)
  if (clean.endsWith('eth') && clean.length > 4) {
    const stem = clean.slice(0, -3);
    add(stem);
    add(`${stem}e`);
  }
  if (clean.endsWith('est') && clean.length > 4) {
    const stem = clean.slice(0, -3);
    add(stem);
    add(`${stem}e`);
    if (stem.endsWith('i')) add(`${stem.slice(0, -1)}y`);
  }

  // Standard plurals / 3rd-person singular (-ies, -es, -s)
  if (clean.endsWith('ies') && clean.length > 4) {
    add(`${clean.slice(0, -3)}y`);
  } else if (clean.endsWith('es') && clean.length > 3) {
    add(clean.slice(0, -2));
    add(clean.slice(0, -1));
  } else if (clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 3) {
    add(clean.slice(0, -1));
  }

  // Past tense / participles (-ied, -ed)
  if (clean.endsWith('ied') && clean.length > 4) {
    add(`${clean.slice(0, -3)}y`);
  } else if (clean.endsWith('ed') && clean.length > 3) {
    const stem = clean.slice(0, -2);
    add(stem);
    add(`${stem}e`);
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1));
    }
  }

  // Progressive (-ing)
  if (clean.endsWith('ing') && clean.length > 4) {
    const stem = clean.slice(0, -3);
    add(stem);
    add(`${stem}e`);
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1));
    }
  }

  // Adverbs (-ily, -ly)
  if (clean.endsWith('ily') && clean.length > 4) {
    add(`${clean.slice(0, -3)}y`);
  } else if (clean.endsWith('ly') && clean.length > 3) {
    add(clean.slice(0, -2));
  }

  // Comparatives (-ier, -er)
  if (clean.endsWith('ier') && clean.length > 4) {
    add(`${clean.slice(0, -3)}y`);
  } else if (clean.endsWith('er') && clean.length > 3) {
    const stem = clean.slice(0, -2);
    add(stem);
    add(`${stem}e`);
  }

  return candidates;
}

/**
 * Resolves a single word against an optional fetched R2 shard, falling back to `CLASSIC_ARCHAIC_GLOSSARY`.
 */
export function resolveDefinitionFromShard(
  rawWord: string,
  shard?: DictionaryShardMap | null
): DictionaryLookupResult | null {
  const word = extractSingleLookupWord(rawWord) ?? rawWord.trim().toLowerCase();
  if (!word) return null;

  const candidates = buildEnglishLemmaCandidates(word);

  if (shard && typeof shard === 'object') {
    for (const candidate of candidates) {
      const entry = Object.prototype.hasOwnProperty.call(shard, candidate) ? shard[candidate] : undefined;
      if (entry && Array.isArray(entry.defs) && entry.defs.length > 0) {
        return {
          word,
          matchedLemma: candidate,
          pos: entry.pos,
          defs: entry.defs.slice(0, 3),
          source: 'websters-1913',
        };
      }
    }
  }

  for (const candidate of candidates) {
    const fallback = Object.prototype.hasOwnProperty.call(CLASSIC_ARCHAIC_GLOSSARY, candidate)
      ? CLASSIC_ARCHAIC_GLOSSARY[candidate]
      : undefined;
    if (fallback && fallback.defs.length > 0) {
      return {
        word,
        matchedLemma: candidate,
        pos: fallback.pos,
        defs: fallback.defs.slice(0, 3),
        source: 'classic-glossary',
      };
    }
  }

  return null;
}
