/**
 * @module src/lib/notebook-export
 * @scope Pure one-way read-only Commonplace Notebook exporter (`buildNotebookExportFilename`, `buildNotebookExportDocument`, `exportNotebookFile`) generating portable Markdown (`.md`), sandboxed standalone HTML5 (`.html`), and plain-text (`.txt`) archives grouped by literary volume.
 * @invariant Never execute network calls or import stores; strip XML 1.0 disallowed control chars and normalize CRLF to LF; default `includeFellows` to `false` so Fellow Symposium marginalia is excluded unless explicitly opted in; emit canonical `buildBookShareUrl(bookId)` links only; prefix every Markdown quote line with `> ` and escape raw `<`/`>` in Markdown user notes and titles; and emit zero `<script>` tags alongside a strict sandbox `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none';" />` and zero-JS Day/Sepia/Dark pure-CSS switcher in `.html`.
 * @rationale Providing one-way read-only exports gives scholars offline portability across Markdown tools, browsers, and archives without reintroducing the bidirectional JSON/CSV import vulnerabilities retired under ADR-072.
 * @adr ADR-072, ADR-080, ADR-089
 */

import {
  ANNOTATION_COLOR_CONFIG,
  FELLOW_NOTEBOOK_CARD_TOKEN,
} from '@/config/annotation-tokens';
import { triggerBlobDownload } from '@/lib/book-export-runner';
import {
  normalizeHtmlExportTheme,
  type HtmlExportTheme,
} from '@/lib/gutenberg/export-html';
import { escapeXmlText } from '@/lib/gutenberg/export-shared';
import { buildBookShareUrl } from '@/lib/redirect-sanitizer';
import type { HighlightColor } from '@/stores/useAnnotationStore';

export type NotebookExportFormat = 'md' | 'html' | 'txt';
export type NotebookExportScope = 'all_personal' | 'filtered';

export interface NotebookExportItem {
  id: string;
  bookId: number;
  bookTitle: string;
  bookAuthor: string;
  chapterIndex: number;
  chapterPage: number;
  selectedText: string;
  color: HighlightColor;
  note?: string;
  createdAt?: string;
  isFellow?: boolean;
  fellowLabel?: string;
}

export interface NotebookExportOptions {
  format: NotebookExportFormat;
  includeFellows?: boolean;
  theme?: HtmlExportTheme | string | null;
  exportedAt?: Date;
  origin?: string;
}

export interface BuiltNotebookExportResult {
  content: string;
  filename: string;
  mimeType: string;
  highlightCount: number;
  volumeCount: number;
}

interface VolumeGroup {
  bookId: number;
  bookTitle: string;
  bookAuthor: string;
  shareUrl: string;
  items: NotebookExportItem[];
}

const DISALLOWED_CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function normalizeText(value: string | undefined | null): string {
  if (!value) return '';
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(DISALLOWED_CONTROL_CHARS_REGEX, '')
    .trim();
}

function escapeMarkdownAngles(value: string): string {
  return value.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function filterAndGroupItems(
  items: NotebookExportItem[],
  includeFellows: boolean,
  origin?: string
): { filtered: NotebookExportItem[]; groups: VolumeGroup[] } {
  const filtered = items.filter((item) => (includeFellows ? true : !item.isFellow));
  const groupMap = new Map<number, VolumeGroup>();

  for (const item of filtered) {
    let group = groupMap.get(item.bookId);
    if (!group) {
      group = {
        bookId: item.bookId,
        bookTitle: normalizeText(item.bookTitle) || `Volume #${item.bookId}`,
        bookAuthor: normalizeText(item.bookAuthor) || 'Unknown Author',
        shareUrl: buildBookShareUrl(item.bookId, origin),
        items: [],
      };
      groupMap.set(item.bookId, group);
    }
    group.items.push(item);
  }

  const groups = Array.from(groupMap.values()).sort((a, b) =>
    a.bookTitle.localeCompare(b.bookTitle) || a.bookId - b.bookId
  );

  for (const group of groups) {
    group.items.sort(
      (a, b) =>
        a.chapterIndex - b.chapterIndex ||
        a.chapterPage - b.chapterPage ||
        String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
  }

  return { filtered, groups };
}

/**
 * Builds a deterministic, filesystem-safe filename for a Commonplace Notebook export.
 */
export function buildNotebookExportFilename(
  format: NotebookExportFormat,
  exportedAt: Date = new Date()
): string {
  return `bookarium-notebook-${formatIsoDate(exportedAt)}.${format}`;
}

function buildMarkdownDocument(groups: VolumeGroup[], highlightCount: number, dateLabel: string): string {
  const lines: string[] = [
    '# Bookarium Commonplace Notebook',
    '',
    `Exported ${dateLabel} · ${highlightCount} highlight${highlightCount === 1 ? '' : 's'} across ${groups.length} volume${groups.length === 1 ? '' : 's'}.`,
    '',
  ];

  for (const group of groups) {
    const safeTitle = escapeMarkdownAngles(group.bookTitle);
    const safeAuthor = escapeMarkdownAngles(group.bookAuthor);
    lines.push(`## ${safeTitle}`);
    lines.push(`*${safeAuthor}* · [Open on Bookarium](${group.shareUrl})`);
    lines.push('');

    for (const item of group.items) {
      const colorLabel = ANNOTATION_COLOR_CONFIG[item.color]?.label || item.color;
      const sourcePrefix = item.isFellow
        ? `Fellow (${escapeMarkdownAngles(normalizeText(item.fellowLabel) || 'Fellow Scholar')}) · `
        : '';
      lines.push(
        `### ${sourcePrefix}Section ${item.chapterIndex + 1}, Page ${item.chapterPage} · ${colorLabel}`
      );
      lines.push('');

      const quoteLines = normalizeText(item.selectedText).split('\n');
      for (const quoteLine of quoteLines) {
        lines.push(`> ${escapeMarkdownAngles(quoteLine)}`);
      }
      lines.push('');

      const cleanedNote = normalizeText(item.note);
      if (cleanedNote) {
        lines.push(`**Note:** ${escapeMarkdownAngles(cleanedNote)}`);
        lines.push('');
      }
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

function buildPlainTextDocument(groups: VolumeGroup[], highlightCount: number, dateLabel: string): string {
  const lines: string[] = [
    'BOOKARIUM COMMONPLACE NOTEBOOK',
    `Exported ${dateLabel} — ${highlightCount} highlight${highlightCount === 1 ? '' : 's'} across ${groups.length} volume${groups.length === 1 ? '' : 's'}.`,
    '',
  ];

  for (const group of groups) {
    lines.push('================================================================');
    lines.push(group.bookTitle);
    lines.push(`by ${group.bookAuthor}`);
    lines.push(`Link: ${group.shareUrl}`);
    lines.push('================================================================');
    lines.push('');

    for (const item of group.items) {
      const sourceTag = item.isFellow
        ? ` [${normalizeText(item.fellowLabel) || 'Fellow Scholar'}]`
        : '';
      const colorLabel = ANNOTATION_COLOR_CONFIG[item.color]?.label || item.color;
      lines.push(
        `"${normalizeText(item.selectedText)}"`
      );
      lines.push(
        `— ${group.bookAuthor}, ${group.bookTitle} (Section ${item.chapterIndex + 1}, Page ${item.chapterPage}) [${colorLabel}]${sourceTag}`
      );
      const cleanedNote = normalizeText(item.note);
      if (cleanedNote) {
        lines.push(`Note: ${cleanedNote}`);
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

const NOTEBOOK_HTML_CSS = `
html, body { margin: 0; padding: 0; }
.theme-radio { position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.notebook-page {
  --nb-bg: #fcfbf9;
  --nb-fg: #1f1b18;
  --nb-muted: #5c534a;
  --nb-card: #ffffff;
  --nb-border: rgba(31, 27, 24, 0.14);
  --nb-link: #8b3e22;
  --nb-pill-active-bg: #1f1b18;
  --nb-pill-active-fg: #fcfbf9;
  color-scheme: light;
  min-height: 100vh;
  background: var(--nb-bg);
  color: var(--nb-fg);
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.6;
}
#nb-theme-sepia:checked ~ .notebook-page {
  --nb-bg: #2b1d16;
  --nb-fg: #fef6eb;
  --nb-muted: #d6c3b0;
  --nb-card: rgba(255, 248, 238, 0.06);
  --nb-border: rgba(254, 246, 235, 0.2);
  --nb-link: #f59e0b;
  --nb-pill-active-bg: #f59e0b;
  --nb-pill-active-fg: #2b1d16;
  color-scheme: dark;
}
#nb-theme-dark:checked ~ .notebook-page {
  --nb-bg: #0e1117;
  --nb-fg: #e6dfd5;
  --nb-muted: #a89f94;
  --nb-card: rgba(255, 255, 255, 0.045);
  --nb-border: rgba(230, 223, 213, 0.18);
  --nb-link: #e09f67;
  --nb-pill-active-bg: #e09f67;
  --nb-pill-active-fg: #0e1117;
  color-scheme: dark;
}
#nb-theme-light:checked ~ .notebook-page label[for="nb-theme-light"],
#nb-theme-sepia:checked ~ .notebook-page label[for="nb-theme-sepia"],
#nb-theme-dark:checked ~ .notebook-page label[for="nb-theme-dark"] {
  background: var(--nb-pill-active-bg);
  color: var(--nb-pill-active-fg);
  border-color: var(--nb-pill-active-bg);
}
.nb-wrap { max-width: 780px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
.nb-switcher { display: flex; justify-content: flex-end; gap: 0.35rem; margin-bottom: 1.5rem; }
.nb-switcher label {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 0.32rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--nb-border);
  cursor: pointer;
}
.nb-eyebrow {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--nb-muted);
  margin: 0 0 0.35rem;
}
.nb-title { margin: 0 0 0.4rem; font-size: 2rem; line-height: 1.2; }
.nb-subtitle { margin: 0 0 2rem; color: var(--nb-muted); font-style: italic; }
.nb-volume { margin-bottom: 2.5rem; }
.nb-volume-head { border-bottom: 1px solid var(--nb-border); padding-bottom: 0.5rem; margin-bottom: 1rem; }
.nb-volume-head h2 { margin: 0; font-size: 1.35rem; }
.nb-volume-meta { font-size: 0.9rem; color: var(--nb-muted); margin-top: 0.25rem; }
.nb-volume-meta a { color: var(--nb-link); text-decoration: none; }
.nb-card {
  background: var(--nb-card);
  border: 1px solid var(--nb-border);
  border-left-width: 4px;
  border-radius: 10px;
  padding: 1rem 1.2rem;
  margin-bottom: 0.9rem;
}
.nb-meta {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  color: var(--nb-muted);
  margin-bottom: 0.55rem;
}
.nb-quote { margin: 0; font-size: 1.02rem; white-space: pre-wrap; }
.nb-note {
  margin: 0.75rem 0 0;
  padding-top: 0.65rem;
  border-top: 1px dashed var(--nb-border);
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 0.9rem;
  white-space: pre-wrap;
}
`.trim();

function buildHtmlDocument(
  groups: VolumeGroup[],
  highlightCount: number,
  dateLabel: string,
  theme: HtmlExportTheme
): string {
  const checkedLight = theme === 'light' ? ' checked' : '';
  const checkedSepia = theme === 'sepia' ? ' checked' : '';
  const checkedDark = theme === 'dark' ? ' checked' : '';

  const volumesHtml = groups
    .map((group) => {
      const cardsHtml = group.items
        .map((item) => {
          const accent = item.isFellow
            ? FELLOW_NOTEBOOK_CARD_TOKEN.cardTintHex
            : ANNOTATION_COLOR_CONFIG[item.color]?.cardTintHex || '#fbbf24';
          const colorLabel = ANNOTATION_COLOR_CONFIG[item.color]?.label || item.color;
          const metaParts = [
            item.isFellow
              ? escapeXmlText(normalizeText(item.fellowLabel) || 'Fellow Scholar')
              : null,
            `Section ${item.chapterIndex + 1}, Page ${item.chapterPage}`,
            escapeXmlText(colorLabel),
          ]
            .filter(Boolean)
            .join(' · ');
          const cleanedNote = normalizeText(item.note);
          const noteHtml = cleanedNote
            ? `\n          <p class="nb-note"><strong>Note:</strong> ${escapeXmlText(cleanedNote)}</p>`
            : '';

          return [
            `        <article class="nb-card" style="border-left-color: ${escapeXmlText(accent)};">`,
            `          <div class="nb-meta">${metaParts}</div>`,
            `          <blockquote class="nb-quote">${escapeXmlText(normalizeText(item.selectedText))}</blockquote>${noteHtml}`,
            `        </article>`,
          ].join('\n');
        })
        .join('\n');

      return [
        `      <section class="nb-volume">`,
        `        <header class="nb-volume-head">`,
        `          <h2>${escapeXmlText(group.bookTitle)}</h2>`,
        `          <div class="nb-volume-meta">${escapeXmlText(group.bookAuthor)} · <a href="${escapeXmlText(group.shareUrl)}" rel="noopener noreferrer">Open on Bookarium</a></div>`,
        `        </header>`,
        cardsHtml,
        `      </section>`,
      ].join('\n');
    })
    .join('\n');

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none';" />`,
    '  <title>Bookarium Commonplace Notebook</title>',
    `  <style>\n${NOTEBOOK_HTML_CSS}\n  </style>`,
    '</head>',
    '<body>',
    `  <input class="theme-radio" type="radio" name="nb-theme" id="nb-theme-light"${checkedLight} />`,
    `  <input class="theme-radio" type="radio" name="nb-theme" id="nb-theme-sepia"${checkedSepia} />`,
    `  <input class="theme-radio" type="radio" name="nb-theme" id="nb-theme-dark"${checkedDark} />`,
    '  <div class="notebook-page">',
    '    <main class="nb-wrap">',
    '      <div class="nb-switcher" role="group" aria-label="Theme">',
    '        <label for="nb-theme-light">Day</label>',
    '        <label for="nb-theme-sepia">Sepia</label>',
    '        <label for="nb-theme-dark">Dark</label>',
    '      </div>',
    '      <p class="nb-eyebrow">MARGINALIA &amp; REFLECTIONS</p>',
    '      <h1 class="nb-title">Bookarium Commonplace Notebook</h1>',
    `      <p class="nb-subtitle">Exported ${escapeXmlText(dateLabel)} · ${highlightCount} highlight${highlightCount === 1 ? '' : 's'} across ${groups.length} volume${groups.length === 1 ? '' : 's'}.</p>`,
    volumesHtml,
    '    </main>',
    '  </div>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/**
 * Compiles a portable read-only Commonplace Notebook document in `.md`, `.html`, or `.txt`.
 */
export function buildNotebookExportDocument(
  items: NotebookExportItem[],
  options: NotebookExportOptions
): BuiltNotebookExportResult {
  const includeFellows = Boolean(options.includeFellows);
  const exportedAt = options.exportedAt ?? new Date();
  const dateLabel = formatIsoDate(exportedAt);
  const { filtered, groups } = filterAndGroupItems(items, includeFellows, options.origin);
  const filename = buildNotebookExportFilename(options.format, exportedAt);

  if (options.format === 'html') {
    const theme = normalizeHtmlExportTheme(options.theme);
    return {
      content: buildHtmlDocument(groups, filtered.length, dateLabel, theme),
      filename,
      mimeType: 'text/html;charset=utf-8',
      highlightCount: filtered.length,
      volumeCount: groups.length,
    };
  }

  if (options.format === 'txt') {
    return {
      content: buildPlainTextDocument(groups, filtered.length, dateLabel),
      filename,
      mimeType: 'text/plain;charset=utf-8',
      highlightCount: filtered.length,
      volumeCount: groups.length,
    };
  }

  return {
    content: buildMarkdownDocument(groups, filtered.length, dateLabel),
    filename,
    mimeType: 'text/markdown;charset=utf-8',
    highlightCount: filtered.length,
    volumeCount: groups.length,
  };
}

/**
 * Builds and triggers a local client-side Blob download for the Commonplace Notebook.
 */
export function exportNotebookFile(
  items: NotebookExportItem[],
  options: NotebookExportOptions
): BuiltNotebookExportResult & { downloaded: boolean } {
  const built = buildNotebookExportDocument(items, options);
  const downloaded = triggerBlobDownload([built.content], built.mimeType, built.filename);
  return { ...built, downloaded };
}
