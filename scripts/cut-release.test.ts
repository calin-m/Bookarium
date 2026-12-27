// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const cutRelease = require('./cut-release.js');

describe('scripts/cut-release', () => {
  it('parses CLI flags and validates bump modes, dates, and archive limits', () => {
    const defaults = cutRelease.parseCutReleaseArgs([]);
    expect(defaults.bumpType).toBe('auto');
    expect(defaults.archiveKeep).toBe(cutRelease.DEFAULT_ARCHIVE_KEEP);
    expect(defaults.dryRun).toBe(false);
    expect(defaults.help).toBe(false);
    expect(defaults.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const explicit = cutRelease.parseCutReleaseArgs([
      'minor',
      '--title=Release Automation Overhaul',
      '--date=2026-12-27',
      '--archive-keep=10',
      '--dry-run',
    ]);
    expect(explicit).toEqual({
      bumpType: 'minor',
      title: 'Release Automation Overhaul',
      date: '2026-12-27',
      archiveKeep: 10,
      dryRun: true,
      help: false,
    });

    expect(cutRelease.parseCutReleaseArgs(['--help']).help).toBe(true);
    expect(() => cutRelease.parseCutReleaseArgs(['minor', 'patch'])).toThrow(/only one bump mode/i);
    expect(() => cutRelease.parseCutReleaseArgs(['--date=2026-02-31'])).toThrow(/Invalid --date/i);
    expect(() => cutRelease.parseCutReleaseArgs(['--archive-keep=-1'])).toThrow(/Invalid --archive-keep/i);
    expect(() => cutRelease.parseCutReleaseArgs(['--bogus'])).toThrow(/Unknown argument/i);
  });

  it('computes SemVer bumps and infers minor vs patch from UNRELEASED', () => {
    expect(cutRelease.computeNextSemVer('2.9.205', 'patch')).toBe('2.9.206');
    expect(cutRelease.computeNextSemVer('2.9.205', 'minor')).toBe('2.10.0');
    expect(cutRelease.computeNextSemVer('v2.9.205', 'major')).toBe('3.0.0');
    expect(() => cutRelease.computeNextSemVer('2.9', 'patch')).toThrow(/Invalid current SemVer/i);

    expect(
      cutRelease.inferBumpFromUnreleased({
        sections: { Added: ['New feature'], Fixed: [] },
      })
    ).toBe('minor');
    expect(
      cutRelease.inferBumpFromUnreleased({
        sections: { Added: [], Changed: ['Tweaked behavior'], Fixed: ['Bug fix'] },
      })
    ).toBe('patch');
  });

  it('validates non-empty UNRELEASED and constructs normalized release entries', () => {
    const empty = { title: '', sections: { Added: [], Changed: [], Fixed: [] } };
    expect(cutRelease.hasUnreleasedEntries(empty)).toBe(false);
    expect(() =>
      cutRelease.buildReleaseEntryFromUnreleased(empty, {
        version: '2.10.0',
        date: '2026-12-27',
      })
    ).toThrow(/no entries/i);

    const entry = cutRelease.buildReleaseEntryFromUnreleased(
      {
        title: '',
        sections: {
          Added: ['  Added automated cut script.  ', '   '],
          Changed: [],
          Fixed: ['Fixed catalog-cache latest flag.'],
        },
      },
      { version: '2.10.0', date: '2026-12-27', title: 'Release Pipeline' }
    );
    expect(entry).toEqual({
      version: '2.10.0',
      date: '2026-12-27',
      title: 'Release Pipeline',
      sections: {
        Added: ['Added automated cut script.'],
        Fixed: ['Fixed catalog-cache latest flag.'],
      },
    });
  });

  it('rewrites generate-changelog.js source, clears UNRELEASED, and archives overflow entries', () => {
    const source = [
      'const UNRELEASED = {',
      "  title: 'Pending',",
      '  sections: {',
      "    Added: ['New item'],",
      '    Changed: [],',
      '    Refactored: [],',
      '    Fixed: [],',
      '    Security: [],',
      '  },',
      '};',
      '',
      'const ACTIVE_RELEASES = [',
      '  {',
      "    version: '2.9.205',",
      "    date: '2026-12-26',",
      "    title: 'Old One',",
      '    sections: {',
      "      Added: ['Old bullet 1'],",
      '    },',
      '  },',
      '  {',
      "    version: '2.9.204',",
      "    date: '2026-12-25',",
      "    title: 'Old Two',",
      '    sections: {',
      "      Fixed: ['Old bullet 2'],",
      '    },',
      '  },',
      '];',
      '',
      'const RELEASES = [...ACTIVE_RELEASES, ...ARCHIVED_RELEASES];',
    ].join('\n');

    const activeReleases = [
      { version: '2.9.205', date: '2026-12-26', title: 'Old One', sections: { Added: ['Old bullet 1'] } },
      { version: '2.9.204', date: '2026-12-25', title: 'Old Two', sections: { Fixed: ['Old bullet 2'] } },
    ];
    const releaseEntry = {
      version: '2.10.0',
      date: '2026-12-27',
      title: "Automate 'Cut' Pipeline",
      sections: { Added: ['New item'] },
    };

    const res = cutRelease.applyReleaseCutToChangelogSource(source, {
      releaseEntry,
      activeReleases,
      archivedReleases: [{ version: '2.9.203', date: '2026-12-24', title: 'Older', sections: {} }],
      archiveKeep: 2,
    });

    expect(res.activeCount).toBe(2);
    expect(res.archivedCount).toBe(1);
    expect(res.nextArchive.map((r: { version: string }) => r.version)).toEqual(['2.9.204', '2.9.203']);
    expect(res.nextSource).toContain('Added: [],');
    expect(res.nextSource).toContain("version: '2.10.0'");
    expect(res.nextSource).toContain("title: 'Automate \\'Cut\\' Pipeline'");
    expect(res.nextSource).not.toContain("version: '2.9.204'");

    expect(() =>
      cutRelease.applyReleaseCutToChangelogSource('const NO_MARKERS = true;\n', {
        releaseEntry,
        activeReleases: [],
      })
    ).toThrow(/Could not locate/i);
  });
});
