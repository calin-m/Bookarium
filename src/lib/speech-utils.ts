/**
 * @module src/lib/speech-utils
 * @scope Pure Web Speech API voice ranking (`getVoiceQualityScore`, `sortVoicesByQuality`, `resolveBestVoice`, `selectBestLocalFallbackVoice`), clause-safe sentence-span segmentation (`MAX_SPEECH_UTTERANCE_CHARS`, `segmentTextIntoSentenceSpans`), and bookmark/scroll-aware Read Aloud start resolution (`resolveSpeechStartSentenceIndex`).
 * @invariant Never mutate the caller's `voices` array; prioritize voices passing language compatibility before engine quality tiers, demote `localService === false` cloud voices whenever offline, and honor `preferredVoiceURI` across compatible/sorted pools.
 * @invariant Segment raw prose into trimmed non-empty `SpeechSentenceSpan` records preserving canonical text + raw `{ start, end }` bounds, sub-splitting utterances exceeding `MAX_SPEECH_UTTERANCE_CHARS` (`240`) along natural clause boundaries to avoid Chromium's ~15s silent cutoff, and resolve start indices deterministically in strict priority order (active silk bookmark -> scroll viewport offset -> page start `0`).
 * @rationale Deterministic voice scoring, raw offset preservation, and pure start-index resolution prevent robotic default narrators and keep Read Aloud anchored to bookmarks or visible lines without DOM coupling.
 * @adr ADR-018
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

export const MAX_SPEECH_UTTERANCE_CHARS = 240;

export interface VoiceRankingOptions {
  isOffline?: boolean;
}

function isRuntimeOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Scores a voice based on quality indicators (Neural/Natural/Enhanced),
 * offline `localService` availability, and language compatibility.
 */
export function getVoiceQualityScore(
  voice: SpeechSynthesisVoice | null | undefined,
  targetLang: string = 'en',
  options?: VoiceRankingOptions
): number {
  if (!voice) return 0;
  let score = 0;
  const combined = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase();
  const isOffline = options?.isOffline ?? isRuntimeOffline();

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

  // Prefer on-device voices and demote cloud-only voices when offline
  if (isOffline) {
    if (voice.localService === false) score -= 200;
    else if (voice.localService === true) score += 40;
  }

  // Demote legacy mechanical voices
  if (combined.includes('espeak') || combined.includes('desktop')) score -= 15;

  return score;
}

/**
 * Sorts voices descending by quality score and language compatibility.
 */
export function sortVoicesByQuality(
  voices: SpeechSynthesisVoice[],
  targetLang: string = 'en',
  options?: VoiceRankingOptions
): SpeechSynthesisVoice[] {
  if (!voices || !Array.isArray(voices)) return [];
  return [...voices].sort(
    (a, b) => getVoiceQualityScore(b, targetLang, options) - getVoiceQualityScore(a, targetLang, options)
  );
}

/**
 * Resolves the optimal voice given a pool of available voices, an optional
 * preferred voice URI, and target language.
 */
export function resolveBestVoice(
  voices: SpeechSynthesisVoice[],
  preferredVoiceURI?: string | null,
  targetLang: string = 'en',
  options?: VoiceRankingOptions
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const isOffline = options?.isOffline ?? isRuntimeOffline();
  const sorted = sortVoicesByQuality(voices, targetLang, { isOffline });
  const compatible = sorted.filter((v) => isVoiceLanguageCompatible(v, targetLang));
  const pool = compatible.length > 0 ? compatible : sorted;

  if (preferredVoiceURI) {
    const matched =
      pool.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI) ||
      sorted.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
    if (matched && (!isOffline || matched.localService !== false || pool.every((v) => v.localService === false))) {
      return matched;
    }
  }

  return pool[0] || null;
}

/**
 * Selects the highest-ranked on-device (`localService === true`) fallback voice
 * for retrying after a `'network'` or `'synthesis-failed'` utterance error.
 */
export function selectBestLocalFallbackVoice(
  voices: SpeechSynthesisVoice[],
  bookLanguage: string = 'en',
  excludedVoiceURI?: string | null
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const localVoices = voices.filter(
    (v) =>
      v.localService === true &&
      (!excludedVoiceURI || (v.voiceURI !== excludedVoiceURI && v.name !== excludedVoiceURI))
  );
  if (localVoices.length === 0) return null;
  return resolveBestVoice(localVoices, null, bookLanguage, { isOffline: true });
}

const SENTENCE_SPAN_REGEX = /[^.!?\n]+(?:[.!?]+["'”’»)]?|\n+|$)/g;

function pushNormalizedSpan(
  target: SpeechSentenceSpan[],
  rawText: string,
  sliceStart: number,
  sliceEnd: number
): void {
  const rawSlice = rawText.slice(sliceStart, sliceEnd);
  const normalized = rawSlice.replace(/\s+/g, ' ').trim();
  if (!normalized || /^[\s\-_=*#~]+$/.test(normalized)) return;

  const leadingWs = rawSlice.length - rawSlice.trimStart().length;
  const trailingWs = rawSlice.length - rawSlice.trimEnd().length;
  const start = sliceStart + leadingWs;
  const end = Math.max(start + 1, sliceEnd - trailingWs);
  target.push({ text: normalized, start, end });
}

function findLongClauseSplitEnd(
  rawText: string,
  cursor: number,
  end: number,
  maxChars: number
): number {
  const maxEnd = Math.min(end, cursor + maxChars);
  const minSplitOffset = cursor + Math.floor(maxChars * 0.4);
  const windowSlice = rawText.slice(cursor, maxEnd);

  // 1. Prefer strong clause punctuation (; : — – --)
  let bestLocalEnd = -1;
  const strongRegex = /(?:[;:—–]|--)\s+/g;
  let m: RegExpExecArray | null = strongRegex.exec(windowSlice);
  while (m !== null) {
    const candidateEnd = cursor + m.index + m[0].length;
    if (candidateEnd >= minSplitOffset) bestLocalEnd = candidateEnd;
    m = strongRegex.exec(windowSlice);
  }
  if (bestLocalEnd !== -1) return bestLocalEnd;

  // 2. Fall back to comma boundary
  const commaRegex = /,\s+/g;
  m = commaRegex.exec(windowSlice);
  while (m !== null) {
    const candidateEnd = cursor + m.index + m[0].length;
    if (candidateEnd >= minSplitOffset) bestLocalEnd = candidateEnd;
    m = commaRegex.exec(windowSlice);
  }
  if (bestLocalEnd !== -1) return bestLocalEnd;

  // 3. Fall back to word boundary whitespace
  const lastSpace = windowSlice.search(/\s+[^\s]*$/);
  if (lastSpace > 0 && cursor + lastSpace >= cursor + 24) {
    return cursor + lastSpace + 1;
  }

  // 4. Hard cut for unbroken mega-tokens
  return maxEnd;
}

function subSplitOversizedSpan(
  target: SpeechSentenceSpan[],
  rawText: string,
  start: number,
  end: number,
  maxChars: number = MAX_SPEECH_UTTERANCE_CHARS
): void {
  let cursor = start;
  while (cursor < end) {
    const remainingSlice = rawText.slice(cursor, end);
    const remainingNormalized = remainingSlice.replace(/\s+/g, ' ').trim();
    if (!remainingNormalized) break;
    if (remainingNormalized.length <= maxChars) {
      pushNormalizedSpan(target, rawText, cursor, end);
      break;
    }

    const splitEnd = findLongClauseSplitEnd(rawText, cursor, end, maxChars);
    if (splitEnd <= cursor) {
      pushNormalizedSpan(target, rawText, cursor, Math.min(end, cursor + maxChars));
      cursor = Math.min(end, cursor + maxChars);
      continue;
    }
    pushNormalizedSpan(target, rawText, cursor, splitEnd);
    cursor = splitEnd;
  }
}

/**
 * Splits `rawText` into normalized spoken sentence strings paired with exact trimmed
 * `[start, end)` character bounds inside `rawText` (skipping blank and divider lines,
 * and sub-splitting clauses exceeding `MAX_SPEECH_UTTERANCE_CHARS` to avoid Chromium ~15s cutoffs).
 */
export function segmentTextIntoSentenceSpans(
  rawText: string,
  maxUtteranceChars: number = MAX_SPEECH_UTTERANCE_CHARS
): SpeechSentenceSpan[] {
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
      if (normalized.length > maxUtteranceChars) {
        subSplitOversizedSpan(spans, rawText, start, end, maxUtteranceChars);
      } else {
        spans.push({ text: normalized, start, end });
      }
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

