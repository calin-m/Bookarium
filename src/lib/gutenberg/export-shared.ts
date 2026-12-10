/**
 * @module src/lib/gutenberg/export-shared
 * @scope Shared client-side book export pipeline converting raw Gutenberg plain text and `CatalogBook` metadata into well-formed XHTML chapter sections, shared title/chapter header markup, Bookarium closing edition pages, and canonical filenames (`buildExportFilename`, `escapeXmlText`, `prepareBookExportDocument`, `renderGutenbergSectionBodyToXhtml`, `renderExportChapterHeaderXhtml`, `renderBookTitlePageXhtml`, `isValidExportCoverAsset`, `renderBookariumColophonXhtml`).
 * @invariant Keep `parseGutenbergChapters` calls opted into `{ preserveItalicMarkers: true }` strictly inside this export pipeline without altering ReaderSurface pagination offsets, escape all untrusted book/author metadata and `renderBookTitlePageXhtml` `coverSrc` via single-pass `XML_ESCAPE_MAP` (`CWE-116` safe), enforce magic-byte JPEG/PNG validation in `isValidExportCoverAsset` (`detectRasterImageMimeType`), emit strictly XML-well-formed XHTML fragments (`&#39;`, `<hr />`, `<br />`), escape Project Gutenberg license sections strictly verbatim (`verbatim: true` without `_italic_` -> `<em>` conversion), preserve `Title & Preamble` (`1.E.1`) and closing `Colophon & License` sections ahead of the conversion-only Bookarium attribution page (including the PGLAF non-affiliation disclaimer), and track `hasLicenseSection` accurately so exports without an embedded license section never claim one is shown above.
 * @rationale Sharing one XHTML serializer and metadata resolver across both standalone `.html` downloads and `.epub` chapter archives eliminates typography drift, protects EPUB XML strictness, rejects forged non-raster cover payloads, and preserves 100% Project Gutenberg Section `1.E.6` license compliance without touching the runtime Web Reader or plain-text downloads.
 * @adr ADR-017, ADR-081, ADR-082, ADR-089
 */

import type { Author } from '@/types/book.types';
import { SITE_CONFIG } from '@/config/site-config';
import { buildBookShareUrl } from '@/lib/redirect-sanitizer';
import { detectRasterImageMimeType, formatAuthorNames } from '@/lib/utils';
import type { ChapterSection } from './types';
import { splitGutenbergItalicSegments } from './reflow';
import { parseGutenbergChapters, stripDuplicateLeadingChapterHeading } from './segmentation';

export type BookExportExtension = '.txt' | '.html' | '.epub';

export interface ExportBookMetadata {
  id: number;
  title: string;
  authors?: Author[];
  authorNames?: string[];
  translators?: Author[];
  languages?: string[];
  subjects?: string[];
  bookshelves?: string[];
}

export interface ExportCoverAsset {
  bytes: Uint8Array;
  mimeType: 'image/jpeg' | 'image/png';
}

export interface BuiltExportChapter {
  index: number;
  anchorId: string;
  filename: string;
  title: string;
  displayTitle: string;
  bodyXhtml: string;
  isLicenseSection: boolean;
}

export interface PreparedBookExport {
  bookId: number;
  title: string;
  authors: string[];
  authorsLabel: string;
  translators: string[];
  translatorsLabel: string;
  language: string;
  subjects: string[];
  description: string;
  shareUrl: string;
  siteUrl: string;
  siteName: string;
  pgUrl: string;
  chapters: BuiltExportChapter[];
  hasLicenseSection: boolean;
  generatedIso: string;
}

const XML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const SCENE_BREAK_PATTERN = /^(?:\s*[*_\-~=]){3,}\s*$/;
const ASCII_TABLE_PATTERN = /(?:\+[-=]{2,}\+|\|[^\n]{2,}\|)/;

/**
 * Shared archival CSS rules used by both standalone `.html` archives and `.epub` chapters.
 * Avoids hardcoding page canvas/foreground colors so e-readers can apply user Light/Sepia/Dark themes cleanly.
 */
export const SHARED_EXPORT_BODY_CSS = `
.chapter-header {
  margin-bottom: 2em;
  padding-bottom: 1em;
  border-bottom: 1px solid currentColor;
  text-align: center;
}
.chapter-kicker {
  display: block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72em;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.7;
  margin-bottom: 0.5em;
}
h1, h2, h3 {
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.25;
  margin-top: 0;
}
p {
  margin: 0 0 1.05em 0;
  line-height: 1.65;
  text-align: left;
}
blockquote.verse {
  margin: 1.25em 1.2em;
  padding-left: 0.9em;
  border-left: 2px solid rgba(128, 128, 128, 0.35);
}
p.verse-line {
  margin: 0 0 0.25em 0;
  line-height: 1.55;
}
p.verse-indent {
  padding-left: 1.5em;
}
pre.ascii-block {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.85em;
  line-height: 1.45;
  overflow-x: auto;
  white-space: pre;
  padding: 0.9em 1em;
  margin: 1.25em 0;
  border: 1px solid rgba(128, 128, 128, 0.3);
  border-radius: 6px;
}
hr.scene-break {
  border: 0;
  border-top: 1px solid rgba(128, 128, 128, 0.45);
  width: 36%;
  margin: 2em auto;
}
.title-page {
  text-align: center;
  padding: 2em 0;
}
.cover-art-wrap {
  margin: 0 auto 1.75em auto;
  text-align: center;
}
.cover-art {
  max-width: 260px;
  width: 100%;
  height: auto;
  border-radius: 6px;
}
.edition-badge {
  display: inline-block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72em;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  padding: 0.25em 0.75em;
  border: 1px solid rgba(128, 128, 128, 0.45);
  border-radius: 999px;
  margin-bottom: 1em;
}
.edition-author {
  font-style: italic;
  font-size: 1.1em;
  opacity: 0.85;
}
.bookarium-colophon {
  margin-top: 1.5em;
}
.edition-meta {
  margin: 1.25em 0;
  padding: 1em 1.2em;
  border: 1px solid rgba(128, 128, 128, 0.3);
  border-radius: 8px;
}
.edition-meta-row {
  margin: 0 0 0.55em 0;
  font-size: 0.92em;
  line-height: 1.5;
}
.edition-meta-row:last-child {
  margin-bottom: 0;
}
.edition-meta-label {
  font-weight: 700;
}
.affiliation-notice {
  font-size: 0.88em;
  opacity: 0.85;
  line-height: 1.55;
  margin-top: 1.25em;
}
`.trim();

const XML_DISALLOWED_CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/**
 * Escapes XML/XHTML special characters in a single pass (`&`, `<`, `>`, `"`, `'`)
 * and strips XML 1.0 disallowed control characters so user or archive strings cannot
 * introduce markup injection, double-escaping, or malformed EPUB/XHTML documents.
 */
export function escapeXmlText(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/\f/g, '\n')
    .replace(XML_DISALLOWED_CONTROL_CHARS_REGEX, '')
    .replace(/[&<>"']/g, (ch) => XML_ESCAPE_MAP[ch] || ch);
}

/**
 * Builds a deterministic, filesystem-safe export filename (`<slug>-pg<bookId>.<ext>`).
 */
export function buildExportFilename(
  bookId: number,
  title: string,
  extension: BookExportExtension
): string {
  const safeId = Math.max(1, Math.trunc(bookId));
  const slug = (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '')
    .slice(0, 60);
  return slug ? `${slug}-pg${safeId}${extension}` : `bookarium-pg${safeId}${extension}`;
}

/**
 * Normalizes a BCP-47 / ISO language code safely for XML `lang` attributes and OPF `dc:language`.
 */
export function normalizeExportLanguage(languages?: string[]): string {
  const raw = (languages?.[0] || '').trim();
  if (/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/i.test(raw)) {
    return raw.toLowerCase();
  }
  return 'en';
}

function normalizeDisplayAuthorList(authors?: Author[], fallbackNames?: string[]): string[] {
  if (authors && authors.length > 0) {
    const formatted = formatAuthorNames(authors);
    if (formatted && formatted !== 'Unknown Author') {
      return formatted
        .split(/\s*;\s*|\s*,\s*(?=[A-Z])/g)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  if (fallbackNames && fallbackNames.length > 0) {
    return fallbackNames.map((n) => n.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Converts a single reflowed line or paragraph with preserved `_italic_` wrappers
 * into strictly XML-escaped XHTML containing `<em>` emphasis spans.
 */
export function formatGutenbergInlineXhtml(text: string | undefined | null): string {
  if (!text) return '';
  const segments = splitGutenbergItalicSegments(text);
  return segments
    .map((segment) =>
      segment.italic ? `<em>${escapeXmlText(segment.text)}</em>` : escapeXmlText(segment.text)
    )
    .join('');
}

/**
 * Converts a parsed Gutenberg section body (preserving reflowed paragraphs, verse stanzas,
 * ASCII tables, and scene-break rules) into valid XHTML markup.
 */
export function renderGutenbergSectionBodyToXhtml(
  rawContent: string,
  chapter?: Pick<ChapterSection, 'title' | 'displayTitle'> | null,
  options?: { verbatim?: boolean }
): string {
  const deduplicated = stripDuplicateLeadingChapterHeading(rawContent, chapter).trim();
  if (!deduplicated) return '';

  const formatInline = (text: string): string =>
    options?.verbatim ? escapeXmlText(text) : formatGutenbergInlineXhtml(text);

  const blocks = deduplicated.split(/\n{2,}/);
  const renderedBlocks: string[] = [];

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;

    if (!options?.verbatim && SCENE_BREAK_PATTERN.test(trimmed)) {
      renderedBlocks.push('<hr class="scene-break" />');
      continue;
    }

    if (!trimmed.includes('\n')) {
      renderedBlocks.push(`<p>${formatInline(trimmed)}</p>`);
      continue;
    }

    if (ASCII_TABLE_PATTERN.test(trimmed)) {
      renderedBlocks.push(`<pre class="ascii-block">${escapeXmlText(rawBlock.replace(/^\n+|\n+$/g, ''))}</pre>`);
      continue;
    }

    const lines = rawBlock
      .replace(/^\n+|\n+$/g, '')
      .split('\n')
      .filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;

    const lineMarkup = lines
      .map((line) => {
        const isIndented = /^\s{2,}|\t/.test(line);
        const className = isIndented ? 'verse-line verse-indent' : 'verse-line';
        return `  <p class="${className}">${formatInline(line.trim())}</p>`;
      })
      .join('\n');
    renderedBlocks.push(`<blockquote class="verse">\n${lineMarkup}\n</blockquote>`);
  }

  return renderedBlocks.join('\n');
}

/**
 * Builds the canonical prepared export representation shared across `.html` and `.epub` generators,
 * preserving all Project Gutenberg headers (`1.E.1`) and closing `Colophon & License` text.
 */
export function prepareBookExportDocument(
  rawText: string,
  metadata: ExportBookMetadata,
  options?: { generatedIso?: string }
): PreparedBookExport {
  const safeId = Math.max(1, Math.trunc(metadata.id || 1));
  const cleanTitle = (metadata.title || '').trim() || `Project Gutenberg Volume #${safeId}`;
  const authors = normalizeDisplayAuthorList(metadata.authors, metadata.authorNames);
  const authorsLabel = authors.length > 0 ? authors.join(', ') : 'Anonymous';
  const translators = normalizeDisplayAuthorList(metadata.translators);
  const translatorsLabel = translators.join(', ');
  const language = normalizeExportLanguage(metadata.languages);

  const uniqueSubjects: string[] = [];
  const seenSubjects = new Set<string>();
  for (const tag of [...(metadata.subjects || []), ...(metadata.bookshelves || [])]) {
    const clean = (tag || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seenSubjects.has(key)) {
      seenSubjects.add(key);
      uniqueSubjects.push(clean);
      if (uniqueSubjects.length >= 12) break;
    }
  }

  const parsedSections = parseGutenbergChapters(rawText, { preserveItalicMarkers: true });
  const chapters: BuiltExportChapter[] = parsedSections.map((section, idx) => {
    const isLicenseSection = /^(?:colophon\s*&\s*license|project\s+gutenberg\s+license)/i.test(
      section.displayTitle || section.title
    );
    const padded = String(idx + 1).padStart(3, '0');
    const displayTitle = (section.displayTitle || section.title || `Section ${idx + 1}`).trim();
    const bodyXhtml = renderGutenbergSectionBodyToXhtml(section.content, section, {
      verbatim: isLicenseSection,
    });

    return {
      index: idx,
      anchorId: `section-${padded}`,
      filename: `chapter-${padded}.xhtml`,
      title: section.title || displayTitle,
      displayTitle,
      bodyXhtml,
      isLicenseSection,
    };
  });

  const shareUrl = buildBookShareUrl(safeId);
  const subjectSuffix =
    uniqueSubjects.length > 0 ? ` Subjects: ${uniqueSubjects.slice(0, 4).join(', ')}.` : '';
  const translatorSuffix = translatorsLabel ? ` Translated by ${translatorsLabel}.` : '';
  const description = `${cleanTitle} by ${authorsLabel}.${translatorSuffix} Public domain edition formatted by ${SITE_CONFIG.NAME} (Project Gutenberg #${safeId}).${subjectSuffix}`.trim();

  const generatedIso = (options?.generatedIso || new Date().toISOString()).replace(
    /\.\d{3}Z$/,
    'Z'
  );

  return {
    bookId: safeId,
    title: cleanTitle,
    authors,
    authorsLabel,
    translators,
    translatorsLabel,
    language,
    subjects: uniqueSubjects,
    description,
    shareUrl,
    siteUrl: SITE_CONFIG.SITE_URL,
    siteName: SITE_CONFIG.NAME,
    pgUrl: SITE_CONFIG.PROJECT_GUTENBERG,
    chapters,
    hasLicenseSection: chapters.some((ch) => ch.isLicenseSection),
    generatedIso,
  };
}

/**
 * Renders the conversion-only closing Bookarium edition & source attribution section
 * placed strictly after the verbatim Project Gutenberg License section.
 */
export function renderBookariumColophonXhtml(
  prepared: PreparedBookExport,
  formatLabel: string
): string {
  const safeShareUrl = escapeXmlText(prepared.shareUrl);
  const safeSiteUrl = escapeXmlText(prepared.siteUrl);
  const safePgUrl = escapeXmlText(prepared.pgUrl);
  const safeSubjects = prepared.subjects.slice(0, 6).map(escapeXmlText).join(', ');

  const hasEmbeddedLicense =
    typeof prepared.hasLicenseSection === 'boolean'
      ? prepared.hasLicenseSection
      : prepared.chapters.some((ch) => ch.isLicenseSection);
  const licensePreservationCopy = hasEmbeddedLicense
    ? `The underlying literary text and the Project Gutenberg&#8482; License shown above are preserved from the Project Gutenberg archive (<a href="${safePgUrl}">${safePgUrl}</a>).`
    : `The underlying literary text is preserved from the Project Gutenberg archive (<a href="${safePgUrl}">${safePgUrl}</a>), where the official Project Gutenberg&#8482; License and full terms remain published alongside the source edition.`;

  return `
<div class="bookarium-colophon">
  <header class="chapter-header">
    <span class="chapter-kicker">Bookarium Digital Edition</span>
    <h2>About This Bookarium Edition</h2>
  </header>
  <p>
    This ${escapeXmlText(formatLabel)} edition was formatted and packaged dynamically by
    <a href="${safeSiteUrl}">${escapeXmlText(prepared.siteName)}</a> — a free, keyless, zero-DRM open-source library dedicated to public domain world literature.
  </p>
  <div class="edition-meta">
    <p class="edition-meta-row"><span class="edition-meta-label">Title:</span> ${escapeXmlText(prepared.title)}</p>
    <p class="edition-meta-row"><span class="edition-meta-label">Author:</span> ${escapeXmlText(prepared.authorsLabel)}</p>${
      prepared.translatorsLabel
        ? `\n    <p class="edition-meta-row"><span class="edition-meta-label">Translator:</span> ${escapeXmlText(prepared.translatorsLabel)}</p>`
        : ''
    }
    <p class="edition-meta-row"><span class="edition-meta-label">Language:</span> ${escapeXmlText(prepared.language.toUpperCase())}</p>${
      safeSubjects
        ? `\n    <p class="edition-meta-row"><span class="edition-meta-label">Subjects:</span> ${safeSubjects}</p>`
        : ''
    }
    <p class="edition-meta-row"><span class="edition-meta-label">Project Gutenberg ID:</span> #${prepared.bookId}</p>
    <p class="edition-meta-row"><span class="edition-meta-label">Read Online on Bookarium:</span> <a href="${safeShareUrl}">${safeShareUrl}</a></p>
    <p class="edition-meta-row"><span class="edition-meta-label">Packaged Timestamp:</span> ${escapeXmlText(prepared.generatedIso)}</p>
  </div>
  <p class="affiliation-notice">
    <strong>Source Integrity &amp; Non-Affiliation Notice:</strong> ${licensePreservationCopy} Verbatim plain-text (.txt) editions remain freely downloadable alongside converted formats on ${escapeXmlText(prepared.siteName)}. ${escapeXmlText(prepared.siteName)} is an independent open-source reader and is not affiliated with, sponsored by, or endorsed by Project Gutenberg or the Project Gutenberg Literary Archive Foundation (PGLAF).
  </p>
</div>`.trim();
}

/**
 * Validates that an optional export cover asset contains non-empty binary bytes and a supported JPEG/PNG MIME type.
 */
export function isValidExportCoverAsset(
  coverAsset?: ExportCoverAsset | null
): coverAsset is ExportCoverAsset {
  if (
    !coverAsset ||
    !coverAsset.bytes ||
    coverAsset.bytes.length === 0 ||
    (coverAsset.mimeType !== 'image/jpeg' && coverAsset.mimeType !== 'image/png')
  ) {
    return false;
  }
  const detectedMime = detectRasterImageMimeType(coverAsset.bytes);
  return detectedMime === coverAsset.mimeType;
}

/**
 * Renders the standardized XHTML chapter header shared between standalone HTML and EPUB 3 exports.
 */
export function renderExportChapterHeaderXhtml(
  chapter: Pick<BuiltExportChapter, 'displayTitle' | 'isLicenseSection'>,
  index: number,
  totalChapters: number,
  indent = ''
): string {
  const kicker = chapter.isLicenseSection
    ? 'License &amp; Distribution Notice'
    : `Section ${index + 1} of ${totalChapters}`;
  return `${indent}<header class="chapter-header">\n${indent}  <span class="chapter-kicker">${kicker}</span>\n${indent}  <h2>${escapeXmlText(chapter.displayTitle)}</h2>\n${indent}</header>`;
}

/**
 * Renders the standardized archival title page shared across Web HTML and EPUB 3 exports.
 */
export function renderBookTitlePageXhtml(
  prepared: PreparedBookExport,
  options: {
    editionLabel: string;
    coverSrc?: string | null;
    wrapperTag?: 'header' | 'div';
  }
): string {
  const tag = options.wrapperTag ?? 'div';
  const coverMarkup = options.coverSrc
    ? `\n  <div class="cover-art-wrap">\n    <img src="${escapeXmlText(options.coverSrc)}" alt="Cover of ${escapeXmlText(prepared.title)}" class="cover-art" />\n  </div>`
    : '';
  const translatorMarkup = prepared.translatorsLabel
    ? `\n  <p class="edition-author">Translated by ${escapeXmlText(prepared.translatorsLabel)}</p>`
    : '';
  return `<${tag} class="title-page">${coverMarkup}
  <span class="edition-badge">${escapeXmlText(prepared.siteName)} ${escapeXmlText(options.editionLabel)} · PG #${prepared.bookId}</span>
  <h1>${escapeXmlText(prepared.title)}</h1>
  <p class="edition-author">by ${escapeXmlText(prepared.authorsLabel)}</p>${translatorMarkup}
</${tag}>`;
}
