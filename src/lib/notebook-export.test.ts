import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildNotebookExportFilename,
  buildNotebookExportDocument,
  exportNotebookFile,
  type NotebookExportItem,
} from './notebook-export';
import * as exportRunner from '@/lib/book-export-runner';

const samplePersonalItem: NotebookExportItem = {
  id: 'ann-1',
  bookId: 1342,
  bookTitle: 'Pride & Prejudice <Annotated>',
  bookAuthor: 'Jane Austen',
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'It is a truth universally acknowledged,\r\nthat a single man\u0007 must be in want of a wife.',
  color: 'yellow',
  note: 'Opening irony <script>alert(1)</script>\r\nSecond line',
  createdAt: '2027-01-01T10:00:00.000Z',
  isFellow: false,
};

const sampleFellowItem: NotebookExportItem = {
  id: 'fellow-1',
  bookId: 1342,
  bookTitle: 'Pride & Prejudice <Annotated>',
  bookAuthor: 'Jane Austen',
  chapterIndex: 1,
  chapterPage: 4,
  selectedText: 'She is tolerable, but not handsome enough to tempt me.',
  color: 'sky',
  note: 'Darcy being prickly',
  createdAt: '2027-01-01T11:00:00.000Z',
  isFellow: true,
  fellowLabel: 'Alice (@alice)',
};

describe('notebook-export', () => {
  const fixedDate = new Date('2027-01-01T12:00:00.000Z');

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds deterministic filenames with UTC ISO dates', () => {
    expect(buildNotebookExportFilename('md', fixedDate)).toBe('bookarium-notebook-2027-01-01.md');
    expect(buildNotebookExportFilename('html', fixedDate)).toBe('bookarium-notebook-2027-01-01.html');
    expect(buildNotebookExportFilename('txt', fixedDate)).toBe('bookarium-notebook-2027-01-01.txt');
  });

  it('excludes fellow symposium marginalia by default and includes it only on explicit opt-in', () => {
    const defaultExport = buildNotebookExportDocument([samplePersonalItem, sampleFellowItem], {
      format: 'md',
      exportedAt: fixedDate,
      origin: 'https://bookarium.vercel.app',
    });
    expect(defaultExport.highlightCount).toBe(1);
    expect(defaultExport.volumeCount).toBe(1);
    expect(defaultExport.content).not.toContain('Alice (@alice)');
    expect(defaultExport.content).not.toContain('She is tolerable');

    const optedIn = buildNotebookExportDocument([samplePersonalItem, sampleFellowItem], {
      format: 'md',
      includeFellows: true,
      exportedAt: fixedDate,
      origin: 'https://bookarium.vercel.app',
    });
    expect(optedIn.highlightCount).toBe(2);
    expect(optedIn.content).toContain('Alice (@alice)');
    expect(optedIn.content).toContain('She is tolerable');
  });

  it('normalizes CRLF/control chars, prefixes every Markdown quote line, escapes angle brackets, and emits canonical share links', () => {
    const result = buildNotebookExportDocument([samplePersonalItem], {
      format: 'md',
      exportedAt: fixedDate,
      origin: 'https://bookarium.vercel.app',
    });
    expect(result.mimeType).toBe('text/markdown;charset=utf-8');
    expect(result.content).not.toContain('\r\n');
    expect(result.content).not.toContain('\u0007');
    expect(result.content).not.toContain('<script>');
    expect(result.content).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result.content).toContain('## Pride & Prejudice &lt;Annotated&gt;');
    expect(result.content).toContain('> It is a truth universally acknowledged,\n> that a single man must be in want of a wife.');
    expect(result.content).toContain('[Open on Bookarium](https://bookarium.vercel.app/read/1342)');
  });

  it('emits sandboxed standalone HTML with strict CSP, zero <script> tags, XML escaping, and theme seeding', () => {
    const sepiaResult = buildNotebookExportDocument([samplePersonalItem], {
      format: 'html',
      theme: 'sepia',
      exportedAt: fixedDate,
      origin: 'https://bookarium.vercel.app',
    });
    expect(sepiaResult.mimeType).toBe('text/html;charset=utf-8');
    expect(sepiaResult.content).not.toMatch(/<script\b/i);
    expect(sepiaResult.content).toContain(
      `content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none';"`
    );
    expect(sepiaResult.content).toContain('id="nb-theme-sepia" checked');
    expect(sepiaResult.content).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(sepiaResult.content).toContain('Pride &amp; Prejudice &lt;Annotated&gt;');
    expect(sepiaResult.content).toContain('https://bookarium.vercel.app/read/1342');
  });

  it('formats plain-text archival citations and delegates Blob download cleanly', () => {
    const spy = vi.spyOn(exportRunner, 'triggerBlobDownload').mockReturnValue(true);
    const result = exportNotebookFile([samplePersonalItem], {
      format: 'txt',
      exportedAt: fixedDate,
      origin: 'https://bookarium.vercel.app',
    });
    expect(result.downloaded).toBe(true);
    expect(result.mimeType).toBe('text/plain;charset=utf-8');
    expect(result.content).toContain('— Jane Austen, Pride & Prejudice <Annotated> (Section 1, Page 1) [Yellow]');
    expect(result.content).toContain('Link: https://bookarium.vercel.app/read/1342');
    expect(spy).toHaveBeenCalledWith(
      [result.content],
      'text/plain;charset=utf-8',
      'bookarium-notebook-2027-01-01.txt'
    );
  });
});
