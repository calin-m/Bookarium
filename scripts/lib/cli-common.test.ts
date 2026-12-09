// @vitest-environment node
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const cliCommon = require('./cli-common');

describe('scripts/lib/cli-common', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('exposes the canonical 27 priority Hero book IDs and codepoint sorting', () => {
    expect(cliCommon.PRIORITY_HERO_BOOK_IDS).toHaveLength(27);
    expect(cliCommon.PRIORITY_HERO_BOOK_ID_SET.size).toBe(27);
    expect(cliCommon.PRIORITY_HERO_BOOK_ID_SET.has(1342)).toBe(true);
    expect(cliCommon.PRIORITY_HERO_BOOK_ID_SET.has(76)).toBe(true);

    expect(['Z', 'a', 'B'].sort(cliCommon.compareCodepoint)).toEqual(['B', 'Z', 'a']);
    expect(cliCommon.compareCodepoint('abc', 'abc')).toBe(0);
  });

  it('loads .env.local then .env without overriding existing process env variables', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-cli-env-'));
    tempDirs.push(dir);

    fs.writeFileSync(
      path.join(dir, '.env.local'),
      ['# comment', 'FOO_TEST_VAR="from-local"', "BAR_TEST_VAR='single-quoted'"].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, '.env'),
      ['FOO_TEST_VAR=from-dot-env', 'BAZ_TEST_VAR=from-dot-env'].join('\n'),
      'utf8'
    );

    const prevFoo = process.env.EXISTING_TEST_VAR;
    process.env.EXISTING_TEST_VAR = 'from-process';
    try {
      const env = cliCommon.loadEnv(dir);
      expect(env.EXISTING_TEST_VAR).toBe('from-process');
      expect(env.FOO_TEST_VAR).toBe('from-local');
      expect(env.BAR_TEST_VAR).toBe('single-quoted');
      expect(env.BAZ_TEST_VAR).toBe('from-dot-env');
    } finally {
      if (prevFoo === undefined) delete process.env.EXISTING_TEST_VAR;
      else process.env.EXISTING_TEST_VAR = prevFoo;
    }
  });

  it('escapes Markdown table cells and writes GitHub step summaries strictly and best-effort', () => {
    expect(cliCommon.escapeMarkdownCell('A | B <C>\n[D]\\`E`')).toBe(
      'A \\| B \\<C\\> \\[D\\]\\\\\\`E\\`'
    );
    expect(cliCommon.escapeMarkdownCell(null)).toBe('');

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-cli-summary-'));
    tempDirs.push(dir);
    const summaryPath = path.join(dir, 'summary.md');

    expect(cliCommon.appendStepSummary('', 'ignored')).toBe(false);
    expect(cliCommon.appendStepSummary(summaryPath, '')).toBe(false);
    expect(cliCommon.appendStepSummary(summaryPath, 'Line 1\n')).toBe(true);

    expect(cliCommon.appendStepSummaryBestEffort('', 'ignored')).toBe(false);
    expect(
      cliCommon.appendStepSummaryBestEffort(summaryPath, 'Line 2', { trailingNewline: true })
    ).toBe(true);
    expect(
      cliCommon.appendStepSummaryBestEffort(summaryPath, 'Line 3', { trailingNewline: false })
    ).toBe(true);

    expect(fs.readFileSync(summaryPath, 'utf8')).toBe('Line 1\nLine 2\nLine 3');

    const errorLogger = { error: vi.fn() };
    const failingFs = {
      appendFileSync: () => {
        throw new Error('disk full');
      },
    };
    expect(
      cliCommon.appendStepSummaryBestEffort(summaryPath, 'Line 4', {
        logger: errorLogger,
        logPrefix: '[Test Prefix]',
        fsImpl: failingFs,
      })
    ).toBe(false);
    expect(errorLogger.error).toHaveBeenCalledWith(
      '[Test Prefix] Could not write GitHub step summary: disk full'
    );
  });

  it('computes conservative Berne Art. 7bis lifespan bounds cleanly', () => {
    expect(cliCommon.computeLifespanBounds([], [])).toEqual({ maxDeath: null, minBirth: null });

    expect(
      cliCommon.computeLifespanBounds(
        [{ name: 'Author A', birth_year: 1775, death_year: 1817 }],
        [{ name: 'Translator B', birth_year: 1850, death_year: 1920 }]
      )
    ).toEqual({ maxDeath: 1920, minBirth: 1775 });

    // Birth-only contributor uses birth + 100 conservative longevity cap
    expect(
      cliCommon.computeLifespanBounds([{ name: 'Author C', birth_year: 1820 }])
    ).toEqual({ maxDeath: 1920, minBirth: 1820 });

    // Missing both birth & death on any contributor yields indeterminate maxDeath (null)
    expect(
      cliCommon.computeLifespanBounds(
        [{ name: 'Author A', birth_year: 1775, death_year: 1817 }],
        [{ name: 'Unknown Translator' }]
      )
    ).toEqual({ maxDeath: null, minBirth: 1775 });
  });

  it('resolves site origin fallbacks, repository URLs, and descriptive User-Agent strings', () => {
    expect(cliCommon.resolveSiteOriginFallback({})).toBe('https://bookarium.vercel.app');
    expect(
      cliCommon.resolveSiteOriginFallback({
        NEXT_PUBLIC_SITE_URL: 'https://library.example.org/app/',
      })
    ).toBe('https://library.example.org');
    expect(
      cliCommon.resolveSiteOriginFallback({
        NEXT_PUBLIC_SITE_URL: 'ftp://invalid.example.org',
        VERCEL_PROJECT_PRODUCTION_URL: 'bookarium-prod.vercel.app',
      })
    ).toBe('https://bookarium-prod.vercel.app');

    expect(
      cliCommon.resolveRepositoryOrSiteUrl({
        GITHUB_REPOSITORY: 'owner/bookarium',
      })
    ).toBe('https://github.com/owner/bookarium');
    expect(
      cliCommon.resolveRepositoryOrSiteUrl({
        VERCEL_GIT_REPO_OWNER: 'my-org',
        VERCEL_GIT_REPO_SLUG: 'bookarium',
      })
    ).toBe('https://github.com/my-org/bookarium');

    expect(
      cliCommon.formatBookariumUserAgent('Bookarium/2.9', {
        BOOKARIUM_REPO_URL: 'https://github.com/test/bookarium',
        GUTENBERG_CONTACT_EMAIL: 'ops@example.com',
      })
    ).toBe('Bookarium/2.9 (+https://github.com/test/bookarium; ops@example.com)');

    expect(
      cliCommon.formatBookariumUserAgent('Bookarium-Gatekeeper/1.0', {
        BOOKARIUM_REPO_URL: 'https://github.com/test/bookarium',
      })
    ).toBe('Bookarium-Gatekeeper/1.0 (+https://github.com/test/bookarium)');
  });
});
