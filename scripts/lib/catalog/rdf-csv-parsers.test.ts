// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const parsers = require('./rdf-csv-parsers');

describe('scripts/lib/catalog/rdf-csv-parsers', () => {
  it('parses years including BCE and rejects invalid strings', () => {
    expect(parsers.parseYear('1813')).toBe(1813);
    expect(parsers.parseYear('450 BCE')).toBe(-450);
    expect(parsers.parseYear('unknown')).toBeNull();
  });

  it('parses contributors and enforces fail-closed RDF rights clearance', () => {
    const parsed = parsers.parseContributors('Austen, Jane, 1775-1817');
    expect(parsed.authors[0]).toMatchObject({ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 });

    expect(parsers.isRdfCopyrightedNotice('Public domain in the USA.')).toBe(false);
    expect(parsers.isRdfCopyrightedNotice('Not copyrighted in the United States.')).toBe(false);
    expect(parsers.isRdfCopyrightedNotice('Public domain; free of copyright restrictions.')).toBe(false);
    expect(parsers.isRdfCopyrightedNotice('Copyrighted. Read the copyright notice.')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('Some ambiguous notice')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('Not in the public domain in the USA.')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('No longer in the public domain.')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('Outside the public domain.')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('Not public domain.')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('Copyrighted in the USA; public domain elsewhere.')).toBe(true);
    expect(parsers.isRdfCopyrightedNotice('Public domain text, but notes are copyrighted.')).toBe(true);
  });

  it('resolves effective book format honoring preferred formats and fallback flag', () => {
    expect(
      parsers.resolveEffectiveBookFormat({
        rdfFormat: 'txt',
        pgFormats: ['txt', 'epub'],
        formatOptions: { formats: new Set(['txt']), autoFallback: true },
      })
    ).toBe('txt');
    expect(
      parsers.resolveEffectiveBookFormat({
        rdfFormat: 'epub',
        pgFormats: ['epub'],
        formatOptions: { formats: new Set(['txt']), autoFallback: true },
      })
    ).toBe('epub');
    expect(
      parsers.resolveEffectiveBookFormat({
        rdfFormat: 'epub',
        pgFormats: ['epub'],
        formatOptions: { formats: new Set(['txt']), autoFallback: false },
      })
    ).toBe('none');
  });

  it('detects leading HTML outage payloads and computes file SHA-256 digests', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-rdf-parsers-'));
    try {
      const htmlPath = path.join(tmpDir, 'outage.gz');
      fs.writeFileSync(htmlPath, '  <!DOCTYPE html><html>503</html>', 'utf8');
      expect(parsers.isFileLeadingBytesHtml(htmlPath)).toBe(true);

      const binPath = path.join(tmpDir, 'data.txt');
      fs.writeFileSync(binPath, 'hello', 'utf8');
      expect(parsers.isFileLeadingBytesHtml(binPath)).toBe(false);
      expect(await parsers.computeFileSha256Hex(binPath)).toBe(
        '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('streams CSV records accurately including quoted commas', async () => {
    const records: string[][] = [];
    const csv = 'Text#,Title,Authors\n1342,"Pride, Prejudice","Austen, Jane"\n';
    await parsers.parseCsvStreamRecords(Readable.from([csv]), async (row: string[]) => {
      records.push(row);
    });
    expect(records).toEqual([['1342', 'Pride, Prejudice', 'Austen, Jane']]);
  });
});
