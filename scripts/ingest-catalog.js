#!/usr/bin/env node
/**
 * Bookarium — Curated Gutenberg Starter Seed Generator
 *
 * @module scripts/ingest-catalog
 * @scope Offline SQL starter seed generator compiling idempotent `supabase/seed_books.sql` from `CURATED_CLASSICS` (with `--with-content` live Gutenberg mirror scraping retired under ADR-084).
 * @invariant Retire legacy `--pages=N` Gutendex pagination and `--with-content` Project Gutenberg HTTP text scraping safely while emitting idempotent PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` seed scripts without requiring network credentials for `--dry-run`.
 * @invariant Construct dynamic User-Agent headers via `resolveIngestUserAgent` honoring `NEXT_PUBLIC_GITHUB_REPO`, `BOOKARIUM_REPO_URL`, `GITHUB_REPOSITORY`, or site origin fallbacks alongside optional `GUTENBERG_CONTACT_EMAIL`, and emit lean metadata-only `INSERT ... ON CONFLICT DO UPDATE` SQL omitting retired `formats`, `content`, and `media_type` columns.
 * @rationale Gives local developers and fresh Supabase installs clean curated catalog metadata SQL seeds aligned with `public.books` lifespan bounds while keeping online text storage strictly on Cloudflare R2 (`npm run r2:sync`).
 * @adr ADR-038, ADR-080, ADR-084, ADR-087
 *
 * Usage:
 *   node scripts/ingest-catalog.js --dry-run              # Generate supabase/seed_books.sql
 *   node scripts/ingest-catalog.js --curated              # Ingest/generate curated hero classics
 *   node scripts/ingest-catalog.js --help                 # View help
 *
 * Note: For full 78,000+ catalog ingestion, run `npm run catalog:sync` (pg_catalog.csv.gz + rdf-files.tar.bz2).
 * Note: For unabridged book texts & covers, sync Cloudflare R2 assets via `npm run r2:sync`.
 */

const fs = require('fs');
const path = require('path');
const {
  resolveSiteOriginFallback,
  resolveRepositoryOrSiteUrl,
  formatBookariumUserAgent,
  computeLifespanBounds,
} = require('./lib/cli-common');

const rootDir = path.resolve(__dirname, '..');
const pkgVersion = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version || '2.0';
  } catch {
    return '2.0';
  }
})();
function resolveIngestUserAgent(version) {
  return formatBookariumUserAgent(`Bookarium/${version}`);
}

const _INGEST_USER_AGENT = resolveIngestUserAgent(pkgVersion);
const seedSqlPath = path.join(rootDir, 'supabase', 'seed_books.sql');

// Parse CLI arguments
const args = process.argv.slice(2);
const isHelp = args.includes('--help') || args.includes('-h');
const _isDryRun = args.includes('--dry-run');
const isWithContent = args.includes('--with-content');
const hasPagesFlag = args.some((a) => a.startsWith('--pages='));

if (isHelp && require.main === module) {
  console.log(`
Bookarium Curated Starter Seed Generator
========================================
Generates idempotent metadata SQL seed files from Bookarium's curated masterworks dataset.
For full 78,000+ catalog synchronization, run: npm run catalog:sync
For unabridged book texts & covers, upload to Cloudflare R2 via: npm run r2:sync

Options:
  --dry-run        Do not connect to remote Supabase; write SQL to supabase/seed_books.sql
  --curated        Generate curated hero classic metadata (default)
  --help           Show this help guide
`);
  process.exit(0);
}

// 1. Curated Classic Masterpieces Starter Dataset
const CURATED_CLASSICS = [
  {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: ['Courtship -- Fiction', 'Domestic fiction', 'England -- Fiction', 'Love stories', 'Sisters -- Fiction', 'Social classes -- Fiction', 'Young women -- Fiction'],
    bookshelves: ['Best Books Ever', 'Harvard Classics'],
    languages: ['en'],
    copyright: false,
    download_count: 55420,
    max_author_death_year: 1817,
    min_author_birth_year: 1775,
  },
  {
    id: 84,
    title: 'Frankenstein; Or, The Modern Prometheus',
    authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
    translators: [],
    subjects: ['Frankenstein (Fictitious character) -- Fiction', 'Frankenstein\'s monster (Fictitious character) -- Fiction', 'Gothic fiction', 'Horror tales', 'Monsters -- Fiction', 'Science fiction', 'Scientists -- Fiction'],
    bookshelves: ['Gothic Fiction', 'Precursors of Science Fiction'],
    languages: ['en'],
    copyright: false,
    download_count: 85210,
    max_author_death_year: 1851,
    min_author_birth_year: 1797,
  },
  {
    id: 2701,
    title: 'Moby Dick; Or, The Whale',
    authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
    translators: [],
    subjects: ['Adventure stories', 'Ahab, Captain (Fictitious character) -- Fiction', 'Mentally ill -- Fiction', 'Sea stories', 'Whales -- Fiction', 'Whaling -- Fiction', 'Whaling ships -- Fiction'],
    bookshelves: ['Best Books Ever'],
    languages: ['en'],
    copyright: false,
    download_count: 42150,
    max_author_death_year: 1891,
    min_author_birth_year: 1819,
  },
  {
    id: 64317,
    title: 'The Great Gatsby',
    authors: [{ name: 'Fitzgerald, F. Scott (Francis Scott)', birth_year: 1896, death_year: 1940 }],
    translators: [],
    subjects: ['First person narrative', 'Long Island (N.Y.) -- Fiction', 'Married women -- Fiction', 'Psychological fiction', 'Rich people -- Fiction'],
    bookshelves: ['Best Books Ever'],
    languages: ['en'],
    copyright: false,
    download_count: 41200,
    max_author_death_year: 1940,
    min_author_birth_year: 1896,
  },
  {
    id: 11,
    title: 'Alice\'s Adventures in Wonderland',
    authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
    translators: [],
    subjects: ['Alice (Fictitious character from Carroll) -- Juvenile fiction', 'Children\'s stories', 'Fantasy fiction', 'Imaginary places -- Juvenile fiction'],
    bookshelves: ['Children\'s Literature'],
    languages: ['en'],
    copyright: false,
    download_count: 31200,
    max_author_death_year: 1898,
    min_author_birth_year: 1832,
  },
  {
    id: 1661,
    title: 'The Adventures of Sherlock Holmes',
    authors: [{ name: 'Doyle, Arthur Conan', birth_year: 1859, death_year: 1930 }],
    translators: [],
    subjects: ['Detective and mystery stories, English', 'Holmes, Sherlock (Fictitious character) -- Fiction', 'Private investigators -- England -- Fiction'],
    bookshelves: ['Detective Fiction'],
    languages: ['en'],
    copyright: false,
    download_count: 36400,
    max_author_death_year: 1930,
    min_author_birth_year: 1859,
  },
  {
    id: 345,
    title: 'Dracula',
    authors: [{ name: 'Stoker, Bram', birth_year: 1847, death_year: 1912 }],
    translators: [],
    subjects: ['Dracula, Count (Fictitious character) -- Fiction', 'Epistolary fiction', 'Gothic fiction', 'Horror tales', 'Transylvania (Romania) -- Fiction', 'Vampires -- Fiction'],
    bookshelves: ['Gothic Fiction', 'Horror'],
    languages: ['en'],
    copyright: false,
    download_count: 29800,
    max_author_death_year: 1912,
    min_author_birth_year: 1847,
  },
  {
    id: 2600,
    title: 'War and Peace',
    authors: [{ name: 'Tolstoy, Leo, graf', birth_year: 1828, death_year: 1910 }],
    translators: [{ name: 'Maude, Aylmer', birth_year: 1858, death_year: 1938 }, { name: 'Maude, Louise', birth_year: 1855, death_year: 1939 }],
    subjects: ['Aristocracy (Social class) -- Russia -- Fiction', 'Historical fiction', 'Napoleonic Wars, 1800-1815 -- Campaigns -- Russia -- Fiction', 'Russia -- History -- Alexander I, 1801-1825 -- Fiction', 'War stories'],
    bookshelves: ['Historical Fiction'],
    languages: ['en'],
    copyright: false,
    download_count: 22400,
    max_author_death_year: 1939,
    min_author_birth_year: 1828,
  },
  {
    id: 2554,
    title: 'Crime and Punishment',
    authors: [{ name: 'Dostoyevsky, Fyodor', birth_year: 1821, death_year: 1881 }],
    translators: [{ name: 'Garnett, Constance', birth_year: 1861, death_year: 1946 }],
    subjects: ['Crime -- Psychological aspects -- Fiction', 'Detective and mystery stories', 'Murder -- Fiction', 'Poor -- Russia -- Saint Petersburg -- Fiction', 'Psychological fiction', 'Saint Petersburg (Russia) -- Fiction'],
    bookshelves: ['Crime Fiction'],
    languages: ['en'],
    copyright: false,
    download_count: 26500,
    max_author_death_year: 1946,
    min_author_birth_year: 1821,
  },
  {
    id: 98,
    title: 'A Tale of Two Cities',
    authors: [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }],
    translators: [],
    subjects: ['Executions and executioners -- Fiction', 'France -- History -- Revolution, 1789-1799 -- Fiction', 'French -- England -- London -- Fiction', 'Historical fiction', 'London (England) -- History -- 18th century -- Fiction', 'Look-alikes -- Fiction', 'Paris (France) -- History -- 1789-1799 -- Fiction'],
    bookshelves: ['Historical Fiction'],
    languages: ['en'],
    copyright: false,
    download_count: 21900,
    max_author_death_year: 1870,
    min_author_birth_year: 1812,
  },
];

// Generate SQL statement for books
function generateSql(books) {
  const columns = [
    '  id, title, authors, translators, subjects, bookshelves, languages,',
    '  copyright, download_count, max_author_death_year, min_author_birth_year, content_format',
  ];

  const lines = [
    '--',
    '-- Bookarium — Idempotent Gutenberg Book Catalog Seed',
    `-- Generated: ${new Date().toISOString()}`,
    `-- Total Volumes: ${books.length}`,
    '--',
    '',
    'INSERT INTO public.books (',
    ...columns,
    ') VALUES',
  ];

  const sanitizeSqlString = (val) =>
    String(val ?? '')
      .replace(/[\0\r\n]+/g, ' ')
      .replace(/'/g, "''");

  const values = books.map((b) => {
    const bookId = Number(b.id);
    if (!Number.isInteger(bookId) || bookId <= 0) {
      throw new Error(`Invalid book ID in SQL seed generator: ${b.id}`);
    }
    const escapedTitle = sanitizeSqlString(b.title);
    const commentTitle = String(b.title ?? '').replace(/[\0\r\n]+/g, ' ').trim();
    const authorsJson = sanitizeSqlString(JSON.stringify(b.authors || []));
    const translatorsJson = sanitizeSqlString(JSON.stringify(b.translators || []));

    // Format text[] literals
    const subjectsArray = `ARRAY[${(b.subjects || []).map((s) => `'${sanitizeSqlString(s)}'`).join(', ')}]::text[]`;
    const bookshelvesArray = `ARRAY[${(b.bookshelves || []).map((s) => `'${sanitizeSqlString(s)}'`).join(', ')}]::text[]`;
    const languagesArray = `ARRAY[${(b.languages || ['en']).map((l) => `'${sanitizeSqlString(l)}'`).join(', ')}]::text[]`;

    const downloadCount = Number.isInteger(b.download_count) && b.download_count >= 0 ? b.download_count : 0;
    const maxDeath =
      typeof b.max_author_death_year === 'number' && Number.isInteger(b.max_author_death_year)
        ? b.max_author_death_year
        : 'NULL';
    const minBirth =
      typeof b.min_author_birth_year === 'number' && Number.isInteger(b.min_author_birth_year)
        ? b.min_author_birth_year
        : 'NULL';
    const contentFormat =
      typeof b.content_format === 'string' && b.content_format.trim()
        ? sanitizeSqlString(b.content_format.trim())
        : 'txt';

    return `  -- Volume #${bookId}: ${commentTitle}
  (
    ${bookId},
    '${escapedTitle}',
    '${authorsJson}'::jsonb,
    '${translatorsJson}'::jsonb,
    ${subjectsArray},
    ${bookshelvesArray},
    ${languagesArray},
    ${Boolean(b.copyright)},
    ${downloadCount},
    ${maxDeath},
    ${minBirth},
    '${contentFormat}'
  )`;
  });

  lines.push(values.join(',\n\n'));
  lines.push('ON CONFLICT (id) DO UPDATE SET');
  lines.push('  title = EXCLUDED.title,');
  lines.push('  authors = EXCLUDED.authors,');
  lines.push('  translators = EXCLUDED.translators,');
  lines.push('  subjects = EXCLUDED.subjects,');
  lines.push('  bookshelves = EXCLUDED.bookshelves,');
  lines.push('  languages = EXCLUDED.languages,');
  lines.push('  copyright = EXCLUDED.copyright,');
  lines.push('  download_count = EXCLUDED.download_count,');
  lines.push('  max_author_death_year = EXCLUDED.max_author_death_year,');
  lines.push('  min_author_birth_year = EXCLUDED.min_author_birth_year,');
  lines.push('  content_format = EXCLUDED.content_format,');
  lines.push('  updated_at = NOW();');
  lines.push('');

  return lines.join('\n');
}

async function main() {
  console.log('📚 Bookarium Catalog Ingestion Engine');
  console.log('====================================');

  if (hasPagesFlag) {
    console.log(
      'ℹ Note: --pages=N (Gutendex REST pagination) has been retired; seeding CURATED_CLASSICS instead. Run `npm run catalog:sync` for the full 78k+ Project Gutenberg catalog.'
    );
  }

  console.log(`📦 Preparing ${CURATED_CLASSICS.length} curated masterworks...`);
  const books = CURATED_CLASSICS.map((b) => ({ ...b }));

  console.log(`✔ Successfully compiled metadata for ${books.length} volumes.`);

  if (isWithContent) {
    console.log(
      'ℹ Note: --with-content (live Project Gutenberg mirror scraping into SQL) has been deprecated (ADR-084). Store book texts in Cloudflare R2 via `npm run r2:sync`; generating metadata-only supabase/seed_books.sql instead.'
    );
  }

  // Generate SQL file
  const sql = generateSql(books);
  fs.writeFileSync(seedSqlPath, sql, 'utf-8');
  console.log(`\n💾 Idempotent seed SQL written to: ${path.relative(rootDir, seedSqlPath)} (${(Buffer.byteLength(sql) / 1024).toFixed(1)} KB)`);

  console.log('\n✨ Ingestion complete!');
  console.log('Next Steps:');
  console.log('1. Open your Supabase Dashboard -> SQL Editor.');
  console.log('2. Paste and run supabase/seed_books.sql to populate public.books in your project.');
  console.log('3. Populate book texts & covers in private Cloudflare R2 via `npm run r2:sync`.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('✖ Ingestion failed:', err);
    process.exit(1);
  });
}

module.exports = {
  resolveSiteOriginFallback,
  resolveRepositoryOrSiteUrl,
  resolveIngestUserAgent,
  CURATED_CLASSICS,
  computeLifespanBounds,
  generateSql,
};

