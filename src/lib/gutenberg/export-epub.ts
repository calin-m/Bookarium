/**
 * @module src/lib/gutenberg/export-epub
 * @scope Client-side EPUB 3 (+ EPUB 2 `toc.ncx` compatibility) archive generator (`buildBookEpubArchive`) packaging structured XHTML chapters, Bookarium Dublin Core metadata (`OEBPS/content.opf`), EPUB 3 `nav.xhtml`, optional binary cover artwork, intact Project Gutenberg license sections, and the closing Bookarium edition page via `fflate`.
 * @invariant Store `mimetype` (`application/epub+zip`) strictly as the first ZIP entry uncompressed (`level: 0`), escape all XML/XHTML strings via single-pass `escapeXmlText`, keep global stylesheet theme colors neutral so hardware e-readers preserve Light/Sepia/Night modes, preserve verbatim Project Gutenberg license matter before `OEBPS/bookarium-colophon.xhtml`, and keep `fflate` dynamically imported by UI triggers to avoid initial route bundle bloat.
 * @rationale Building standards-compliant `.epub` containers directly in-browser from existing plain-text + cover streams unlocks Apple Books, Kobo, and Kindle (Send to Kindle) offline reading with zero server storage multiplication and zero external Gutenberg hotlinking.
 * @adr ADR-017, ADR-081, ADR-082
 */

import { strToU8, zipSync, type Zippable } from 'fflate';
import {
  buildExportFilename,
  escapeXmlText,
  prepareBookExportDocument,
  renderBookariumColophonXhtml,
  SHARED_EXPORT_BODY_CSS,
  type ExportBookMetadata,
  type ExportCoverAsset,
} from './export-shared';

export interface BuiltEpubExportResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: 'application/epub+zip';
}

const EPUB_STYLESHEET = `
body {
  margin: 0;
  padding: 0 0.5em;
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.6;
}
nav#toc ol {
  padding-left: 1.3em;
  line-height: 1.65;
}
${SHARED_EXPORT_BODY_CSS}
`.trim();

function wrapXhtmlPage(
  language: string,
  pageTitle: string,
  bodyContent: string
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXmlText(language)}" lang="${escapeXmlText(language)}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXmlText(pageTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
${bodyContent}
</body>
</html>
`;
}

/**
 * Packages raw Gutenberg text, Bookarium metadata, optional cover bytes, and closing
 * Bookarium edition colophon into a valid EPUB 3 (+ EPUB 2 `toc.ncx`) ZIP archive.
 */
export function buildBookEpubArchive(
  rawText: string,
  metadata: ExportBookMetadata,
  coverAsset?: ExportCoverAsset | null,
  options?: { generatedIso?: string }
): BuiltEpubExportResult {
  const prepared = prepareBookExportDocument(rawText, metadata, options);
  const filename = buildExportFilename(prepared.bookId, prepared.title, '.epub');
  const uniqueId = `urn:bookarium:pg:${prepared.bookId}`;

  const hasValidCover = Boolean(
    coverAsset &&
      coverAsset.bytes &&
      coverAsset.bytes.length > 0 &&
      (coverAsset.mimeType === 'image/jpeg' || coverAsset.mimeType === 'image/png')
  );
  const coverFilename =
    hasValidCover && coverAsset?.mimeType === 'image/png' ? 'cover.png' : 'cover.jpg';
  const coverMediaType = hasValidCover && coverAsset ? coverAsset.mimeType : 'image/jpeg';

  // 1. Title Page XHTML (plus optional cover image)
  const coverImageHtml = hasValidCover
    ? `\n  <div class="cover-art-wrap">\n    <img src="${coverFilename}" alt="Cover of ${escapeXmlText(prepared.title)}" class="cover-art" />\n  </div>`
    : '';
  const titlePageXhtml = wrapXhtmlPage(
    prepared.language,
    prepared.title,
    `<div class="title-page">${coverImageHtml}
  <span class="edition-badge">${escapeXmlText(prepared.siteName)} EPUB Edition · PG #${prepared.bookId}</span>
  <h1>${escapeXmlText(prepared.title)}</h1>
  <p class="edition-author">by ${escapeXmlText(prepared.authorsLabel)}</p>${
      prepared.translatorsLabel
        ? `\n  <p class="edition-author">Translated by ${escapeXmlText(prepared.translatorsLabel)}</p>`
        : ''
    }
</div>`
  );

  // 2. Per-Chapter XHTML Pages + Final Bookarium Colophon Page
  const chapterEntries = prepared.chapters.map((chapter, idx) => {
    const kicker = chapter.isLicenseSection
      ? 'License &amp; Distribution Notice'
      : `Section ${idx + 1} of ${prepared.chapters.length}`;
    const body = `<header class="chapter-header">
  <span class="chapter-kicker">${kicker}</span>
  <h2>${escapeXmlText(chapter.displayTitle)}</h2>
</header>
${chapter.bodyXhtml}`;

    return {
      id: `chapter-${idx + 1}`,
      href: chapter.filename,
      title: chapter.displayTitle,
      xhtml: wrapXhtmlPage(prepared.language, chapter.displayTitle, body),
    };
  });

  const colophonHref = 'bookarium-colophon.xhtml';
  const colophonTitle = 'About This Bookarium Edition';
  const colophonXhtml = wrapXhtmlPage(
    prepared.language,
    colophonTitle,
    renderBookariumColophonXhtml(prepared, 'EPUB 3')
  );

  // 3. EPUB 3 Navigation Document (`OEBPS/nav.xhtml`)
  const navEntries = [
    { href: 'titlepage.xhtml', label: 'Title Page' },
    ...chapterEntries.map((ch) => ({ href: ch.href, label: ch.title })),
    { href: colophonHref, label: colophonTitle },
  ];
  const navItemsXml = navEntries
    .map((entry) => `      <li><a href="${entry.href}">${escapeXmlText(entry.label)}</a></li>`)
    .join('\n');
  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXmlText(prepared.language)}" lang="${escapeXmlText(prepared.language)}">
<head>
  <meta charset="UTF-8" />
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
${navItemsXml}
    </ol>
  </nav>
</body>
</html>
`;

  // 4. EPUB 2 Compatibility NCX (`OEBPS/toc.ncx`)
  const ncxNavPoints = navEntries
    .map(
      (entry, index) => `    <navPoint id="navPoint-${index + 1}" playOrder="${index + 1}">
      <navLabel><text>${escapeXmlText(entry.label)}</text></navLabel>
      <content src="${entry.href}" />
    </navPoint>`
    )
    .join('\n');
  const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXmlText(uniqueId)}" />
    <meta name="dtb:depth" content="1" />
    <meta name="dtb:totalPageCount" content="0" />
    <meta name="dtb:maxPageNumber" content="0" />
  </head>
  <docTitle>
    <text>${escapeXmlText(prepared.title)}</text>
  </docTitle>
  <navMap>
${ncxNavPoints}
  </navMap>
</ncx>
`;

  // 5. OPF Package Metadata & Manifest (`OEBPS/content.opf`)
  const creatorElements =
    prepared.authors.length > 0
      ? prepared.authors
          .map((author) => `    <dc:creator>${escapeXmlText(author)}</dc:creator>`)
          .join('\n')
      : '    <dc:creator>Anonymous</dc:creator>';
  const translatorElements =
    prepared.translators.length > 0
      ? '\n' +
        prepared.translators
          .map(
            (translator, idx) =>
              `    <dc:contributor id="translator-${idx + 1}">${escapeXmlText(translator)}</dc:contributor>\n    <meta refines="#translator-${idx + 1}" property="role" scheme="marc:relators">trl</meta>`
          )
          .join('\n')
      : '';
  const subjectElements =
    prepared.subjects.length > 0
      ? '\n' +
        prepared.subjects
          .map((subject) => `    <dc:subject>${escapeXmlText(subject)}</dc:subject>`)
          .join('\n')
      : '';
  const coverMetaTag = hasValidCover
    ? '\n    <meta name="cover" content="cover-image" />'
    : '';

  const manifestItems = [
    '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />',
    '    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />',
    '    <item id="styles" href="styles.css" media-type="text/css" />',
    ...(hasValidCover
      ? [
          `    <item id="cover-image" href="${coverFilename}" media-type="${coverMediaType}" properties="cover-image" />`,
        ]
      : []),
    '    <item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml" />',
    ...chapterEntries.map(
      (ch) => `    <item id="${ch.id}" href="${ch.href}" media-type="application/xhtml+xml" />`
    ),
    `    <item id="bookarium-colophon" href="${colophonHref}" media-type="application/xhtml+xml" />`,
  ].join('\n');

  const spineItems = [
    '    <itemref idref="titlepage" />',
    ...chapterEntries.map((ch) => `    <itemref idref="${ch.id}" />`),
    '    <itemref idref="bookarium-colophon" />',
  ].join('\n');

  const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">
    <dc:identifier id="bookid">${escapeXmlText(uniqueId)}</dc:identifier>
    <dc:title>${escapeXmlText(prepared.title)}</dc:title>
${creatorElements}${translatorElements}
    <dc:language>${escapeXmlText(prepared.language)}</dc:language>
    <dc:publisher>${escapeXmlText(prepared.siteName)}</dc:publisher>
    <dc:source>${escapeXmlText(prepared.shareUrl)} (Project Gutenberg #${prepared.bookId})</dc:source>
    <dc:description>${escapeXmlText(prepared.description)}</dc:description>
    <dc:rights>Public domain text sourced from Project Gutenberg; check local copyright laws before redistribution. Packaged cleanly with full Project Gutenberg License intact.</dc:rights>${subjectElements}
    <meta property="dcterms:modified">${escapeXmlText(prepared.generatedIso)}</meta>${coverMetaTag}
  </metadata>
  <manifest>
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>
`;

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>
`;

  // Assemble ZIP entries strictly keeping uncompressed `mimetype` as entry #0
  const archiveEntries: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': [strToU8(containerXml), { level: 6 }],
    'OEBPS/content.opf': [strToU8(contentOpf), { level: 6 }],
    'OEBPS/nav.xhtml': [strToU8(navXhtml), { level: 6 }],
    'OEBPS/toc.ncx': [strToU8(tocNcx), { level: 6 }],
    'OEBPS/styles.css': [strToU8(EPUB_STYLESHEET), { level: 6 }],
    'OEBPS/titlepage.xhtml': [strToU8(titlePageXhtml), { level: 6 }],
    'OEBPS/bookarium-colophon.xhtml': [strToU8(colophonXhtml), { level: 6 }],
  };

  if (hasValidCover && coverAsset) {
    archiveEntries[`OEBPS/${coverFilename}`] = [coverAsset.bytes, { level: 0 }];
  }

  for (const ch of chapterEntries) {
    archiveEntries[`OEBPS/${ch.href}`] = [strToU8(ch.xhtml), { level: 6 }];
  }

  const bytes = zipSync(archiveEntries);
  return {
    bytes,
    filename,
    mimeType: 'application/epub+zip',
  };
}
