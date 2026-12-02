/**
 * @module
 * @scope Plain-text Gutenberg typography normalizer (`formatGutenbergTypography`), italic token splitter (`splitGutenbergItalicSegments`), and hard-wrap paragraph reflow engine (`reflowGutenbergParagraphs`).
 * @invariant Preserve divider rules, `4+`-space indented verse/blockquotes, alternating-indent short poetry (`maxTrimmedLen <= 62`, `avgTrimmedLen <= 52`), and unindented short-line verse (`isShortVerse`: `lines.length >= 3 && maxTrimmedLen < 45`), while unwrapping hard 70-column prose lines into fluid browser paragraphs.
 * @invariant Convert prose double-hyphens (`--`) to em-dashes (`—`) without mutating ASCII table borders (`+--+`, `|--|`), `---` rules, or `-->` arrows, strip `_italic_` underscores (unless `preserveItalicMarkers` is enabled for XHTML/EPUB export conversion) while keeping redacted `____` blanks and `snake_case` intact, and bypass `formatGutenbergTypography` entirely when `preserveVerbatimTypography` is enabled so Project Gutenberg license/header notices stay punctuation-verbatim.
 * @rationale Project Gutenberg texts mix hard-wrapped prose, poetry, and tabular illustrations; geometry-aware reflow adapts prose cleanly to responsive columns without mangling verse stanzas or typographic artifacts.
 * @adr ADR-017, ADR-074
 */

export interface ReflowGutenbergOptions {
  preserveItalicMarkers?: boolean;
  preserveVerbatimTypography?: boolean;
}

export interface GutenbergTextSegment {
  text: string;
  italic: boolean;
}

const GUTENBERG_ITALIC_REGEX_SOURCE =
  /(^|[\s(["'“‘—-])_([A-Za-z0-9"'“‘](?:[^_\n]*?[A-Za-z0-9.!?,;:"'”’])?)_(?=$|[\s.,!?;:)\]"'”’—-])/;

/**
 * Splits a single paragraph or line into plain vs. genuine Project Gutenberg `_italic_`
 * spans while leaving Victorian redacted blanks (`____`), URLs, and `snake_case` untouched.
 */
export function splitGutenbergItalicSegments(
  text: string | undefined | null
): GutenbergTextSegment[] {
  if (!text) return [];
  const pattern = new RegExp(GUTENBERG_ITALIC_REGEX_SOURCE.source, 'g');
  const segments: GutenbergTextSegment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const prefix = match[1] || '';
    const inner = match[2] || '';
    const italicStart = match.index + prefix.length;
    const italicEnd = match.index + match[0].length;

    if (italicStart > cursor) {
      segments.push({ text: text.slice(cursor, italicStart), italic: false });
    }
    if (inner) {
      segments.push({ text: inner, italic: true });
    }
    cursor = italicEnd;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), italic: false });
  }

  return segments;
}

/**
 * Normalizes Project Gutenberg plain-text typographic artifacts within a single line or paragraph:
 * 1. Preserves horizontal dividers, scene breaks, and asterisms (`* * *`, `-----`).
 * 2. Converts strictly 2-hyphen prose tokens (`--`) into typographic em-dashes (`—`) while
 *    leaving `+--+` / `|--|` ASCII table borders, `---` rules, and `-->` arrows untouched.
 * 3. Strips genuine Gutenberg `_italic_` emphasis underscores around words/phrases (unless
 *    `preserveItalicMarkers` is true) while leaving Victorian redacted blanks and `snake_case` untouched.
 */
export function formatGutenbergTypography(
  text: string | undefined | null,
  options?: ReflowGutenbergOptions
): string {
  if (!text) return '';
  if (/^[\s*\-_~=]{3,}$/.test(text)) {
    return text;
  }

  let formatted = text;

  // 1. Strip Gutenberg _italic_ wrappers unless caller preserves markers for HTML/EPUB emphasis tags
  if (!options?.preserveItalicMarkers) {
    const italicPattern = new RegExp(GUTENBERG_ITALIC_REGEX_SOURCE.source, 'g');
    formatted = formatted.replace(italicPattern, '$1$2').replace(italicPattern, '$1$2');
  }

  // 2. Convert 2-hyphen prose dashes to typographic em-dashes without touching ASCII tables (+--+, |--|) or --- rules
  formatted = formatted.replace(
    /(?<=[A-Za-z0-9_,"'”’.)?!;:]|\s)(?<![-\|+])--(?![-\|+>])(?=[A-Za-z0-9_"'“‘(]|\s|$)/g,
    '—'
  );
  // Also handle leading dialogue / attribution double-hyphens at start of line (e.g. "--He spoke")
  formatted = formatted.replace(/^(\s*)--(?=[A-Za-z0-9"'“‘])/gm, '$1—');

  return formatted;
}

/**
 * Reflows Project Gutenberg plain-text paragraphs by joining single-newline hard wraps
 * into fluid prose blocks while preserving double-spaced paragraph breaks, dialogue,
 * scene breaks, and indented or short-line verse/epigraphs.
 */
export function reflowGutenbergParagraphs(
  rawText: string | undefined | null,
  options?: ReflowGutenbergOptions
): string {
  if (!rawText) return '';
  const normalized = rawText.replace(/\r\n/g, '\n');
  const paragraphs = normalized.split(/\n{2,}/);

  const formatLine = (line: string): string =>
    options?.preserveVerbatimTypography ? line : formatGutenbergTypography(line, options);

  const reflowed = paragraphs.map((para) => {
    if (!para.trim()) return '';

    const lines = para.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length === 0) return '';
    if (lines.length === 1) {
      return formatLine(lines[0].trim());
    }

    const trimmedLengths = lines.map((l) => l.trim().length);
    const maxTrimmedLen = Math.max(...trimmedLengths);
    const avgTrimmedLen =
      trimmedLengths.reduce((sum, len) => sum + len, 0) / trimmedLengths.length;

    // 1. Deeply indented verse / blockquotes (all lines have 4+ leading spaces or tab)
    const allLinesIndented = lines.every((l) => /^\s{4,}|\t/.test(l));

    // 2. Alternating-indent poetry / epigraphs: continuation lines (2..N) have 2+ spaces,
    //    guarded by maxTrimmedLen <= 62 && avgTrimmedLen <= 52 so 70-col hanging-indent
    //    prose speeches in plays unwrap cleanly on mobile viewports.
    const continuationLinesIndented =
      lines.length >= 2 &&
      lines.slice(1).every((l) => /^\s{2,}|\t/.test(l)) &&
      maxTrimmedLen <= 62 &&
      avgTrimmedLen <= 52;

    // 3. Unindented short-line verse stanzas (3+ lines, all < 45 chars)
    const isShortVerse = lines.length >= 3 && maxTrimmedLen < 45;

    if (allLinesIndented || continuationLinesIndented || isShortVerse) {
      return para
        .replace(/^\n+|\n+$/g, '')
        .split('\n')
        .map((line) => formatLine(line))
        .join('\n');
    }

    // Join single newlines with a single space to allow natural browser text wrapping across any column width
    return formatLine(
      lines
        .map((l) => l.trim())
        .filter(Boolean)
        .join(' ')
    );
  });

  return reflowed.filter(Boolean).join('\n\n');
}
