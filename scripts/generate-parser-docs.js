const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
const { extractRuntimeSpecConstants } = require('./lib/ast-parser');

const rootDir = path.resolve(__dirname, '..');
const gutenbergDir = path.join(rootDir, 'src', 'lib', 'gutenberg');
const outputPath = path.join(rootDir, 'docs', 'GUTENBERG_PARSER.md');

/**
 * Parses a TypeScript file into a Babel AST
 */
function parseAst(filePath) {
  const code = fs.readFileSync(filePath, 'utf-8');
  return {
    code,
    ast: parser.parse(code, {
      sourceType: 'module',
      plugins: ['typescript'],
    }),
  };
}

/**
 * Evaluates simple numeric literal & binary arithmetic expressions in AST
 */
function evaluateNumericAst(node) {
  if (!node) return null;
  if (node.type === 'NumericLiteral') return node.value;
  if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument?.type === 'NumericLiteral') {
    return -node.argument.value;
  }
  if (node.type === 'BinaryExpression') {
    const left = evaluateNumericAst(node.left);
    const right = evaluateNumericAst(node.right);
    if (left === null || right === null) return null;
    if (node.operator === '*') return left * right;
    if (node.operator === '+') return left + right;
    if (node.operator === '-') return left - right;
    if (node.operator === '/' && right !== 0) return left / right;
  }
  return null;
}

/**
 * Programmatically extracts configuration constants from types.ts & epub-reader.ts
 */
function extractConfig() {
  const typesPath = path.join(gutenbergDir, 'types.ts');
  const { ast } = parseAst(typesPath);
  const config = [];

  traverse(ast, {
    VariableDeclarator(p) {
      if (p.node.id.name === 'GUTENBERG_PARSER_CONFIG') {
        const init = p.node.init?.type === 'TSAsExpression' ? p.node.init.expression : p.node.init;
        if (init && init.type === 'ObjectExpression') {
          for (const prop of init.properties) {
            if (prop.type === 'ObjectProperty') {
              const key = prop.key.name || prop.key.value;
              const numVal = evaluateNumericAst(prop.value);
              let val = '';
              if (numVal !== null) val = numVal;
              else if (prop.value.type === 'StringLiteral') val = `"${prop.value.value}"`;
              else val = 'expression';
              config.push({ key, val });
            }
          }
        }
      }
    },
  });

  const epubReaderPath = path.join(rootDir, 'src', 'lib', 'epub', 'epub-reader.ts');
  if (fs.existsSync(epubReaderPath)) {
    const { ast: epubAst } = parseAst(epubReaderPath);
    const targetNames = new Set([
      'MAX_ARCHIVE_COMPRESSED_BYTES',
      'MAX_ARCHIVE_UNPACKED_BYTES',
      'MAX_ARCHIVE_ENTRY_COUNT',
      'MAX_ARCHIVE_SPINE_ITEMS',
      'MAX_ARCHIVE_DOM_DEPTH',
    ]);
    traverse(epubAst, {
      VariableDeclarator(p) {
        if (p.node.id?.type === 'Identifier' && targetNames.has(p.node.id.name)) {
          const numVal = evaluateNumericAst(p.node.init);
          if (numVal !== null) {
            config.push({ key: p.node.id.name, val: numVal });
          }
        }
      },
    });
  }

  return config;
}

/**
 * Extracts exported functions, parameter lists, and JSDoc comments from a file
 */
function extractModuleExports(filename) {
  const filePath = path.join(gutenbergDir, filename);
  if (!fs.existsSync(filePath)) return [];
  const { ast } = parseAst(filePath);
  const exportsList = [];

  traverse(ast, {
    ExportNamedDeclaration(p) {
      if (p.node.declaration) {
        if (p.node.declaration.type === 'FunctionDeclaration') {
          const fn = p.node.declaration;
          const name = fn.id.name;
          const params = fn.params.map((param) => {
            if (param.type === 'Identifier') return param.name;
            if (param.type === 'AssignmentPattern') return `${param.left.name} (optional)`;
            return 'param';
          });

          // Extract leading JSDoc / comments (excluding @module behavioral contract blocks)
          let doc = '';
          const rawComments = p.node.leadingComments || fn.leadingComments || [];
          const comments = rawComments.filter(
            (c) => !/@(?:module|file|fileoverview|scope|invariant|rationale|why|adr)\b/i.test(c.value || '')
          );
          if (comments.length > 0) {
            doc = comments
              .map((c) => c.value.replace(/^\s*\* ?/gm, '').replace(/\s*\r?\n\s*/g, ' ').trim())
              .filter(Boolean)
              .join(' ');
          }

          exportsList.push({ name, params, doc, isFunction: true });
        } else if (p.node.declaration.type === 'VariableDeclaration') {
          for (const decl of p.node.declaration.declarations) {
            if (decl.id && decl.id.name) {
              const isFnExpr =
                decl.init &&
                (decl.init.type === 'ArrowFunctionExpression' ||
                  decl.init.type === 'FunctionExpression');
              const params = isFnExpr
                ? (decl.init.params || []).map((param) =>
                    param.type === 'Identifier' ? param.name : 'param'
                  )
                : [];
              exportsList.push({
                name: decl.id.name,
                params,
                isFunction: Boolean(isFnExpr),
                doc: isFnExpr ? '' : 'Exported constant / dictionary',
              });
            }
          }
        }
      }
    },
  });

  return exportsList;
}

/**
 * Generates the Markdown documentation
 */
function generateMarkdown() {
  const config = extractConfig();
  const configMap = new Map(config.map((c) => [c.key, c.val]));
  const { caches, epub } = extractRuntimeSpecConstants(rootDir);
  const maxSpineItems = Number(configMap.get('MAX_ARCHIVE_SPINE_ITEMS') || 500);
  const paginationLruMax = caches.maxPaginationCacheEntries || 500;
  const wordsPerMin = configMap.get('ESTIMATED_WORDS_PER_MINUTE') || 200;
  const headerScanBytes = Number(configMap.get('HEADER_SCAN_BYTES') || 5000).toLocaleString('en-US');
  const passageScanBytes = Number(configMap.get('PASSAGE_SCAN_BYTES') || 120000).toLocaleString('en-US');
  const timestamp = new Date().toISOString().split('T')[0];

  const modules = [
    {
      file: 'segmentation.ts',
      title: 'Chapter Segmentation, Subtitle Harvesting & Display Heading Deduplication',
      description:
        'Slices raw plain-text into ordered, clean `ChapterSection` entities using linear-time ReDoS-safe regexes (bounded trailing newlines/punctuation without nested quantifier backtracking). Normalizes diverse heading styles (including Strategy 1B fallback for spelled-out chapter numbers and Stave/Letter/Adventure/Volume divisions), harvests subtitles from Roman/Arabic TOC listings and body subtitles, strips ghost TOC chapters, and provides display-time leading heading deduplication (`stripDuplicateLeadingChapterHeading` and `formatReaderDisplayContent`).',
      exports: extractModuleExports('segmentation.ts'),
    },
    {
      file: 'pagination.ts',
      title: 'Virtual Sentence-Snapped Pagination & Reading Metrics',
      description:
        `Calculates virtual page spreads snapped cleanly to paragraph and sentence boundaries (including UTF-8 curly quotes, guillemets, and parentheticals). Backed by a ${paginationLruMax}-entry FIFO memory cache and dynamic font-size scaling. Derives ${wordsPerMin} WPM reading estimates.`,
      exports: extractModuleExports('pagination.ts'),
    },
    {
      file: 'metadata.ts',
      title: 'Preamble Metadata Extraction & Language Mapping',
      description:
        `Scans the initial ${headerScanBytes} bytes of Gutenberg plain-text headers to extract Title, Author, and ISO 639-1 Language Codes across 25+ language identifiers.`,
      exports: extractModuleExports('metadata.ts'),
    },
    {
      file: 'reflow.ts',
      title: 'Heuristic Paragraph Reflow, Typographic Polish & Opt-In Italic Splitting',
      description:
        'Unwraps hard 70-character single newlines into fluid paragraphs for responsive reading while preserving poetry, alternating-indent verse, short stanzas, scene breaks, and blockquotes, normalizing 2-hyphen prose dashes (`--` -> `—`), and splitting genuine Gutenberg `_italic_` wrappers (`splitGutenbergItalicSegments`) with opt-in `preserveItalicMarkers` support for XHTML/EPUB exporters.',
      exports: extractModuleExports('reflow.ts'),
    },
    {
      file: 'passages.ts',
      title: 'Dynamic Literary Passage Extraction & Line-Budget Layout',
      description:
        `Scans up to ${passageScanBytes} characters by default (expanding dynamically up to ${(900 * 1024).toLocaleString('en-US')} characters when \`maxPassages > 5\`, e.g., \`sync-featured-quotes.js\` / \`useBookPassageShuffle\`) of narrative chapters using ReDoS-safe linear-time quote/whitespace regexes to dynamically harvest memorable dialogue quotes, opening paragraphs, and literary excerpts for the 3D Book Preview Modal, with sentence/word-boundary truncation (\`safeCleanQuote\`), typographic normalization (\`formatCleanQuote\`), and deterministic line-budget packing (\`resolveSpreadQuoteLayout\`).`,
      exports: extractModuleExports('passages.ts'),
    },
    {
      file: 'export-shared.ts',
      title: 'Shared Export XHTML Formatter, Metadata Normalizer & Bookarium Edition Colophon',
      description:
        'Converts parsed Gutenberg sections (`parseGutenbergChapters(..., { preserveItalicMarkers: true })`) into well-formed XHTML (`<em>` emphasis, `<blockquote class="verse">`, `<pre class="ascii-block">`, `<hr class="scene-break" />`) via single-pass `XML_ESCAPE_MAP` escaping (`CWE-116` safe) using shared magic-byte-verified cover/header/XML-escaped title-page helpers (`isValidExportCoverAsset`, `renderExportChapterHeaderXhtml`, `renderBookTitlePageXhtml`), tracking `hasLicenseSection` so verbatim Section `1.E.1` headers and closing Project Gutenberg License notices never claim an absent license is shown above ahead of the conversion-only `About This Bookarium Edition` page and PGLAF non-affiliation disclaimer.',
      exports: extractModuleExports('export-shared.ts'),
    },
    {
      file: 'export-html.ts',
      title: 'Standalone UTF-8 HTML5 Archive Exporter',
      description:
        'Generates self-contained offline HTML5 editions (`buildBookHtmlDocument`) featuring Bookarium `<head>` Dublin Core / OpenGraph metadata, a strict `<meta http-equiv="Content-Security-Policy">` sandbox header (`default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'`), website-seeded Day/Sepia/Dark CSS variable inheritance with an accessible zero-JS pure-CSS theme switcher pill (`@media print` safe, no OS `prefers-color-scheme` override), linked Table of Contents, magic-byte-verified chunked Base64 inline JPEG/PNG cover embedding, intact Project Gutenberg license matter, and the `#bookarium-edition` closing attribution section.',
      exports: extractModuleExports('export-html.ts'),
    },
    {
      file: 'export-epub.ts',
      title: 'Client-Side EPUB 3 (+ EPUB 2 NCX) Package Generator (`fflate`)',
      description:
        'Packages standards-compliant `.epub` ZIP archives (`buildBookEpubArchive`) using `fflate` with an uncompressed entry-0 `mimetype` (`application/epub+zip`), `META-INF/container.xml`, theme-neutral `OEBPS/styles.css`, Dublin Core `OEBPS/content.opf` (gating `<dc:rights>` intact-license claims on `prepared.hasLicenseSection`), `OEBPS/nav.xhtml` + `OEBPS/toc.ncx`, optional `OEBPS/cover.{jpg,png}`, per-chapter XHTML files, and closing `OEBPS/bookarium-colophon.xhtml`.',
      exports: extractModuleExports('export-epub.ts'),
    },
    {
      file: 'types.ts',
      title: 'Type Contracts & Centralized Parser Configuration',
      description:
        'Defines `ChapterSection`, `DynamicBookPassage`, and the immutable `GUTENBERG_PARSER_CONFIG` parameter dictionary.',
      exports: extractModuleExports('types.ts'),
    },
    {
      file: 'src/lib/epub/epub-reader.ts',
      title: 'Bounded Client-Side EPUB / HTML-ZIP Reader Engine',
      description:
        `Unpacks EPUB 2/3 & \`-h.zip\` archives (\`${epub.maxCompressedMb} MiB\` compressed / \`${epub.maxUnpackedMb} MiB\` unpacked / \`${epub.maxEntryCount.toLocaleString('en-US')}\` entries / \`${maxSpineItems}\` spine items) via pre-decompression \`fflate\` filter bounds (blocking Windows drive paths, duplicate/stored size tampering, and unpacked overflow before inflating), enforces namespace-scoped \`DOMParser\` sanitization (\`html\`/\`svg\`/\`math\`, strict \`xmlns\`, safe \`fill\`/\`stroke\` colors, stray \`<title>\` drop, \`epub-\`-prefixed IDs & \`#href\`s) into pure React JSX chapter ASTs (\`nonProse: true\` on \`<svg>\`/\`<math>\`/\`<img>\`, magic-byte-verified raster-only \`blob:\` URLs), and re-exports pure block pagination from \`epub-pagination.ts\`.`,
      exports: extractModuleExports('../epub/epub-reader.ts'),
    },
    {
      file: 'src/lib/epub/epub-pagination.ts',
      title: 'Pure Zero-DOM EPUB / HTML-ZIP Block Splitting & Pagination Engine',
      description:
        'Collects sanitized `EpubNode[]` trees into logical `EpubBlock[]` segments (`collectBlocksFromNodes`), excludes `nonProse` subtrees (`svg`/`math`/`img`) during prose extraction (`extractProseTextFromNodes`), splits single-file HTML-ZIP documents on top-level `h1`/`h2` headings (`splitSingleHtmlBlocksIntoChapters`), and paginates blocks into cumulative `ChapterSection[]` slices (`paginateRichChapterBlocks`, `buildPaginatedRichChapters`).',
      exports: extractModuleExports('../epub/epub-pagination.ts'),
    },
    {
      file: 'src/lib/epub/export-rich-formats.ts',
      title: 'Client-Side EPUB <-> HTML Rich Cross-Converter',
      description:
        'Converts rich EPUB 2/3 archives into standalone Day/Sepia/Dark `.html` files (`buildRichHtmlFromArchive`) protected by a strict `<meta http-equiv="Content-Security-Policy">` header (`default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'`) and `-h.zip` archives into EPUB 3 `.epub` containers (`buildEpubFromHtmlZipArchive`) inside the browser.',
      exports: extractModuleExports('../epub/export-rich-formats.ts'),
    },
  ];

  const lines = [
    '# Project Gutenberg Text Processing & Segmentation Engine — Bookarium',
    '',
    '> **Auto-Generated Living Reference**: Programmatically compiled from Source AST via `scripts/generate-parser-docs.js` (Governance Rule 2).  ',
    `> **Last Synchronized**: \`${timestamp}\`  `,
    `> **Target Subsystem**: \`src/lib/gutenberg/\` & \`src/lib/epub/\` (100% Client/Worker Compatible, Zero Node.js Dependencies)`,
    '',
    '---',
    '',
    '## 🏛️ Pipeline Architecture & Text Flow',
    '',
    'Project Gutenberg books are distributed as plain ASCII/UTF-8 text files without HTML markup, structured metadata, or standardized chapter tags. Bookarium processes these files through a multi-stage deterministic pipeline (executed off-thread by `src/workers/gutenberg.worker.ts`, which caches `rawChapters` keyed by `bookIdentity` and exact `contentText` so font-size recalculations omit re-cloning `contentText` and duplicate `rawChapters`, re-running only `calculateVolumePageSpread`; rich EPUB/HTML-ZIP archives yield to the event loop every `12ms` in `parseRichArchive`):',
    '',
    '```mermaid',
    'flowchart TD',
    '    Raw["📄 Raw Gutenberg Text (.txt)"] --> Pre["Preamble Scanner (metadata.ts)"]',
    '    Pre --> Meta["Title, Author & ISO Language"]',
    '    Raw --> Strip["Header / License Slicer"]',
    '    Strip --> TOC["TOC Subtitle Harvester (segmentation.ts)"]',
    '    TOC --> Seg["Heading Segmenter (Chapters, Books, Cantos)"]',
    '    Seg --> Dedup["Phantom Chapter Deduplicator"]',
    '    Dedup --> BodySub["Standalone Body Subtitle Matcher"]',
    '    BodySub --> Flow["Paragraph Reflower (reflow.ts)"]',
    '    Flow --> Pag["Sentence-Snapped Paginator (pagination.ts)"]',
    `    Pag --> Cache["${paginationLruMax}-Entry FIFO Cache (Map)"]`,
    '    Flow --> Passages["Dynamic Quote Harvester (passages.ts)"]',
    '    Flow -->|"preserveItalicMarkers"| ExpShared["Shared XHTML Serializer (export-shared.ts)"]',
    '    ExpShared --> ExpHtml["Standalone Web HTML (.html / export-html.ts)"]',
    '    ExpShared --> ExpEpub["EPUB 3 Container (.epub / export-epub.ts + fflate)"]',
    '    RichZip["EPUB / -h.zip Archive"] -->|"fflate + DOMParser Allowlist"| EpubReader["Sanitized Chapter AST (epub-reader.ts)"]',
    '    EpubReader --> EpubPag["Block Splitting & Rich Pagination (epub-pagination.ts)"]',
    '    EpubReader --> EpubRenderer["Pure-JSX Rich Reader (EpubContentRenderer.tsx)"]',
    '    EpubReader --> RichConvert["Rich Cross-Converter (export-rich-formats.ts: EPUB <-> HTML)"]',
    '```',
    '',
    '---',
    '',
    '## ⚙️ Centralized Configuration (`GUTENBERG_PARSER_CONFIG`)',
    '',
    'All limits, thresholds, and window sizes are centralized in `src/lib/gutenberg/types.ts` to prevent magic numbers across modules:',
    '',
    '| Configuration Key | Live Value | Functional Purpose |',
    '|---|---|---|',
  ];

  for (const item of config) {
    let purpose = '';
    switch (item.key) {
      case 'CHARS_PER_PAGE_BASE':
        purpose = 'Baseline character count per virtual page at 18px font size (~850 words)';
        break;
      case 'MIN_CHARS_PER_PAGE':
        purpose = 'Safety floor preventing pages from becoming too small on large typography';
        break;
      case 'TOC_MAX_HEADING_LENGTH':
        purpose = 'Maximum character length of a heading candidate before discarding as prose';
        break;
      case 'TOC_ANALYTICAL_MAX_LENGTH':
        purpose = 'Safety threshold for analytical TOC entries containing multi-line plot synopses';
        break;
      case 'TOC_SEARCH_WINDOW_BYTES':
        purpose = 'Character search window relative to `tocMatch.index` inside `mainBody` to parse front-matter Table of Contents entries';
        break;
      case 'TOC_CLUSTER_BODY_THRESHOLD':
        purpose = 'Maximum candidate body length (`item.bodyLength < 25000`) below which adjacent heading matches form a front-matter TOC cluster';
        break;
      case 'ESTIMATED_WORDS_PER_MINUTE':
        purpose = 'Average reading speed used to calculate chapter read times';
        break;
      case 'HEADER_SCAN_BYTES':
        purpose = 'Initial byte window scanned for Project Gutenberg title, author, and language metadata';
        break;
      case 'PASSAGE_SCAN_BYTES':
        purpose = 'Baseline character scan window (`120,000`; expands dynamically to `921,600` when `maxPassages > 5`) for quote extraction';
        break;
      case 'TOC_SLICE_BYTES':
        purpose = 'Window size used to extract TOC sections from front-matter';
        break;
      case 'ANTHOLOGY_MIN_DISTANCE_CHARS':
        purpose = 'Minimum character distance between anthology story headings to prevent over-segmentation';
        break;
      case 'MIN_PARAGRAPH_LENGTH':
        purpose = 'Minimum character threshold for a paragraph to be eligible for dynamic quote extraction';
        break;
      case 'MAX_PARAGRAPH_LENGTH':
        purpose = 'Maximum character threshold for quote extraction candidates';
        break;
      case 'MIN_PASSAGE_LETTERS':
        purpose = 'Minimum alphabetic letter count required for candidate prose paragraphs and passages';
        break;
      case 'MIN_ALPHABETIC_DENSITY':
        purpose = 'Minimum ratio (`0.5`) of alphabetic characters required to reject front-matter tables and numeric noise';
        break;
      case 'MIN_QUOTE_LENGTH':
        purpose = 'Minimum character length of an inner dialogue quote string';
        break;
      case 'MIN_QUOTE_LETTERS':
        purpose = 'Minimum alphabetic letter count (`15`) required inside extracted inner dialogue quotes';
        break;
      case 'DEFAULT_QUOTE_MAX_LEN':
        purpose = 'Maximum excerpt length before adding ellipses truncation';
        break;
      case 'MAX_ARCHIVE_COMPRESSED_BYTES':
        purpose = `Maximum compressed EPUB / HTML-ZIP payload byte cap (${epub.maxCompressedMb} MiB) enforced in \`unzipBoundedArchive\``;
        break;
      case 'MAX_ARCHIVE_UNPACKED_BYTES':
        purpose = `Maximum total unpacked archive byte cap (${epub.maxUnpackedMb} MiB) preventing ZIP-bomb expansion`;
        break;
      case 'MAX_ARCHIVE_ENTRY_COUNT':
        purpose = `Maximum ZIP entry count (${epub.maxEntryCount.toLocaleString('en-US')}) permitted before aborting decompression`;
        break;
      case 'MAX_ARCHIVE_SPINE_ITEMS':
        purpose = `Maximum OPF \`<spine>\` entry count (${maxSpineItems.toLocaleString('en-US')}) permitted while parsing EPUB chapters`;
        break;
      case 'MAX_ARCHIVE_DOM_DEPTH':
        purpose = 'Maximum DOM / AST recursion depth (`64`) permitted in `sanitizeDomNode` and `EpubContentRenderer`';
        break;
      default:
        purpose = 'Pipeline threshold';
    }
    lines.push(`| \`${item.key}\` | \`${item.val}\` | ${purpose} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🧩 Subsystem Modules & API Contracts',
    ''
  );

  for (const mod of modules) {
    lines.push(`### \`${mod.file}\` — ${mod.title}`);
    lines.push('');
    lines.push(mod.description);
    lines.push('');
    if (mod.exports.length > 0) {
      lines.push('**Exported Functions & Symbols:**');
      lines.push('');
      lines.push('| Symbol | Signature | Contract / Rationale |');
      lines.push('|---|---|---|');
      for (const exp of mod.exports) {
        const sig = exp.isFunction ? `(${exp.params.join(', ')})` : 'constant';
        const doc = exp.doc || (exp.isFunction ? 'Public subsystem function' : 'Public subsystem export');
        lines.push(`| \`${exp.name}\` | \`${sig}\` | ${doc} |`);
      }
      lines.push('');
    }
  }

  lines.push(
    '---',
    '',
    '## 🔍 Heuristic Parser Rules & Segmentation Logic',
    '',
    '### 1. Heading Normalization (`normalizeHeadingId`)',
    'To bridge the gap between front-matter Tables of Contents and actual body chapters, headings are mapped to a canonical key format (`${prefix}-${num}`):',
    '- **Keyword Headings (`DIVISION_KEYWORD_PATTERN`)**: `CHAPTER`, `BOOK`, `ACT`, `SCENE`, `PART`, `CANTO`, `SECTION`, `STORY`, `TALE`, `STAVE`, `LETTER`, `ADVENTURE`, `VOLUME`, `EPISODE`, and `FIT` (Arabic/Roman numerals or `SPELLED_NUMBER_PATTERN`, stripping optional leading `THE`, e.g., `CHAPTER ONE` -> `ch-one`, `BOOK THE FIRST` -> `bo-first`).',
    '- **Roman Numeral TOC**: `I. THE HIRED CAR` maps to `ch-i`.',
    '- **Arabic Numeral TOC**: `1. Down the Rabbit-Hole` maps to `ch-1`.',
    '- **Casing Rule**: Roman numerals in chapter titles are strictly formatted uppercase (`Chapter I: The Hired Car`, `Chapter XVI`).',
    '',
    '### 2. Chapter Subtitle Harvesting (`recordSubtitle`)',
    'Subtitles are harvested across three primary vectors:',
    '1. **Keyword Subtitles**: Matches `CHAPTER I: THE HIRED CAR` or `CHAPTER 1 - THE HIRED CAR`. Trailing page numbers (e.g. `... 24`) are stripped and titles are title-cased.',
    '2. **Front-Matter TOC Items**: Matches items like `I. THE HIRED CAR 1` or `1. Down the Rabbit-Hole ... 1`. Strips dot-leaders (`...`) and trailing page numbers.',
    '3. **Standalone Body Subtitles**: When a book lacks a front-matter TOC (or the TOC entry was wrapped), the parser checks the lines immediately following `CHAPTER [num]` in the body. If a standalone 2–90 character line is followed by a blank line and contains no ending punctuation, it is harvested as the chapter subtitle.',
    '',
    '### 3. Phantom Chapter & Analytical TOC Deduplication',
    'When a book includes a Table of Contents in the front-matter, naive splitters treat TOC lines as individual chapters. Bookarium applies layered deduplication guards:',
    '- **Duplicate Heading Guard Condition**: A candidate chapter is only dropped as a ghost TOC listing in O(N) reverse-indexed linear time (`filterTocMatches`) if it is preceded by/contained in front-matter TOC bounds (`isVeryShort` `item.bodyLength < 180` via `GUTENBERG_PARSER_CONFIG.TOC_MAX_HEADING_LENGTH`) **AND** `hasLaterDuplicate` (the final occurrence of that normalized heading appears later in the text).',
    '- **Analytical Synopsis & TOC Cluster Guards**: `isAnalyticalTocEntry` suppresses plot-synopsis TOC blocks within `TOC_ANALYTICAL_MAX_LENGTH` (`< 2000` bytes) when paired with a matching subsequent section (`bodyLength >= 2000`), and front-matter cluster pruning discards tight TOC clusters below `TOC_CLUSTER_BODY_THRESHOLD` (`< 25000` bytes).',
    '- **Safety**: Legitimate short chapters (e.g. epigrams, author notes) are never dropped because they lack later duplicates.',
    '',
    '### 4. Sentence-Snapped Virtual Pagination (`paginateChapterContent`)',
    'Splits prose without ever breaking words across virtual page turns using a 3-tier boundary hierarchy:',
    '1. **Paragraph Boundary (`\\n\\n`)**: Preferred split within the search window `[0.75 * charsPerPage, charsPerPage + 60]`.',
    '2. **Sentence Boundary (`[.!?]["\'”’»)]?\\s+`)**: Snaps to full sentences (including UTF-8 curly quotes, guillemets, and parentheticals) if no paragraph break is present.',
    '3. **Word Boundary (`\\s`)**: Snaps to the nearest word boundary before `charsPerPage`.',
    '4. **Off-Thread Worker `bookIdentity`/`contentText` Reuse (`gutenberg.worker.ts`)**: Caches the most recent parsed `rawChapters` tree by `bookIdentity` and `contentText` so live `fontSize` ticks omit re-cloning multi-MB `contentText` and omit redundant `rawChapters` from `GutenbergWorkerOutput`, recalculating only `calculateVolumePageSpread` (while `parseRichArchive` yields to the browser every `12ms` across multi-spine EPUBs).',
    '',
    '### 5. Paragraph Reflow & Typographic Polish (`reflowGutenbergParagraphs` & `formatGutenbergTypography`)',
    '- Joins single hard newlines (70–75 chars) with a single space for responsive fluid reading across any device viewport.',
    '- Preserves poetry, alternating-indent verse (`2+` spaces on continuation lines with `maxTrimmedLen <= 62` & `avgTrimmedLen <= 52` so 70-column dramatic prose speeches still unwrap), unindented short-line verse (`isShortVerse`: `lines.length >= 3 && maxTrimmedLen < 45`), and blockquotes (`4+` spaces on all lines).',
    '- Converts 2-hyphen prose tokens (`--`) to typographic em-dashes (`—`) while preserving `+--+` / `|--|` ASCII tables and `---` dividers, strips Gutenberg `_italic_` wrappers while preserving Victorian redacted blanks (`Captain ____ of the ____ Regiment`, `17__`) and `snake_case`, and supports opt-in `preserveVerbatimTypography: true` to unwrap hard lines while leaving Project Gutenberg license/header punctuation (`--`, `_`) 100% verbatim.',
    '',
    '### 6. Fallback Literary Division Segmentation & Display Heading Deduplication (`stripDuplicateLeadingChapterHeading`)',
    '- **Strategy 1B (Spelled & Literary Divisions)**: When Strategy 1A finds `<= 1` match, scans for spelled-out chapter numbers (`CHAPTER ONE..THIRTY`, `BOOK THE FIRST`, ordinals `SECOND..TWENTIETH`) and literary divisions (`STAVE`, `LETTER`, `ADVENTURE`, `EPISODE`, `FIT`, `VOLUME`), guarded against isolated mid-book embedded letters.',
    '- **Strategy 2 (Front-Matter TOC Extraction)**: When Strategy 1A/1B yields `<= 2` matches, parses a front-matter `CONTENTS` / `TABLE OF CONTENTS` / `INDEX` list (`3 <= title.length < 80` with dot-leaders or trailing page numbers inside `TOC_SLICE_BYTES`) and resolves matching prose headings (`>= 2` matches) later in `mainBody`.',
    '- **Strategy 3 (Whitespace-Isolated Anthology Works)**: When earlier strategies yield `<= 1` match, detects blank-line-isolated uppercase or titled openings (`Introduction`, `Preface`, `Prologue`, `Epilogue`, `Conclusion`, `3 <= length <= 60`, footnote brackets stripped, excluding Gutenberg legal notices and `LETTER` headings) separated by at least `ANTHOLOGY_MIN_DISTANCE_CHARS` (`1000` chars) when `>= 2` candidates qualify.',
    '- **Zero-Offset-Shift Display Deduplication**: `stripDuplicateLeadingChapterHeading` and `formatReaderDisplayContent` strip redundant leading heading/subtitle lines on Page 1 when the Reader Surface renders `<h2>{chapter.displayTitle}</h2>` above them, while keeping `chapter.content` unchanged during pagination and search indexing.',
    '',
    '### 7. Single-Section Colophon & Verbatim License Preservation (`parseGutenbergChapters`)',
    '- When an unabridged volume contains no recognizable structural chapter headings (`validMatches.length === 0`) and falls back to a single `Complete Volume` section at `id: 0` (preserving `chapterIndex: 0` bookmark/highlight section coordinates), any `preBody` header notice preceding `*** START OF THE PROJECT GUTENBERG EBOOK ... ***` (including Project Gutenberg Section `1.E.1`) is prepended verbatim (`preserveVerbatimTypography: true`) at the top of `Complete Volume` ahead of the reflowed `mainBody`.',
    '- Whenever `postBody` text follows `*** END OF THE PROJECT GUTENBERG EBOOK ... ***`, a dedicated license section (`id: 1`, `displayTitle: "Colophon & License"`) is appended with `preserveVerbatimTypography: true` (and serialized via `isValidExportCoverAsset`, `renderExportChapterHeaderXhtml`, and `renderBookTitlePageXhtml` with verbatim escaping inside `.html`/`.epub` exports without `_italic_` -> `<em>` mutation) to guarantee 100% Project Gutenberg Section `1.E.1`/`1.E.6` trademark and license compliance.',
    '',
    '### 8. Rich Archive (`.epub` / `.html.zip`) Parsing, Sanitization & Cross-Conversion (`src/lib/epub/`)',
    `- **Pre-Decompression Zip-Bomb & Path-Traversal Defense (\`unzipBoundedArchive\`)**: Rejects compressed payloads exceeding \`MAX_ARCHIVE_COMPRESSED_BYTES\` (\`${epub.maxCompressedMb} MiB\`), unpacked totals above \`MAX_ARCHIVE_UNPACKED_BYTES\` (\`${epub.maxUnpackedMb} MiB\`), archives above \`MAX_ARCHIVE_ENTRY_COUNT\` (\`${epub.maxEntryCount.toLocaleString('en-US')}\` entries), \`<spine>\` lists exceeding \`MAX_ARCHIVE_SPINE_ITEMS\` (\`${maxSpineItems.toLocaleString('en-US')}\` items), \`MAX_ARCHIVE_DOM_DEPTH\` (\`64\`) nested DOM/AST recursion, stored-entry and DEFLATE unpacked \`size !== originalSize\` header mismatches, duplicate normalized entries, and any \`..\`, backslash, or drive/root-prefixed ZIP entry paths inside the pre-inflation \`fflate\` \`filter\` callback.`,
    '- **Namespace-Scoped Pure-JSX `DOMParser` Allowlist & Raster-Only Images (`parseRichArchive`, `EpubContentRenderer.tsx`)**: Parses EPUB OPF/NCX/NAV spines and HTML-ZIP chapters strictly through a namespace-scoped (`html` / `svg` / `math`) element/attribute allowlist into pure React JSX AST nodes (zero `dangerouslySetInnerHTML`, `<script>`, `<iframe>`, `on*` handlers, `@font-face`, stray HTML `<title>` nodes, or external `http(s):` media; strict `xmlns`, SVG-safe `fill`/`stroke` hex/color literals banning `url(...)`, and `epub-`-prefixed IDs/`#href`s scoped via `containerRef.current?.contains` in `EpubContentRenderer`); tags `<svg>`, `<math>`, and `<img>` elements as `nonProse: true` so prose quote/TTS extractors skip graphic/math markup; and maps magic-byte-verified raster images (`jpeg`/`png`/`gif`/`webp`) to tracked `blob:` URLs revoked cleanly by `useRichBookArchive` on unmount.',
    '- **Paginated Rich Virtual Spread & Browser Cross-Conversion (`buildPaginatedRichChapters`, `export-rich-formats.ts`, `export-html.ts`)**: Paginates sanitized chapter block trees (`MAX_DECODED_CHAPTER_HTML_BYTES = 1 MiB`) to fit dynamic `fontSize` / reading mode without splitting atomic figures/tables, and cross-converts cached/fetched `.epub` and `-h.zip` archives into strict CSP-hardened (`<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\';">`) offline `.html` (`buildRichHtmlFromArchive`) or EPUB 3 `.epub` (`buildEpubFromHtmlZipArchive`) packages.',
    '',
    '---',
    '',
    '## 🔒 Verification & Compliance',
    '',
    'This living specification is synchronized programmatically by **Pass 4 of the 7-Gateway Quality Engine** (`npm run verify` / `npm run docs:sync`), structurally verified in **Pass 5**, and guarded against AST drift in CI via `git diff --exit-code`.',
    ''
  );

  return lines.join('\n');
}

// Generate and write documentation only when AST content actually changed
const content = generateMarkdown();
const normalizeDoc = (text) =>
  String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/^>\s*\*\*Last Synchronized\*\*:\s*`?\d{4}-\d{2}-\d{2}`?.*$/m, '')
    .trim();
const existing = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf-8') : '';
if (existing && normalizeDoc(content) === normalizeDoc(existing)) {
  console.log('✔ [IDEMPOTENT] docs/GUTENBERG_PARSER.md AST unchanged. Preserving existing specification.');
} else {
  fs.writeFileSync(outputPath, content, 'utf-8');
  console.log('✔ [SUCCESS] Living docs/GUTENBERG_PARSER.md generated successfully from AST.');
}
