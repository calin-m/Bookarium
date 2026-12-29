/**
 * @module scripts/cut-release
 * @scope Deterministic SemVer release-cut CLI rolling `UNRELEASED` entries in `scripts/generate-changelog.js` into `ACTIVE_RELEASES[0]`, archiving overflow entries into `scripts/data/releases-archive.json`, and synchronizing the 6 versioned release files via `generate-changelog.js`.
 * @invariant Fail closed on empty `UNRELEASED`, validate explicit/inferred SemVer bump (`--auto`/`patch`/`minor`/`major`) and strict ISO dates (`YYYY-MM-DD`), never execute `git` subprocesses (`Rule 5`), and write strictly to hardcoded `scripts/generate-changelog.js` and `scripts/data/releases-archive.json` paths (zero dynamic CLI path writes).
 * @rationale Separating day-to-day `[Unreleased]` accumulation from intentional SemVer release cuts eliminates phantom patch bumps while letting guarded CI (`release.yml`) automatically tag and publish real releases after `CI Pipeline` passes on `master` (`workflow_run`).
 * @adr ADR-079
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_ARCHIVE_KEEP = 25;
const SECTION_ORDER = ['Added', 'Changed', 'Refactored', 'Fixed', 'Security'];
const ROOT_DIR = path.resolve(__dirname, '..');
const CHANGELOG_SCRIPT_PATH = path.join(ROOT_DIR, 'scripts', 'generate-changelog.js');
const ARCHIVE_JSON_PATH = path.join(ROOT_DIR, 'scripts', 'data', 'releases-archive.json');

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Parses CLI flags for `npm run release:cut`.
 */
function parseCutReleaseArgs(argv = []) {
  const args = Array.isArray(argv) ? argv : [];
  let bumpType = 'auto';
  let explicitBumpSeen = false;
  let title = '';
  let date = null;
  let archiveKeep = DEFAULT_ARCHIVE_KEEP;
  let dryRun = false;
  let help = false;

  for (const rawArg of args) {
    const arg = String(rawArg || '').trim();
    if (!arg) continue;
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--auto') {
      if (explicitBumpSeen) {
        throw new Error('Specify only one bump mode (--auto, patch, minor, or major).');
      }
      bumpType = 'auto';
      explicitBumpSeen = true;
    } else if (arg === 'patch' || arg === 'minor' || arg === 'major') {
      if (explicitBumpSeen) {
        throw new Error('Specify only one bump mode (--auto, patch, minor, or major).');
      }
      bumpType = arg;
      explicitBumpSeen = true;
    } else if (arg.startsWith('--title=')) {
      title = arg.slice('--title='.length).trim();
    } else if (arg.startsWith('--date=')) {
      const candidate = arg.slice('--date='.length).trim();
      if (!isValidIsoDate(candidate)) {
        throw new Error(`Invalid --date value "${candidate}" (expected valid YYYY-MM-DD).`);
      }
      date = candidate;
    } else if (arg.startsWith('--archive-keep=')) {
      const rawNum = arg.slice('--archive-keep='.length).trim();
      if (!/^\d+$/.test(rawNum)) {
        throw new Error(`Invalid --archive-keep value "${rawNum}" (expected non-negative integer).`);
      }
      archiveKeep = Number.parseInt(rawNum, 10);
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  return {
    bumpType,
    title,
    date: date || getTodayIsoDate(),
    archiveKeep,
    dryRun,
    help,
  };
}

/**
 * Computes the next SemVer string for `patch`, `minor`, or `major`.
 */
function computeNextSemVer(currentVersion, bumpType) {
  const clean = String(currentVersion || '').trim().replace(/^v/i, '');
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) {
    throw new Error(`Invalid current SemVer version "${currentVersion}" (expected MAJOR.MINOR.PATCH).`);
  }
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  const patch = Number.parseInt(match[3], 10);

  if (bumpType === 'major') return `${major + 1}.0.0`;
  if (bumpType === 'minor') return `${major}.${minor + 1}.0`;
  if (bumpType === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unsupported bump type "${bumpType}" (expected patch, minor, or major).`);
}

/**
 * Infers `minor` when `UNRELEASED.sections.Added` contains entries, otherwise `patch`.
 */
function inferBumpFromUnreleased(unreleased) {
  const added = unreleased && unreleased.sections && unreleased.sections.Added;
  if (Array.isArray(added) && added.some((item) => typeof item === 'string' && item.trim().length > 0)) {
    return 'minor';
  }
  return 'patch';
}

/**
 * Returns true when `UNRELEASED` contains at least one non-empty changelog bullet.
 */
function hasUnreleasedEntries(unreleased) {
  if (!unreleased || typeof unreleased !== 'object' || !unreleased.sections) return false;
  return Object.values(unreleased.sections).some(
    (items) => Array.isArray(items) && items.some((item) => typeof item === 'string' && item.trim().length > 0)
  );
}

/**
 * Builds a Keep a Changelog release entry from `UNRELEASED`.
 */
function buildReleaseEntryFromUnreleased(unreleased, { version, date, title = '' }) {
  if (!hasUnreleasedEntries(unreleased)) {
    throw new Error('Cannot cut a release: UNRELEASED in scripts/generate-changelog.js has no entries.');
  }
  const cleanVersion = String(version || '').trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(cleanVersion)) {
    throw new Error(`Invalid target release version "${version}" (expected MAJOR.MINOR.PATCH).`);
  }
  if (!isValidIsoDate(date)) {
    throw new Error(`Invalid release date "${date}" (expected YYYY-MM-DD).`);
  }

  const sections = {};
  const orderedKeys = [
    ...SECTION_ORDER,
    ...Object.keys(unreleased.sections).filter((key) => !SECTION_ORDER.includes(key)),
  ];

  for (const key of orderedKeys) {
    const rawItems = unreleased.sections[key];
    if (!Array.isArray(rawItems)) continue;
    const cleaned = rawItems
      .filter((item) => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
    if (cleaned.length > 0) {
      sections[key] = cleaned;
    }
  }

  const resolvedTitle =
    String(title || '').trim() ||
    String(unreleased.title || '').trim() ||
    `Release v${cleanVersion}`;

  return {
    version: cleanVersion,
    date,
    title: resolvedTitle,
    sections,
  };
}

const JS_ESCAPE_MAP = {
  '\\': '\\\\',
  "'": "\\'",
  '\r': '\\r',
  '\n': '\\n',
};

function formatJsStringLiteral(str) {
  return `'${String(str).replace(/[\\'\r\n]/g, (ch) => JS_ESCAPE_MAP[ch])}'`;
}

function formatReleaseEntryJs(entry) {
  const lines = [
    '  {',
    `    version: ${formatJsStringLiteral(entry.version)},`,
    `    date: ${formatJsStringLiteral(entry.date)},`,
    `    title: ${formatJsStringLiteral(entry.title)},`,
    '    sections: {',
  ];

  for (const [sectionName, items] of Object.entries(entry.sections || {})) {
    const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(sectionName)
      ? sectionName
      : formatJsStringLiteral(sectionName);
    lines.push(`      ${safeKey}: [`);
    for (const item of items) {
      lines.push(`        ${formatJsStringLiteral(item)},`);
    }
    lines.push('      ],');
  }

  lines.push('    },');
  lines.push('  },');
  return lines.join('\n');
}

function buildEmptyUnreleasedBlock() {
  return [
    'const UNRELEASED = {',
    "  title: '',",
    '  sections: {',
    '    Added: [],',
    '    Changed: [],',
    '    Refactored: [],',
    '    Fixed: [],',
    '    Security: [],',
    '  },',
    '};',
  ].join('\n');
}

/**
 * Rewrites `generate-changelog.js` source text deterministically: clears `UNRELEASED`,
 * prepends `releaseEntry` to `ACTIVE_RELEASES`, and optionally archives overflow entries.
 */
function applyReleaseCutToChangelogSource(
  sourceText,
  { releaseEntry, activeReleases, archivedReleases = [], archiveKeep = DEFAULT_ARCHIVE_KEEP }
) {
  const eol = String(sourceText).includes('\r\n') ? '\r\n' : '\n';
  const normalized = String(sourceText).replace(/\r\n/g, '\n');

  const unreleasedStart = normalized.indexOf('const UNRELEASED = {');
  if (unreleasedStart === -1) {
    throw new Error('Could not locate "const UNRELEASED = {" in scripts/generate-changelog.js.');
  }
  const activeDeclIdx = normalized.indexOf('const ACTIVE_RELEASES = [', unreleasedStart);
  if (activeDeclIdx === -1) {
    throw new Error('Could not locate "const ACTIVE_RELEASES = [" after UNRELEASED in scripts/generate-changelog.js.');
  }
  const unreleasedEnd = normalized.indexOf('\n};', unreleasedStart);
  if (unreleasedEnd === -1 || unreleasedEnd > activeDeclIdx) {
    throw new Error('Could not locate closing "};" for UNRELEASED block in scripts/generate-changelog.js.');
  }

  const activeEndMarker = '\n];\n\nconst RELEASES = [...ACTIVE_RELEASES, ...ARCHIVED_RELEASES];';
  const activeEndIdx = normalized.indexOf(activeEndMarker, activeDeclIdx);
  if (activeEndIdx === -1) {
    throw new Error('Could not locate closing "];" for ACTIVE_RELEASES block in scripts/generate-changelog.js.');
  }

  const nextActiveAll = [releaseEntry, ...(Array.isArray(activeReleases) ? activeReleases : [])];
  let keptActive = nextActiveAll;
  let newlyArchived = [];

  if (archiveKeep > 0 && nextActiveAll.length > archiveKeep) {
    keptActive = nextActiveAll.slice(0, archiveKeep);
    newlyArchived = nextActiveAll.slice(archiveKeep);
  }

  const nextActiveBlock = [
    'const ACTIVE_RELEASES = [',
    keptActive.map((entry) => formatReleaseEntryJs(entry)).join('\n'),
    '];',
  ].join('\n');

  const betweenUnreleasedAndActive = normalized.slice(unreleasedEnd + 3, activeDeclIdx);
  const rebuilt =
    normalized.slice(0, unreleasedStart) +
    buildEmptyUnreleasedBlock() +
    betweenUnreleasedAndActive +
    nextActiveBlock +
    normalized.slice(activeEndIdx + 2);

  return {
    nextSource: eol === '\r\n' ? rebuilt.replace(/\n/g, '\r\n') : rebuilt,
    nextArchive: [...newlyArchived, ...(Array.isArray(archivedReleases) ? archivedReleases : [])],
    archivedCount: newlyArchived.length,
    activeCount: keptActive.length,
  };
}

function formatUsage() {
  return [
    'Usage: npm run release:cut -- [patch|minor|major|--auto] [options]',
    '',
    'Options:',
    '  --auto                 Infer bump from UNRELEASED (minor if Added has items, else patch) [default]',
    '  --title="Title"        Explicit release heading title',
    '  --date=YYYY-MM-DD      Explicit ISO release date (defaults to today UTC)',
    `  --archive-keep=N       Keep N newest entries in ACTIVE_RELEASES (default ${DEFAULT_ARCHIVE_KEEP}; 0 disables archiving)`,
    '  --dry-run              Print the planned release without writing any files',
    '  --help, -h             Show this help message',
  ].join('\n');
}

function runCutReleaseCli(argv = process.argv.slice(2)) {
  const opts = parseCutReleaseArgs(argv);
  if (opts.help) {
    console.log(formatUsage());
    return;
  }

  const changelogModule = require('./generate-changelog');
  const { UNRELEASED, ACTIVE_RELEASES } = changelogModule;
  if (!hasUnreleasedEntries(UNRELEASED)) {
    throw new Error('UNRELEASED has no entries. Add changelog bullets to UNRELEASED in scripts/generate-changelog.js first.');
  }

  const currentVersion =
    ACTIVE_RELEASES && ACTIVE_RELEASES[0] && ACTIVE_RELEASES[0].version
      ? ACTIVE_RELEASES[0].version
      : JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8')).version;
  const resolvedBump =
    opts.bumpType === 'auto' ? inferBumpFromUnreleased(UNRELEASED) : opts.bumpType;
  const nextVersion = computeNextSemVer(currentVersion, resolvedBump);
  const releaseEntry = buildReleaseEntryFromUnreleased(UNRELEASED, {
    version: nextVersion,
    date: opts.date,
    title: opts.title,
  });

  const existingSource = fs.readFileSync(CHANGELOG_SCRIPT_PATH, 'utf-8');
  const archivedReleases = fs.existsSync(ARCHIVE_JSON_PATH)
    ? JSON.parse(fs.readFileSync(ARCHIVE_JSON_PATH, 'utf-8'))
    : [];

  const result = applyReleaseCutToChangelogSource(existingSource, {
    releaseEntry,
    activeReleases: ACTIVE_RELEASES,
    archivedReleases,
    archiveKeep: opts.archiveKeep,
  });

  const bulletCount = Object.values(releaseEntry.sections).flat().length;
  if (opts.dryRun) {
    console.log(`✔ [DRY-RUN] Release cut preview: v${currentVersion} -> v${nextVersion} (${resolvedBump})`);
    console.log(`  Date: ${releaseEntry.date}`);
    console.log(`  Title: ${releaseEntry.title}`);
    console.log(`  Bullets: ${bulletCount} across ${Object.keys(releaseEntry.sections).join(', ')}`);
    console.log(`  ACTIVE_RELEASES after cut: ${result.activeCount} (archived: ${result.archivedCount})`);
    return;
  }

  fs.writeFileSync(CHANGELOG_SCRIPT_PATH, result.nextSource, 'utf-8');
  if (result.archivedCount > 0) {
    fs.writeFileSync(ARCHIVE_JSON_PATH, `${JSON.stringify(result.nextArchive, null, 2)}\n`, 'utf-8');
  }

  const resolvedChangelogModulePath = require.resolve('./generate-changelog');
  delete require.cache[resolvedChangelogModulePath];
  const freshChangelog = require('./generate-changelog');
  freshChangelog.syncReleaseVersionFiles();
  freshChangelog.generateChangelog();
  freshChangelog.syncReadmeLatestRelease();

  console.log(`✔ [SUCCESS] Cut release v${nextVersion} (${resolvedBump}, ${bulletCount} bullets, archived ${result.archivedCount}).`);
  console.log('Next steps:');
  console.log('  1. Run: npm run docs:sync:fast');
  console.log('  2. Commit and push to master — CI Pipeline verifies and release.yml automatically tags and publishes v' + nextVersion + '.');
}

if (require.main === module) {
  try {
    runCutReleaseCli(process.argv.slice(2));
  } catch (err) {
    console.error(`✖ [FAIL] ${err && err.message ? err.message : String(err)}`);
    process.exit(1);
  }
}

module.exports = {
  DEFAULT_ARCHIVE_KEEP,
  parseCutReleaseArgs,
  computeNextSemVer,
  inferBumpFromUnreleased,
  hasUnreleasedEntries,
  buildReleaseEntryFromUnreleased,
  formatJsStringLiteral,
  formatReleaseEntryJs,
  applyReleaseCutToChangelogSource,
  runCutReleaseCli,
};
