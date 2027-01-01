# Project Gutenberg Text Processing & Segmentation Engine — Bookarium

> **Auto-Generated Living Reference**: Programmatically compiled from Source AST via `scripts/generate-parser-docs.js` (Governance Rule 2).  
> **Last Synchronized**: `2027-01-01`  
> **Target Subsystem**: `src/lib/gutenberg/` & `src/lib/epub/` (100% Client/Worker Compatible, Zero Node.js Dependencies)

---

## 🏛️ Pipeline Architecture & Text Flow

Project Gutenberg books are distributed as plain ASCII/UTF-8 text files without HTML markup, structured metadata, or standardized chapter tags. Bookarium processes these files through a multi-stage deterministic pipeline (executed off-thread by `src/workers/gutenberg.worker.ts`, which caches `rawChapters` keyed by `bookIdentity` and exact `contentText` so font-size recalculations omit re-cloning `contentText` and duplicate `rawChapters`, re-running only `calculateVolumePageSpread`; rich EPUB/HTML-ZIP archives yield to the event loop every `12ms` in `parseRichArchive`):

```mermaid
flowchart TD
    Raw["📄 Raw Gutenberg Text (.txt)"] --> Pre["Preamble Scanner (metadata.ts)"]
    Pre --> Meta["Title, Author & ISO Language"]
    Raw --> Strip["Header / License Slicer"]
    Strip --> TOC["TOC Subtitle Harvester (segmentation.ts)"]
    TOC --> Seg["Heading Segmenter (Chapters, Books, Cantos)"]
    Seg --> Dedup["Phantom Chapter Deduplicator"]
    Dedup --> BodySub["Standalone Body Subtitle Matcher"]
    BodySub --> Flow["Paragraph Reflower (reflow.ts)"]
    Flow --> Pag["Sentence-Snapped Paginator (pagination.ts)"]
    Pag --> Cache["500-Entry FIFO Cache (Map)"]
    Flow --> Passages["Dynamic Quote Harvester (passages.ts)"]
    Flow -->|"preserveItalicMarkers"| ExpShared["Shared XHTML Serializer (export-shared.ts)"]
    ExpShared --> ExpHtml["Standalone Web HTML (.html / export-html.ts)"]
    ExpShared --> ExpEpub["EPUB 3 Container (.epub / export-epub.ts + fflate)"]
    RichZip["EPUB / -h.zip Archive"] -->|"fflate + DOMParser Allowlist"| EpubReader["Sanitized Chapter AST (epub-reader.ts)"]
    EpubReader --> EpubPag["Block Splitting & Rich Pagination (epub-pagination.ts)"]
    EpubReader --> EpubRenderer["Pure-JSX Rich Reader (EpubContentRenderer.tsx)"]
    EpubReader --> RichConvert["Rich Cross-Converter (export-rich-formats.ts: EPUB <-> HTML)"]
```

---

## ⚙️ Centralized Configuration (`GUTENBERG_PARSER_CONFIG`)

All limits, thresholds, and window sizes are centralized in `src/lib/gutenberg/types.ts` to prevent magic numbers across modules:

| Configuration Key | Live Value | Functional Purpose |
|---|---|---|
| `CHARS_PER_PAGE_BASE` | `5600` | Baseline character count per virtual page at 18px font size (~850 words) |
| `MIN_CHARS_PER_PAGE` | `1200` | Safety floor preventing pages from becoming too small on large typography |
| `TOC_MAX_HEADING_LENGTH` | `180` | Maximum character length of a heading candidate before discarding as prose |
| `TOC_ANALYTICAL_MAX_LENGTH` | `2000` | Safety threshold for analytical TOC entries containing multi-line plot synopses |
| `TOC_SEARCH_WINDOW_BYTES` | `45000` | Character search window relative to `tocMatch.index` inside `mainBody` to parse front-matter Table of Contents entries |
| `TOC_CLUSTER_BODY_THRESHOLD` | `25000` | Maximum candidate body length (`item.bodyLength < 25000`) below which adjacent heading matches form a front-matter TOC cluster |
| `ESTIMATED_WORDS_PER_MINUTE` | `200` | Average reading speed used to calculate chapter read times |
| `HEADER_SCAN_BYTES` | `5000` | Initial byte window scanned for Project Gutenberg title, author, and language metadata |
| `PASSAGE_SCAN_BYTES` | `120000` | Baseline character scan window (`120,000`; expands dynamically to `921,600` when `maxPassages > 5`) for quote extraction |
| `TOC_SLICE_BYTES` | `4000` | Window size used to extract TOC sections from front-matter |
| `ANTHOLOGY_MIN_DISTANCE_CHARS` | `1000` | Minimum character distance between anthology story headings to prevent over-segmentation |
| `MIN_PARAGRAPH_LENGTH` | `35` | Minimum character threshold for a paragraph to be eligible for dynamic quote extraction |
| `MAX_PARAGRAPH_LENGTH` | `800` | Maximum character threshold for quote extraction candidates |
| `MIN_PASSAGE_LETTERS` | `25` | Minimum alphabetic letter count required for candidate prose paragraphs and passages |
| `MIN_ALPHABETIC_DENSITY` | `0.5` | Minimum ratio (`0.5`) of alphabetic characters required to reject front-matter tables and numeric noise |
| `MIN_QUOTE_LENGTH` | `15` | Minimum character length of an inner dialogue quote string |
| `MIN_QUOTE_LETTERS` | `15` | Minimum alphabetic letter count (`15`) required inside extracted inner dialogue quotes |
| `DEFAULT_QUOTE_MAX_LEN` | `220` | Maximum excerpt length before adding ellipses truncation |
| `MAX_ARCHIVE_COMPRESSED_BYTES` | `26214400` | Maximum compressed EPUB / HTML-ZIP payload byte cap (25 MiB) enforced in `unzipBoundedArchive` |
| `MAX_ARCHIVE_UNPACKED_BYTES` | `67108864` | Maximum total unpacked archive byte cap (64 MiB) preventing ZIP-bomb expansion |
| `MAX_ARCHIVE_ENTRY_COUNT` | `2500` | Maximum ZIP entry count (2,500) permitted before aborting decompression |
| `MAX_ARCHIVE_SPINE_ITEMS` | `500` | Maximum OPF `<spine>` entry count (500) permitted while parsing EPUB chapters |
| `MAX_ARCHIVE_DOM_DEPTH` | `64` | Maximum DOM / AST recursion depth (`64`) permitted in `sanitizeDomNode` and `EpubContentRenderer` |

---

## 🧩 Subsystem Modules & API Contracts

### `segmentation.ts` — Chapter Segmentation, Subtitle Harvesting & Display Heading Deduplication

Slices raw plain-text into ordered, clean `ChapterSection` entities using linear-time ReDoS-safe regexes (bounded trailing newlines/punctuation without nested quantifier backtracking). Normalizes diverse heading styles (including Strategy 1B fallback for spelled-out chapter numbers and Stave/Letter/Adventure/Volume divisions), harvests subtitles from Roman/Arabic TOC listings and body subtitles, strips ghost TOC chapters, and provides display-time leading heading deduplication (`stripDuplicateLeadingChapterHeading` and `formatReaderDisplayContent`).

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `stripDuplicateLeadingChapterHeading` | `(pageText, chapter)` | Strips the duplicate leading chapter heading line (and any standalone subtitle line already absorbed into `chapter.displayTitle`) from the top of a rendered page or scroll section when the Reader Surface already renders the `<h2>{chapter.displayTitle}</h2>` banner above it. Keeps `chapter.content` unchanged during pagination and search indexing so page boundaries never shift. |
| `formatReaderDisplayContent` | `(rawText, sectionChapter, sectionChapterIndex, sectionChapterPage, readingMode, hasTitleOrAuthor)` | Formats a section or paginated slice for surface display by stripping duplicate leading chapter headings whenever a chapter header banner is rendered above the first page/scroll section. |
| `parseGutenbergChapters` | `(rawText, options)` | Parse raw Gutenberg plain-text into clean structured chapter sections, suppressing front-matter Table of Contents listings and preserving colophon/license matter. |

### `pagination.ts` — Virtual Sentence-Snapped Pagination & Reading Metrics

Calculates virtual page spreads snapped cleanly to paragraph and sentence boundaries (including UTF-8 curly quotes, guillemets, and parentheticals). Backed by a 500-entry FIFO memory cache and dynamic font-size scaling. Derives 200 WPM reading estimates.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `clearPaginationCache` | `()` | Clears the bounded in-memory `paginationCache` FIFO map (primarily for test isolation). |
| `paginateChapterContent` | `(content, charsPerPage)` | Splits chapter content into clean virtual pages snapped to sentence, paragraph, and word boundaries. Guarantees words are NEVER split across page turns. |
| `getCharsPerPage` | `(fontSize (optional))` | Calculate the estimated characters per page for a given font size. |
| `calculateReadingTime` | `(text)` | Calculate estimated reading time in minutes based on 200 wpm standard. |
| `calculateVolumePageSpread` | `(chapters, fontSize (optional))` | Calculate the true continuous book-wide pagination across all chapters for a given font size. |

### `metadata.ts` — Preamble Metadata Extraction & Language Mapping

Scans the initial 5,000 bytes of Gutenberg plain-text headers to extract Title, Author, and ISO 639-1 Language Codes across 25+ language identifiers.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `LANGUAGE_NAME_TO_CODE_MAP` | `constant` | Exported constant / dictionary |
| `normalizeLanguageToCode` | `(rawLang)` | Maps a raw Project Gutenberg language label or ISO code to a normalized lowercase language tag. |
| `extractGutenbergHeaderMetadata` | `(rawText)` | Extract Title, Author, and Language directly from the Project Gutenberg preamble header. |

### `reflow.ts` — Heuristic Paragraph Reflow, Typographic Polish & Opt-In Italic Splitting

Unwraps hard 70-character single newlines into fluid paragraphs for responsive reading while preserving poetry, alternating-indent verse, short stanzas, scene breaks, and blockquotes, normalizing 2-hyphen prose dashes (`--` -> `—`), and splitting genuine Gutenberg `_italic_` wrappers (`splitGutenbergItalicSegments`) with opt-in `preserveItalicMarkers` support for XHTML/EPUB exporters.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `splitGutenbergItalicSegments` | `(text)` | Splits a single paragraph or line into plain vs. genuine Project Gutenberg `_italic_` spans while leaving Victorian redacted blanks (`____`), URLs, and `snake_case` untouched. |
| `formatGutenbergTypography` | `(text, options)` | Normalizes Project Gutenberg plain-text typographic artifacts within a single line or paragraph: 1. Preserves horizontal dividers, scene breaks, and asterisms (`* * *`, `-----`). 2. Converts strictly 2-hyphen prose tokens (`--`) into typographic em-dashes (`—`) while leaving `+--+` / `|--|` ASCII table borders, `---` rules, and `-->` arrows untouched. 3. Strips genuine Gutenberg `_italic_` emphasis underscores around words/phrases (unless `preserveItalicMarkers` is true) while leaving Victorian redacted blanks and `snake_case` untouched. |
| `reflowGutenbergParagraphs` | `(rawText, options)` | Reflows Project Gutenberg plain-text paragraphs by joining single-newline hard wraps into fluid prose blocks while preserving double-spaced paragraph breaks, dialogue, scene breaks, and indented or short-line verse/epigraphs. |

### `passages.ts` — Dynamic Literary Passage Extraction & Line-Budget Layout

Scans up to 120,000 characters by default (expanding dynamically up to 921,600 characters when `maxPassages > 5`, e.g., `sync-featured-quotes.js` / `useBookPassageShuffle`) of narrative chapters using ReDoS-safe linear-time quote/whitespace regexes to dynamically harvest memorable dialogue quotes, opening paragraphs, and literary excerpts for the 3D Book Preview Modal, with sentence/word-boundary truncation (`safeCleanQuote`), typographic normalization (`formatCleanQuote`), and deterministic line-budget packing (`resolveSpreadQuoteLayout`).

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `extractDynamicBookPassages` | `(rawText, book, maxPassages (optional))` | Dynamically extracts authentic passages and literary quotes directly from raw Gutenberg book text. |
| `formatCleanQuote` | `(text)` | Strips outer straight or curly quotation marks and surrounding whitespace so callers can wrap quotes in a single canonical pair of typographic quotes without double-quoting. |
| `resolveSpreadQuoteLayout` | `(passage, options (optional))` | Deterministically selects and sizes quotes for the Left Page, Right Page, and Closed Front Cover of an open 3D book spread based on character lengths and available vertical line budget. Guarantees that every rendered quote fits within its page container without premature clipping, promotes shorter tertiary candidates when a secondary candidate exceeds remaining space, and prevents cross-page duplicate quotes. |

### `export-shared.ts` — Shared Export XHTML Formatter, Metadata Normalizer & Bookarium Edition Colophon

Converts parsed Gutenberg sections (`parseGutenbergChapters(..., { preserveItalicMarkers: true })`) into well-formed XHTML (`<em>` emphasis, `<blockquote class="verse">`, `<pre class="ascii-block">`, `<hr class="scene-break" />`) via single-pass `XML_ESCAPE_MAP` escaping (`CWE-116` safe) using shared magic-byte-verified cover/header/XML-escaped title-page helpers (`isValidExportCoverAsset`, `renderExportChapterHeaderXhtml`, `renderBookTitlePageXhtml`), tracking `hasLicenseSection` so verbatim Section `1.E.1` headers and closing Project Gutenberg License notices never claim an absent license is shown above ahead of the conversion-only `About This Bookarium Edition` page and PGLAF non-affiliation disclaimer.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `SHARED_EXPORT_BODY_CSS` | `constant` | Exported constant / dictionary |
| `escapeXmlText` | `(input)` | Escapes XML/XHTML special characters in a single pass (`&`, `<`, `>`, `"`, `'`) and strips XML 1.0 disallowed control characters so user or archive strings cannot introduce markup injection, double-escaping, or malformed EPUB/XHTML documents. |
| `buildExportFilename` | `(bookId, title, extension)` | Builds a deterministic, filesystem-safe export filename (`<slug>-pg<bookId>.<ext>`). |
| `normalizeExportLanguage` | `(languages)` | Normalizes a BCP-47 / ISO language code safely for XML `lang` attributes and OPF `dc:language`. |
| `formatGutenbergInlineXhtml` | `(text)` | Converts a single reflowed line or paragraph with preserved `_italic_` wrappers into strictly XML-escaped XHTML containing `<em>` emphasis spans. |
| `renderGutenbergSectionBodyToXhtml` | `(rawContent, chapter, options)` | Converts a parsed Gutenberg section body (preserving reflowed paragraphs, verse stanzas, ASCII tables, and scene-break rules) into valid XHTML markup. |
| `prepareBookExportDocument` | `(rawText, metadata, options)` | Builds the canonical prepared export representation shared across `.html` and `.epub` generators, preserving all Project Gutenberg headers (`1.E.1`) and closing `Colophon & License` text. |
| `renderBookariumColophonXhtml` | `(prepared, formatLabel)` | Renders the conversion-only closing Bookarium edition & source attribution section placed strictly after the verbatim Project Gutenberg License section. |
| `isValidExportCoverAsset` | `(coverAsset)` | Validates that an optional export cover asset contains non-empty binary bytes and a supported JPEG/PNG MIME type. |
| `renderExportChapterHeaderXhtml` | `(chapter, index, totalChapters, indent (optional))` | Renders the standardized XHTML chapter header shared between standalone HTML and EPUB 3 exports. |
| `renderBookTitlePageXhtml` | `(prepared, options)` | Renders the standardized archival title page shared across Web HTML and EPUB 3 exports. |

### `export-html.ts` — Standalone UTF-8 HTML5 Archive Exporter

Generates self-contained offline HTML5 editions (`buildBookHtmlDocument`) featuring Bookarium `<head>` Dublin Core / OpenGraph metadata, a strict `<meta http-equiv="Content-Security-Policy">` sandbox header (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'`), website-seeded Day/Sepia/Dark CSS variable inheritance with an accessible zero-JS pure-CSS theme switcher pill (`@media print` safe, no OS `prefers-color-scheme` override), linked Table of Contents, magic-byte-verified chunked Base64 inline JPEG/PNG cover embedding, intact Project Gutenberg license matter, and the `#bookarium-edition` closing attribution section.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `normalizeHtmlExportTheme` | `(theme)` | Normalizes an arbitrary theme string to `'light' | 'sepia' | 'dark'`, defaulting to `'light'`. |
| `buildBookHtmlDocument` | `(rawText, metadata, coverAsset, options)` | Generates a standalone UTF-8 HTML document with Bookarium `<head>` metadata, linked Table of Contents, optional embedded Base64 cover artwork, formatted chapters, intact Project Gutenberg license, and closing Bookarium attribution page. |

### `export-epub.ts` — Client-Side EPUB 3 (+ EPUB 2 NCX) Package Generator (`fflate`)

Packages standards-compliant `.epub` ZIP archives (`buildBookEpubArchive`) using `fflate` with an uncompressed entry-0 `mimetype` (`application/epub+zip`), `META-INF/container.xml`, theme-neutral `OEBPS/styles.css`, Dublin Core `OEBPS/content.opf` (gating `<dc:rights>` intact-license claims on `prepared.hasLicenseSection`), `OEBPS/nav.xhtml` + `OEBPS/toc.ncx`, optional `OEBPS/cover.{jpg,png}`, per-chapter XHTML files, and closing `OEBPS/bookarium-colophon.xhtml`.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `buildBookEpubArchive` | `(rawText, metadata, coverAsset, options)` | Packages raw Gutenberg text, Bookarium metadata, optional cover bytes, and closing Bookarium edition colophon into a valid EPUB 3 (+ EPUB 2 `toc.ncx`) ZIP archive. |

### `types.ts` — Type Contracts & Centralized Parser Configuration

Defines `ChapterSection`, `DynamicBookPassage`, and the immutable `GUTENBERG_PARSER_CONFIG` parameter dictionary.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `GUTENBERG_PARSER_CONFIG` | `constant` | Exported constant / dictionary |

### `src/lib/epub/epub-reader.ts` — Bounded Client-Side EPUB / HTML-ZIP Reader Engine

Unpacks EPUB 2/3 & `-h.zip` archives (`25 MiB` compressed / `64 MiB` unpacked / `2,500` entries / `500` spine items) via pre-decompression `fflate` filter bounds (blocking Windows drive paths, duplicate/stored size tampering, and unpacked overflow before inflating), enforces namespace-scoped `DOMParser` sanitization (`html`/`svg`/`math`, strict `xmlns`, safe `fill`/`stroke` colors, stray `<title>` drop, `epub-`-prefixed IDs & `#href`s) into pure React JSX chapter ASTs (`nonProse: true` on `<svg>`/`<math>`/`<img>`, magic-byte-verified raster-only `blob:` URLs), and re-exports pure block pagination from `epub-pagination.ts`.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `MAX_ARCHIVE_COMPRESSED_BYTES` | `constant` | Exported constant / dictionary |
| `MAX_ARCHIVE_UNPACKED_BYTES` | `constant` | Exported constant / dictionary |
| `MAX_ARCHIVE_DEFLATE_RATIO` | `constant` | Exported constant / dictionary |
| `MAX_ARCHIVE_ENTRY_COUNT` | `constant` | Exported constant / dictionary |
| `MAX_ARCHIVE_SPINE_ITEMS` | `constant` | Exported constant / dictionary |
| `MAX_ARCHIVE_DOM_DEPTH` | `constant` | Exported constant / dictionary |
| `unzipBoundedArchive` | `(bytes)` | Decompresses `.epub` or `-h.zip` bytes via Central Directory validation + dynamically imported streaming `fflate.Unzip` under strict compressed (`MAX_ARCHIVE_COMPRESSED_BYTES`), live unpacked (`MAX_ARCHIVE_UNPACKED_BYTES`), per-entry ratio (`MAX_ARCHIVE_DEFLATE_RATIO`), entry-count (`MAX_ARCHIVE_ENTRY_COUNT`), and path-traversal bounds. |
| `parseRichArchive` | `(bytes, format, options)` | Unpacks and parses an `.epub` (OPF spine, NAV/NCX TOC) or `.html.zip` archive into allowlist-sanitized `EpubNode[]` chapters, optional embedded raster assets, and `revokeAssetUrls()`. |

### `src/lib/epub/epub-pagination.ts` — Pure Zero-DOM EPUB / HTML-ZIP Block Splitting & Pagination Engine

Collects sanitized `EpubNode[]` trees into logical `EpubBlock[]` segments (`collectBlocksFromNodes`), excludes `nonProse` subtrees (`svg`/`math`/`img`) during prose extraction (`extractProseTextFromNodes`), splits single-file HTML-ZIP documents on top-level `h1`/`h2` headings (`splitSingleHtmlBlocksIntoChapters`), and paginates blocks into cumulative `ChapterSection[]` slices (`paginateRichChapterBlocks`, `buildPaginatedRichChapters`).

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `extractProseTextFromNodes` | `(nodes)` | Collects normalized inline prose text from an `EpubNode[]` tree while excluding `nonProse` subtrees (`svg`, `math`, `img`) so annotation and TTS offsets stay 1:1. |
| `collectBlocksFromNodes` | `(nodes)` | Groups sanitized inline and block `EpubNode[]` trees into logical `EpubBlock[]` segments. |
| `deriveChapterHeadingFromBlocks` | `(blocks, fallbackLabel)` | Derives a chapter heading from the opening `h1`–`h3` block when present, else falls back. |
| `splitSingleHtmlBlocksIntoChapters` | `(blocks, startChapterId, fallbackTitle (optional), sourceDocPath)` | Splits a single-file HTML-ZIP block stream cleanly into chapters on top-level `h1`/`h2` headings. |
| `paginateRichChapterBlocks` | `(blocks, fontSize (optional))` | Paginates a rich chapter's `EpubBlock[]` AST sequence by character budget into synchronized plain-text `pages` and JSX `richPages` arrays. |
| `buildPaginatedRichChapters` | `(chapters, fontSize (optional))` | Maps parsed rich chapters through `paginateRichChapterBlocks` into `ChapterSection[]` with global cumulative `startPageNumber` coordinates and `richPagesByChapter`. |

### `src/lib/epub/export-rich-formats.ts` — Client-Side EPUB <-> HTML Rich Cross-Converter

Converts rich EPUB 2/3 archives into standalone Day/Sepia/Dark `.html` files (`buildRichHtmlFromArchive`) protected by a strict `<meta http-equiv="Content-Security-Policy">` header (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'`) and `-h.zip` archives into EPUB 3 `.epub` containers (`buildEpubFromHtmlZipArchive`) inside the browser.

**Exported Functions & Symbols:**

| Symbol | Signature | Contract / Rationale |
|---|---|---|
| `buildRichHtmlFromArchive` | `(archiveBytes, sourceFormat, metadata, options)` | Converts a `.epub` or `.html.zip` archive into a self-contained single-file UTF-8 `.html` document with Day/Sepia/Dark theme switching, inline Base64 raster images, and preserved MathML/SVG. |
| `buildEpubFromHtmlZipArchive` | `(archiveBytes, metadata)` | Converts a `.html.zip` archive into a valid EPUB 3 (`.epub`) package preserving sanitized XHTML chapters, embedded raster images, MathML, SVG geometry, and Bookarium colophon. |

---

## 🔍 Heuristic Parser Rules & Segmentation Logic

### 1. Heading Normalization (`normalizeHeadingId`)
To bridge the gap between front-matter Tables of Contents and actual body chapters, headings are mapped to a canonical key format (`${prefix}-${num}`):
- **Keyword Headings (`DIVISION_KEYWORD_PATTERN`)**: `CHAPTER`, `BOOK`, `ACT`, `SCENE`, `PART`, `CANTO`, `SECTION`, `STORY`, `TALE`, `STAVE`, `LETTER`, `ADVENTURE`, `VOLUME`, `EPISODE`, and `FIT` (Arabic/Roman numerals or `SPELLED_NUMBER_PATTERN`, stripping optional leading `THE`, e.g., `CHAPTER ONE` -> `ch-one`, `BOOK THE FIRST` -> `bo-first`).
- **Roman Numeral TOC**: `I. THE HIRED CAR` maps to `ch-i`.
- **Arabic Numeral TOC**: `1. Down the Rabbit-Hole` maps to `ch-1`.
- **Casing Rule**: Roman numerals in chapter titles are strictly formatted uppercase (`Chapter I: The Hired Car`, `Chapter XVI`).

### 2. Chapter Subtitle Harvesting (`recordSubtitle`)
Subtitles are harvested across three primary vectors:
1. **Keyword Subtitles**: Matches `CHAPTER I: THE HIRED CAR` or `CHAPTER 1 - THE HIRED CAR`. Trailing page numbers (e.g. `... 24`) are stripped and titles are title-cased.
2. **Front-Matter TOC Items**: Matches items like `I. THE HIRED CAR 1` or `1. Down the Rabbit-Hole ... 1`. Strips dot-leaders (`...`) and trailing page numbers.
3. **Standalone Body Subtitles**: When a book lacks a front-matter TOC (or the TOC entry was wrapped), the parser checks the lines immediately following `CHAPTER [num]` in the body. If a standalone 2–90 character line is followed by a blank line and contains no ending punctuation, it is harvested as the chapter subtitle.

### 3. Phantom Chapter & Analytical TOC Deduplication
When a book includes a Table of Contents in the front-matter, naive splitters treat TOC lines as individual chapters. Bookarium applies layered deduplication guards:
- **Duplicate Heading Guard Condition**: A candidate chapter is only dropped as a ghost TOC listing in O(N) reverse-indexed linear time (`filterTocMatches`) if it is preceded by/contained in front-matter TOC bounds (`isVeryShort` `item.bodyLength < 180` via `GUTENBERG_PARSER_CONFIG.TOC_MAX_HEADING_LENGTH`) **AND** `hasLaterDuplicate` (the final occurrence of that normalized heading appears later in the text).
- **Analytical Synopsis & TOC Cluster Guards**: `isAnalyticalTocEntry` suppresses plot-synopsis TOC blocks within `TOC_ANALYTICAL_MAX_LENGTH` (`< 2000` bytes) when paired with a matching subsequent section (`bodyLength >= 2000`), and front-matter cluster pruning discards tight TOC clusters below `TOC_CLUSTER_BODY_THRESHOLD` (`< 25000` bytes).
- **Safety**: Legitimate short chapters (e.g. epigrams, author notes) are never dropped because they lack later duplicates.

### 4. Sentence-Snapped Virtual Pagination (`paginateChapterContent`)
Splits prose without ever breaking words across virtual page turns using a 3-tier boundary hierarchy:
1. **Paragraph Boundary (`\n\n`)**: Preferred split within the search window `[0.75 * charsPerPage, charsPerPage + 60]`.
2. **Sentence Boundary (`[.!?]["'”’»)]?\s+`)**: Snaps to full sentences (including UTF-8 curly quotes, guillemets, and parentheticals) if no paragraph break is present.
3. **Word Boundary (`\s`)**: Snaps to the nearest word boundary before `charsPerPage`.
4. **Off-Thread Worker `bookIdentity`/`contentText` Reuse (`gutenberg.worker.ts`)**: Caches the most recent parsed `rawChapters` tree by `bookIdentity` and `contentText` so live `fontSize` ticks omit re-cloning multi-MB `contentText` and omit redundant `rawChapters` from `GutenbergWorkerOutput`, recalculating only `calculateVolumePageSpread` (while `parseRichArchive` yields to the browser every `12ms` across multi-spine EPUBs).

### 5. Paragraph Reflow & Typographic Polish (`reflowGutenbergParagraphs` & `formatGutenbergTypography`)
- Joins single hard newlines (70–75 chars) with a single space for responsive fluid reading across any device viewport.
- Preserves poetry, alternating-indent verse (`2+` spaces on continuation lines with `maxTrimmedLen <= 62` & `avgTrimmedLen <= 52` so 70-column dramatic prose speeches still unwrap), unindented short-line verse (`isShortVerse`: `lines.length >= 3 && maxTrimmedLen < 45`), and blockquotes (`4+` spaces on all lines).
- Converts 2-hyphen prose tokens (`--`) to typographic em-dashes (`—`) while preserving `+--+` / `|--|` ASCII tables and `---` dividers, strips Gutenberg `_italic_` wrappers while preserving Victorian redacted blanks (`Captain ____ of the ____ Regiment`, `17__`) and `snake_case`, and supports opt-in `preserveVerbatimTypography: true` to unwrap hard lines while leaving Project Gutenberg license/header punctuation (`--`, `_`) 100% verbatim.

### 6. Fallback Literary Division Segmentation & Display Heading Deduplication (`stripDuplicateLeadingChapterHeading`)
- **Strategy 1B (Spelled & Literary Divisions)**: When Strategy 1A finds `<= 1` match, scans for spelled-out chapter numbers (`CHAPTER ONE..THIRTY`, `BOOK THE FIRST`, ordinals `SECOND..TWENTIETH`) and literary divisions (`STAVE`, `LETTER`, `ADVENTURE`, `EPISODE`, `FIT`, `VOLUME`), guarded against isolated mid-book embedded letters.
- **Strategy 2 (Front-Matter TOC Extraction)**: When Strategy 1A/1B yields `<= 2` matches, parses a front-matter `CONTENTS` / `TABLE OF CONTENTS` / `INDEX` list (`3 <= title.length < 80` with dot-leaders or trailing page numbers inside `TOC_SLICE_BYTES`) and resolves matching prose headings (`>= 2` matches) later in `mainBody`.
- **Strategy 3 (Whitespace-Isolated Anthology Works)**: When earlier strategies yield `<= 1` match, detects blank-line-isolated uppercase or titled openings (`Introduction`, `Preface`, `Prologue`, `Epilogue`, `Conclusion`, `3 <= length <= 60`, footnote brackets stripped, excluding Gutenberg legal notices and `LETTER` headings) separated by at least `ANTHOLOGY_MIN_DISTANCE_CHARS` (`1000` chars) when `>= 2` candidates qualify.
- **Zero-Offset-Shift Display Deduplication**: `stripDuplicateLeadingChapterHeading` and `formatReaderDisplayContent` strip redundant leading heading/subtitle lines on Page 1 when the Reader Surface renders `<h2>{chapter.displayTitle}</h2>` above them, while keeping `chapter.content` unchanged during pagination and search indexing.

### 7. Single-Section Colophon & Verbatim License Preservation (`parseGutenbergChapters`)
- When an unabridged volume contains no recognizable structural chapter headings (`validMatches.length === 0`) and falls back to a single `Complete Volume` section at `id: 0` (preserving `chapterIndex: 0` bookmark/highlight section coordinates), any `preBody` header notice preceding `*** START OF THE PROJECT GUTENBERG EBOOK ... ***` (including Project Gutenberg Section `1.E.1`) is prepended verbatim (`preserveVerbatimTypography: true`) at the top of `Complete Volume` ahead of the reflowed `mainBody`.
- Whenever `postBody` text follows `*** END OF THE PROJECT GUTENBERG EBOOK ... ***`, a dedicated license section (`id: 1`, `displayTitle: "Colophon & License"`) is appended with `preserveVerbatimTypography: true` (and serialized via `isValidExportCoverAsset`, `renderExportChapterHeaderXhtml`, and `renderBookTitlePageXhtml` with verbatim escaping inside `.html`/`.epub` exports without `_italic_` -> `<em>` mutation) to guarantee 100% Project Gutenberg Section `1.E.1`/`1.E.6` trademark and license compliance.

### 8. Rich Archive (`.epub` / `.html.zip`) Parsing, Sanitization & Cross-Conversion (`src/lib/epub/`)
- **Pre-Decompression Zip-Bomb & Path-Traversal Defense (`unzipBoundedArchive`)**: Rejects compressed payloads exceeding `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`), unpacked totals above `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), archives above `MAX_ARCHIVE_ENTRY_COUNT` (`2,500` entries), `<spine>` lists exceeding `MAX_ARCHIVE_SPINE_ITEMS` (`500` items), `MAX_ARCHIVE_DOM_DEPTH` (`64`) nested DOM/AST recursion, stored-entry and DEFLATE unpacked `size !== originalSize` header mismatches, duplicate normalized entries, and any `..`, backslash, or drive/root-prefixed ZIP entry paths inside the pre-inflation `fflate` `filter` callback.
- **Namespace-Scoped Pure-JSX `DOMParser` Allowlist & Raster-Only Images (`parseRichArchive`, `EpubContentRenderer.tsx`)**: Parses EPUB OPF/NCX/NAV spines and HTML-ZIP chapters strictly through a namespace-scoped (`html` / `svg` / `math`) element/attribute allowlist into pure React JSX AST nodes (zero `dangerouslySetInnerHTML`, `<script>`, `<iframe>`, `on*` handlers, `@font-face`, stray HTML `<title>` nodes, or external `http(s):` media; strict `xmlns`, SVG-safe `fill`/`stroke` hex/color literals banning `url(...)`, and `epub-`-prefixed IDs/`#href`s scoped via `containerRef.current?.contains` in `EpubContentRenderer`); tags `<svg>`, `<math>`, and `<img>` elements as `nonProse: true` so prose quote/TTS extractors skip graphic/math markup; and maps magic-byte-verified raster images (`jpeg`/`png`/`gif`/`webp`) to tracked `blob:` URLs revoked cleanly by `useRichBookArchive` on unmount.
- **Paginated Rich Virtual Spread & Browser Cross-Conversion (`buildPaginatedRichChapters`, `export-rich-formats.ts`, `export-html.ts`)**: Paginates sanitized chapter block trees (`MAX_DECODED_CHAPTER_HTML_BYTES = 1 MiB`) to fit dynamic `fontSize` / reading mode without splitting atomic figures/tables, and cross-converts cached/fetched `.epub` and `-h.zip` archives into strict CSP-hardened (`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';">`) offline `.html` (`buildRichHtmlFromArchive`) or EPUB 3 `.epub` (`buildEpubFromHtmlZipArchive`) packages.

---

## 🔒 Verification & Compliance

This living specification is synchronized programmatically by **Pass 4 of the 7-Gateway Quality Engine** (`npm run verify` / `npm run docs:sync`), structurally verified in **Pass 5**, and guarded against AST drift in CI via `git diff --exit-code`.
