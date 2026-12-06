/**
 * @module src/lib/speech-utils
 * @scope Pure Web Speech API voice ranking (`getVoiceQualityScore`, `sortVoicesByQuality`, `resolveBestVoice`), sentence-span segmentation (`segmentTextIntoSentenceSpans`), and bookmark/scroll-aware Read Aloud start resolution (`resolveSpeechStartSentenceIndex`).
 * @invariant Never mutate the caller's `voices` array; prioritize voices passing language compatibility before engine quality tiers and honor `preferredVoiceURI` across compatible/sorted pools.
 * @invariant Segment raw prose into trimmed non-empty `SpeechSentenceSpan` records preserving canonical text + raw `{ start, end }` bounds, and resolve start indices deterministically in strict priority order (active silk bookmark -> scroll viewport offset -> page start `0`).
 * @rationale Deterministic voice scoring, raw offset preservation, and pure start-index resolution prevent robotic default narrators and keep Read Aloud anchored to bookmarks or visible lines without DOM coupling.
 * @adr ADR-018, ADR-054
 */

import { findAllCanonicalTextSpans } from './reader-annotator';

export interface SpeechSentenceSpan {
  text: string;
  start: number;
  end: number;
}

export interface ResolveSpeechStartParams {
  sentenceSpans: readonly SpeechSentenceSpan[];
  textToRead: string;
  bookmarkText?: string;
  bookmarkRow?: number;
  maxBookmarkRows?: number;
  viewportStartOffset?: number;
}

/**
 * Normalizes OS/WebView speech locale strings (e.g. Android "en_US" -> BCP-47 "en-US").
 */
export function normalizeSpeechLang(lang: string | null | undefined): string {
  if (!lang || typeof lang !== 'string') return '';
  return lang.trim().replace(/_/g, '-');
}

/**
 * Checks whether a SpeechSynthesisVoice is compatible with the target book language
 * by matching the primary ISO 639 language subtag (e.g. "en" matches "en", "en-US", "en_GB", "en-AU").
 */
export function isVoiceLanguageCompatible(
  voice: SpeechSynthesisVoice | null | undefined,
  targetLang: string | null | undefined
): boolean {
  if (!voice || !voice.lang) return false;
  const normalizedTarget = normalizeSpeechLang(targetLang || 'en').toLowerCase();
  const primaryTarget = normalizedTarget.split('-')[0];
  if (!primaryTarget) return true;

  const normalizedVoiceLang = normalizeSpeechLang(voice.lang).toLowerCase();
  const primaryVoiceLang = normalizedVoiceLang.split('-')[0];
  return primaryVoiceLang === primaryTarget;
}

/**
 * Determines if a voice is high-definition Natural / Neural / Enhanced / Cloud-Synthesized
 * across desktop and mobile/tablet browsers (inspecting both voice.name, voice.voiceURI, and localService).
 */
export function isNaturalVoice(voice: SpeechSynthesisVoice | null | undefined): boolean {
  if (!voice || !voice.name) return false;
  const combined = `${voice.name} ${voice.voiceURI || ''}`.toLowerCase();
  if (combined.includes('espeak') || combined.includes('desktop')) {
    return false;
  }
  return (
    combined.includes('natural') ||
    combined.includes('neural') ||
    combined.includes('online') ||
    combined.includes('enhanced') ||
    combined.includes('premium') ||
    combined.includes('siri') ||
    combined.includes('google') ||
    combined.includes('wavenet') ||
    combined.includes('network') ||
    voice.localService === false
  );
}

/**
 * Strips vendor brand prefixes from voice names for cleaner presentation
 */
export function cleanVoiceName(name: string): string {
  if (!name) return '';
  return name.replace(/(Microsoft|Google|Apple)\s*/gi, '').trim();
}

/**
 * Scores a voice based on quality indicators (Neural/Natural/Enhanced)
 * and language compatibility.
 */
export function getVoiceQualityScore(
  voice: SpeechSynthesisVoice | null | undefined,
  targetLang: string = 'en'
): number {
  if (!voice) return 0;
  let score = 0;
  const combined = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase();

  // Language match priority
  if (isVoiceLanguageCompatible(voice, targetLang)) {
    score += 100;
  }

  // Modern Neural / Natural engine prioritization
  if (combined.includes('natural') || combined.includes('online')) score += 50;
  if (combined.includes('neural') || combined.includes('wavenet')) score += 40;
  if (combined.includes('enhanced') || combined.includes('premium') || combined.includes('network')) {
    score += 30;
  }
  if (combined.includes('siri')) score += 25;
  if (combined.includes('google') || voice.localService === false) score += 20;

  // Demote legacy mechanical voices
  if (combined.includes('espeak') || combined.includes('desktop')) score -= 15;

  return score;
}

/**
 * Sorts voices descending by quality score and language compatibility.
 */
export function sortVoicesByQuality(
  voices: SpeechSynthesisVoice[],
  targetLang: string = 'en'
): SpeechSynthesisVoice[] {
  if (!voices || !Array.isArray(voices)) return [];
  return [...voices].sort(
    (a, b) => getVoiceQualityScore(b, targetLang) - getVoiceQualityScore(a, targetLang)
  );
}

/**
 * Resolves the optimal voice given a pool of available voices, an optional
 * preferred voice URI, and target language.
 */
export function resolveBestVoice(
  voices: SpeechSynthesisVoice[],
  preferredVoiceURI?: string | null,
  targetLang: string = 'en'
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const sorted = sortVoicesByQuality(voices, targetLang);
  const compatible = sorted.filter((v) => isVoiceLanguageCompatible(v, targetLang));
  const pool = compatible.length > 0 ? compatible : sorted;

  if (preferredVoiceURI) {
    const matched =
      pool.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI) ||
      sorted.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
    if (matched) return matched;
  }

  return pool[0] || null;
}

const SENTENCE_SPAN_REGEX = /[^.!?\n]+(?:[.!?]+["'”’»)]?|\n+|$)/g;

/**
 * Splits `rawText` into normalized spoken sentence strings paired with exact trimmed
 * `[start, end)` character bounds inside `rawText` (skipping blank and divider lines).
 */
export function segmentTextIntoSentenceSpans(rawText: string): SpeechSentenceSpan[] {
  if (!rawText || typeof rawText !== 'string') return [];

  const spans: SpeechSentenceSpan[] = [];
  const regex = new RegExp(SENTENCE_SPAN_REGEX.source, 'g');
  let match: RegExpExecArray | null = regex.exec(rawText);

  while (match !== null) {
    const rawSlice = match[0];
    if (rawSlice.length === 0) {
      regex.lastIndex += 1;
      match = regex.exec(rawText);
      continue;
    }

    const normalized = rawSlice.replace(/\s+/g, ' ').trim();
    if (normalized.length > 0 && !/^[\s\-_=*#~]+$/.test(normalized)) {
      const leadingWs = rawSlice.length - rawSlice.trimStart().length;
      const trailingWs = rawSlice.length - rawSlice.trimEnd().length;
      const start = match.index + leadingWs;
      const end = Math.max(start + 1, match.index + rawSlice.length - trailingWs);
      spans.push({ text: normalized, start, end });
    }

    match = regex.exec(rawText);
  }

  return spans;
}

/**
 * Resolves which spoken sentence index Read Aloud should start from on the active surface:
 * 1. Active silk bookmark (`bookmarkRow > 0`) matched canonically by `bookmarkText` (disambiguated by row ratio) or proportional `bookmarkRow / maxBookmarkRows` offset.
 * 2. Scroll viewport top offset (`viewportStartOffset > 0`).
 * 3. Start of the current page (`0`).
 */
export function resolveSpeechStartSentenceIndex({
  sentenceSpans,
  textToRead,
  bookmarkText,
  bookmarkRow,
  maxBookmarkRows,
  viewportStartOffset,
}: ResolveSpeechStartParams): number {
  if (sentenceSpans.length === 0) return 0;

  const findSentenceAtOffset = (offset: number): number => {
    const idx = sentenceSpans.findIndex((span) => span.end > offset);
    return idx !== -1 ? idx : sentenceSpans.length - 1;
  };

  if (bookmarkRow && bookmarkRow > 0) {
    const trimmedBookmark = bookmarkText?.trim();
    if (trimmedBookmark && textToRead) {
      const matches = findAllCanonicalTextSpans(textToRead, trimmedBookmark);
      if (matches.length > 0) {
        let bestMatch = matches[0];
        if (matches.length > 1) {
          const safeMaxRows = Math.max(
            1,
            maxBookmarkRows && maxBookmarkRows > 0 ? maxBookmarkRows : bookmarkRow
          );
          const targetRatio = Math.min(1, Math.max(0, bookmarkRow / safeMaxRows));
          const totalLen = Math.max(1, textToRead.length);
          let bestDist = Math.abs(bestMatch.start / totalLen - targetRatio);

          for (let i = 1; i < matches.length; i++) {
            const candidate = matches[i];
            const dist = Math.abs(candidate.start / totalLen - targetRatio);
            if (dist < bestDist) {
              bestMatch = candidate;
              bestDist = dist;
            }
          }
        }
        return findSentenceAtOffset(bestMatch.start);
      }
    }

    if (maxBookmarkRows && maxBookmarkRows > 0 && textToRead) {
      const ratio = Math.min(1, Math.max(0, (bookmarkRow - 1) / maxBookmarkRows));
      return findSentenceAtOffset(Math.floor(ratio * textToRead.length));
    }
  }

  if (viewportStartOffset !== undefined && viewportStartOffset > 0) {
    return findSentenceAtOffset(viewportStartOffset);
  }

  return 0;
}

