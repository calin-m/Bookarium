/**
 * @module src/lib/gutenberg/export-html
 * @scope Standalone UTF-8 HTML5 book exporter (`buildBookHtmlDocument`) wrapping prepared Gutenberg chapters, Bookarium `<head>` metadata, website-seeded Day/Sepia/Dark theming with a zero-JS pure-CSS switcher pill, linked TOC, optional inline Base64 cover artwork, and the conversion-only Bookarium closing edition page.
 * @invariant Escape every dynamic string via `escapeXmlText`, restrict inline `data:` image URIs strictly to allowlisted `image/jpeg` and `image/png` MIME types encoded in chunked Base64 without stack overflow, seed initial theme styling strictly from the caller's normalized `HtmlExportTheme` (`light` | `sepia` | `dark`) with zero `@media (prefers-color-scheme: dark)` OS overrides and zero inline `<script>` tags, preserve all Project Gutenberg license matter verbatim ahead of the Bookarium closing section, and execute zero network calls.
 * @rationale Producing a self-contained single-file `.html` archive directly from plain-text + cached cover bytes enables offline browser reading across any OS in Bookarium's Day/Sepia/Dark palettes without external stylesheets, third-party trackers, inline scripts, or companion asset files.
 * @adr ADR-017, ADR-081, ADR-082
 */

import {
  buildExportFilename,
  escapeXmlText,
  prepareBookExportDocument,
  renderBookariumColophonXhtml,
  SHARED_EXPORT_BODY_CSS,
  type ExportBookMetadata,
  type ExportCoverAsset,
} from './export-shared';

export type HtmlExportTheme = 'light' | 'sepia' | 'dark';

export interface BuiltHtmlExportResult {
  content: string;
  filename: string;
  mimeType: 'text/html;charset=utf-8';
}

export function normalizeHtmlExportTheme(theme?: string | null): HtmlExportTheme {
  if (theme === 'sepia' || theme === 'dark' || theme === 'light') {
    return theme;
  }
  return 'light';
}

const STANDALONE_HTML_CSS = `
html, body {
  margin: 0;
  padding: 0;
}
.theme-radio {
  position: fixed;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.bookarium-page {
  --book-bg: #fcfbf9;
  --book-fg: #1f1b18;
  --book-link: #8b3e22;
  --book-surface: rgba(139, 62, 34, 0.045);
  --book-border: rgba(31, 27, 24, 0.18);
  --book-pill-bg: rgba(31, 27, 24, 0.06);
  --book-pill-active-bg: #1f1b18;
  --book-pill-active-fg: #fcfbf9;
  color-scheme: light;
  min-height: 100vh;
  background: var(--book-bg);
  color: var(--book-fg);
  font-family: Georgia, "Times New Roman", serif;
  font-size: 18px;
  transition: background-color 0.2s ease, color 0.2s ease;
}
#bookarium-theme-light:checked ~ .bookarium-page {
  --book-bg: #fcfbf9;
  --book-fg: #1f1b18;
  --book-link: #8b3e22;
  --book-surface: rgba(139, 62, 34, 0.045);
  --book-border: rgba(31, 27, 24, 0.18);
  --book-pill-bg: rgba(31, 27, 24, 0.06);
  --book-pill-active-bg: #1f1b18;
  --book-pill-active-fg: #fcfbf9;
  color-scheme: light;
}
#bookarium-theme-sepia:checked ~ .bookarium-page {
  --book-bg: #2b1d16;
  --book-fg: #fef6eb;
  --book-link: #f59e0b;
  --book-surface: rgba(254, 246, 235, 0.06);
  --book-border: rgba(254, 246, 235, 0.22);
  --book-pill-bg: rgba(254, 246, 235, 0.08);
  --book-pill-active-bg: #f59e0b;
  --book-pill-active-fg: #2b1d16;
  color-scheme: dark;
}
#bookarium-theme-dark:checked ~ .bookarium-page {
  --book-bg: #0e1117;
  --book-fg: #e6dfd5;
  --book-link: #e09f67;
  --book-surface: rgba(255, 255, 255, 0.045);
  --book-border: rgba(230, 223, 213, 0.2);
  --book-pill-bg: rgba(230, 223, 213, 0.08);
  --book-pill-active-bg: #e09f67;
  --book-pill-active-fg: #0e1117;
  color-scheme: dark;
}
#bookarium-theme-light:checked ~ .bookarium-page label[for="bookarium-theme-light"],
#bookarium-theme-sepia:checked ~ .bookarium-page label[for="bookarium-theme-sepia"],
#bookarium-theme-dark:checked ~ .bookarium-page label[for="bookarium-theme-dark"] {
  background: var(--book-pill-active-bg);
  color: var(--book-pill-active-fg);
  border-color: var(--book-pill-active-bg);
}
#bookarium-theme-light:focus-visible ~ .bookarium-page label[for="bookarium-theme-light"],
#bookarium-theme-sepia:focus-visible ~ .bookarium-page label[for="bookarium-theme-sepia"],
#bookarium-theme-dark:focus-visible ~ .bookarium-page label[for="bookarium-theme-dark"] {
  outline: 2px solid var(--book-link);
  outline-offset: 2px;
}
.theme-switcher-wrap {
  max-width: 740px;
  margin: 0 auto;
  padding: 1rem 1.5rem 0 1.5rem;
  display: flex;
  justify-content: flex-end;
}
.theme-switcher {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.4rem;
  border-radius: 999px;
  border: 1px solid var(--book-border);
  background: var(--book-surface);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.theme-switcher-label {
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.7;
  padding: 0 0.35rem;
}
.theme-pill {
  cursor: pointer;
  user-select: none;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.22rem 0.62rem;
  border-radius: 999px;
  border: 1px solid transparent;
  background: var(--book-pill-bg);
  color: var(--book-fg);
  transition: background-color 0.15s ease, color 0.15s ease;
}
.bookarium-shell {
  max-width: 740px;
  margin: 0 auto;
  padding: 1.75rem 1.5rem 4rem 1.5rem;
}
.toc-nav {
  margin: 2.25rem 0 2.75rem 0;
  padding: 1.25rem 1.4rem;
  border: 1px solid var(--book-border);
  border-radius: 10px;
  background: var(--book-surface);
}
.toc-nav h2 {
  font-size: 1.05em;
  margin: 0 0 0.75em 0;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.toc-nav ol {
  margin: 0;
  padding-left: 1.35em;
  line-height: 1.65;
}
.toc-nav a, .bookarium-colophon a {
  color: var(--book-link);
  text-decoration: underline;
  text-underline-offset: 3px;
}
section.chapter-section {
  margin-top: 3rem;
}
@media print {
  .theme-switcher-wrap {
    display: none;
  }
  .bookarium-page {
    background: #ffffff;
    color: #000000;
  }
}
${SHARED_EXPORT_BODY_CSS}
`.trim();

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  if (typeof btoa === 'function') {
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      let part = '';
      for (let j = 0; j < slice.length; j++) {
        part += String.fromCharCode(slice[j]);
      }
      binary += part;
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function buildInlineCoverDataUri(coverAsset?: ExportCoverAsset | null): string | null {
  if (!coverAsset || !coverAsset.bytes || coverAsset.bytes.length === 0) {
    return null;
  }
  if (coverAsset.mimeType !== 'image/jpeg' && coverAsset.mimeType !== 'image/png') {
    return null;
  }
  const b64 = uint8ArrayToBase64(coverAsset.bytes);
  return b64 ? `data:${coverAsset.mimeType};base64,${b64}` : null;
}

/**
 * Generates a standalone UTF-8 HTML document with Bookarium `<head>` metadata,
 * linked Table of Contents, optional embedded Base64 cover artwork, formatted chapters,
 * intact Project Gutenberg license, and closing Bookarium attribution page.
 */
export function buildBookHtmlDocument(
  rawText: string,
  metadata: ExportBookMetadata,
  coverAsset?: ExportCoverAsset | null,
  options?: { generatedIso?: string; theme?: HtmlExportTheme }
): BuiltHtmlExportResult {
  const prepared = prepareBookExportDocument(rawText, metadata, options);
  const initialTheme = normalizeHtmlExportTheme(options?.theme);
  const filename = buildExportFilename(prepared.bookId, prepared.title, '.html');
  const coverDataUri = buildInlineCoverDataUri(coverAsset);

  const radioCheckedAttr = (candidate: HtmlExportTheme): string =>
    initialTheme === candidate ? ' checked="checked"' : '';

  const keywordsTag =
    prepared.subjects.length > 0
      ? `\n  <meta name="keywords" content="${escapeXmlText(prepared.subjects.join(', '))}" />`
      : '';

  const tocItems = [
    ...prepared.chapters.map(
      (chapter) =>
        `        <li><a href="#${chapter.anchorId}">${escapeXmlText(chapter.displayTitle)}</a></li>`
    ),
    '        <li><a href="#bookarium-edition">About This Bookarium Edition</a></li>',
  ].join('\n');

  const coverMarkup = coverDataUri
    ? `\n    <div class="cover-art-wrap">\n      <img src="${coverDataUri}" alt="Cover of ${escapeXmlText(prepared.title)}" class="cover-art" />\n    </div>`
    : '';

  const chaptersMarkup = prepared.chapters
    .map((chapter, idx) => {
      const kicker = chapter.isLicenseSection
        ? 'License &amp; Distribution Notice'
        : `Section ${idx + 1} of ${prepared.chapters.length}`;
      return `  <section id="${chapter.anchorId}" class="chapter-section">
    <header class="chapter-header">
      <span class="chapter-kicker">${kicker}</span>
      <h2>${escapeXmlText(chapter.displayTitle)}</h2>
    </header>
    ${chapter.bodyXhtml}
  </section>`;
    })
    .join('\n\n');

  const closingColophon = renderBookariumColophonXhtml(prepared, 'Web HTML');

  const content = `<!DOCTYPE html>
<html lang="${escapeXmlText(prepared.language)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXmlText(prepared.title)} — ${escapeXmlText(prepared.authorsLabel)} | ${escapeXmlText(prepared.siteName)}</title>
  <meta name="generator" content="${escapeXmlText(prepared.siteName)}" />
  <meta name="author" content="${escapeXmlText(prepared.authorsLabel)}" />
  <meta name="description" content="${escapeXmlText(prepared.description)}" />${keywordsTag}
  <meta name="bookarium:book-id" content="${prepared.bookId}" />
  <meta name="dc.publisher" content="${escapeXmlText(prepared.siteName)}" />
  <meta property="og:title" content="${escapeXmlText(prepared.title)} — ${escapeXmlText(prepared.authorsLabel)}" />
  <link rel="canonical" href="${escapeXmlText(prepared.shareUrl)}" />
  <style>
${STANDALONE_HTML_CSS}
  </style>
</head>
<body>
  <input class="theme-radio" type="radio" name="bookarium-theme" id="bookarium-theme-light" value="light"${radioCheckedAttr('light')} />
  <input class="theme-radio" type="radio" name="bookarium-theme" id="bookarium-theme-sepia" value="sepia"${radioCheckedAttr('sepia')} />
  <input class="theme-radio" type="radio" name="bookarium-theme" id="bookarium-theme-dark" value="dark"${radioCheckedAttr('dark')} />
  <div class="bookarium-page">
    <div class="theme-switcher-wrap">
      <div class="theme-switcher" role="group" aria-label="Reading Theme">
        <span class="theme-switcher-label">Theme</span>
        <label class="theme-pill" data-theme="light" for="bookarium-theme-light">Day</label>
        <label class="theme-pill" data-theme="sepia" for="bookarium-theme-sepia">Sepia</label>
        <label class="theme-pill" data-theme="dark" for="bookarium-theme-dark">Dark</label>
      </div>
    </div>
    <main class="bookarium-shell">
      <header class="title-page">${coverMarkup}
        <span class="edition-badge">${escapeXmlText(prepared.siteName)} Web Edition · PG #${prepared.bookId}</span>
        <h1>${escapeXmlText(prepared.title)}</h1>
        <p class="edition-author">by ${escapeXmlText(prepared.authorsLabel)}</p>${
          prepared.translatorsLabel
            ? `\n        <p class="edition-author">Translated by ${escapeXmlText(prepared.translatorsLabel)}</p>`
            : ''
        }
      </header>

      <nav class="toc-nav" aria-label="Table of Contents">
        <h2>Table of Contents</h2>
        <ol>
${tocItems}
        </ol>
      </nav>

${chaptersMarkup}

      <section id="bookarium-edition" class="chapter-section">
${closingColophon}
      </section>
    </main>
  </div>
</body>
</html>
`;

  return {
    content,
    filename,
    mimeType: 'text/html;charset=utf-8',
  };
}
