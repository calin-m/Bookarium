/**
 * @module src/lib/epub/export-rich-formats
 * @scope Client-side cross-format converter (`buildRichHtmlFromArchive`, `buildEpubFromHtmlZipArchive`) transforming sanitized `.epub` and `.html.zip` archives into standalone themed `.html` documents or spec-compliant EPUB 3 `.epub` packages with zero server involvement.
 * @invariant Reuse `parseRichArchive` (`epub-reader.ts`) strictly under `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`) and `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), escape every text node and attribute via single-pass `escapeXmlText`, strip internal `data-archive-path` and `data-epub-target-doc` attributes on export, restrict inline `data:` images to validated raster MIME types (`image/jpeg|png|gif|webp`) encoded in chunked Base64, emit an explicit sandbox `<meta http-equiv="Content-Security-Policy" ... />` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';`) on `.html` output, store EPUB `mimetype` uncompressed (`level: 0`), emit zero inline `<script>` tags, and include the Bookarium closing attribution colophon.
 * @rationale Converting between `.epub` and `.html.zip` directly in-browser via `fflate` and sanitized AST serialization preserves diagrams, MathML equations, SVG vector art, and tables without inflating R2 storage or server compute.
 * @adr ADR-017, ADR-081, ADR-082, ADR-089
 */

import { strToU8, zipSync, type Zippable } from 'fflate';
import {
  buildExportFilename,
  escapeXmlText,
  renderBookariumColophonXhtml,
  SHARED_EXPORT_BODY_CSS,
  type ExportBookMetadata,
} from '@/lib/gutenberg/export-shared';
import { normalizeHtmlExportTheme, type HtmlExportTheme } from '@/lib/gutenberg/export-html';
import { formatAuthorNames } from '@/lib/utils';
import { SITE_CONFIG } from '@/config/site-config';
import { buildBookShareUrl } from '@/lib/redirect-sanitizer';
import {
  parseRichArchive,
  type EmbeddedRasterImage,
  type EpubNode,
} from './epub-reader';

export interface RichHtmlExportResult {
  content: string;
  filename: string;
  mimeType: 'text/html;charset=utf-8';
}

export interface RichEpubExportResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: 'application/epub+zip';
}

const BASE64_CHUNK_SIZE = 0x8000;

function uint8ToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

const VOID_HTML_TAGS = new Set(['br', 'hr', 'img']);

function serializeEpubNodeToXhtml(
  node: EpubNode,
  imageResolver: (archivePath: string) => string | null
): string {
  if (node.type === 'text') {
    return escapeXmlText(node.text);
  }

  const attrs = { ...node.attrs };
  const archivePath = attrs['data-archive-path'];
  delete attrs['data-archive-path'];
  delete attrs['data-epub-target-doc'];

  if (node.tag === 'img' && archivePath) {
    const resolvedSrc = imageResolver(archivePath);
    if (!resolvedSrc) return '';
    attrs.src = resolvedSrc;
  }

  const attrStr = Object.entries(attrs)
    .map(([k, v]) => ` ${escapeXmlText(k)}="${escapeXmlText(v)}"`)
    .join('');

  if (VOID_HTML_TAGS.has(node.tag)) {
    return `<${node.tag}${attrStr} />`;
  }

  const inner = node.children.map((c) => serializeEpubNodeToXhtml(c, imageResolver)).join('');
  return `<${node.tag}${attrStr}>${inner}</${node.tag}>`;
}

function buildPreparedColophonMetadata(
  metadata: ExportBookMetadata,
  fallbackLanguage?: string
) {
  const authorNames =
    metadata.authorNames && metadata.authorNames.length > 0
      ? metadata.authorNames
      : metadata.authors && metadata.authors.length > 0
        ? metadata.authors.map((a) => formatAuthorNames([a])).filter(Boolean)
        : ['Public Domain Author'];
  const authorsLabel = authorNames.join(', ');
  const language = metadata.languages?.[0] || fallbackLanguage || 'en';
  const shareUrl = buildBookShareUrl(metadata.id);

  return {
    bookId: metadata.id,
    title: metadata.title || `Bookarium Volume #${metadata.id}`,
    authors: authorNames,
    authorsLabel,
    translators: [],
    translatorsLabel: '',
    language,
    subjects: metadata.subjects || [],
    description: `${metadata.title} by ${authorsLabel}`,
    shareUrl,
    siteUrl: SITE_CONFIG.SITE_URL,
    siteName: SITE_CONFIG.NAME,
    pgUrl: SITE_CONFIG.GUTENBERG_EBOOK(metadata.id),
    chapters: [],
    hasLicenseSection: false,
    generatedIso: new Date().toISOString().slice(0, 10),
  };
}

/**
 * Converts a `.epub` or `.html.zip` archive into a self-contained single-file UTF-8 `.html`
 * document with Day/Sepia/Dark theme switching, inline Base64 raster images, and preserved MathML/SVG.
 */
export async function buildRichHtmlFromArchive(
  archiveBytes: Uint8Array,
  sourceFormat: 'epub' | 'html_zip',
  metadata: ExportBookMetadata,
  options?: { theme?: string | null }
): Promise<RichHtmlExportResult> {
  const parsed = await parseRichArchive(archiveBytes, sourceFormat, {
    createBlobUrls: false,
    collectInlineImages: true,
  });

  try {
    const activeTheme: HtmlExportTheme = normalizeHtmlExportTheme(options?.theme);
    const inlineImages = parsed.inlineImages || {};
    const dataUriCache = new Map<string, string>();

    const resolveDataUri = (archivePath: string): string | null => {
      const cached = dataUriCache.get(archivePath);
      if (cached) return cached;
      const img: EmbeddedRasterImage | undefined = inlineImages[archivePath];
      if (!img) return null;
      const uri = `data:${img.mimeType};base64,${uint8ToBase64(img.bytes)}`;
      dataUriCache.set(archivePath, uri);
      return uri;
    };

    const tocLinks = parsed.chapters
      .map(
        (ch, idx) =>
          `<li><a href="#chapter-${idx + 1}">${escapeXmlText(ch.displayTitle)}</a></li>`
      )
      .join('\n');

    const chaptersHtml = parsed.chapters
      .map((ch, idx) => {
        const blocksHtml = ch.blocks
          .map((block) =>
            block.nodes.map((n) => serializeEpubNodeToXhtml(n, resolveDataUri)).join('')
          )
          .join('\n');
        return `<section id="chapter-${idx + 1}" class="rich-chapter">\n${blocksHtml}\n</section>`;
      })
      .join('\n<hr />\n');

    const colophonMeta = buildPreparedColophonMetadata(metadata, parsed.language);
    const colophonHtml = renderBookariumColophonXhtml(
      colophonMeta,
      'HTML Archive Edition'
    );

    const content = `<!DOCTYPE html>
<html lang="${escapeXmlText(colophonMeta.language)}">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXmlText(colophonMeta.title)} — ${escapeXmlText(colophonMeta.authorsLabel)}</title>
  <style>
    html, body { margin: 0; padding: 0; }
    .theme-radio { position: fixed; opacity: 0; pointer-events: none; }
    .bookarium-page {
      --book-bg: #fcfbf9; --book-fg: #1f1b18; --book-link: #8b3e22; --book-border: rgba(31, 27, 24, 0.18);
      min-height: 100vh; background: var(--book-bg); color: var(--book-fg);
      font-family: Georgia, "Times New Roman", serif; font-size: 18px; line-height: 1.7;
    }
    #bookarium-theme-sepia:checked ~ .bookarium-page {
      --book-bg: #2b1d16; --book-fg: #fef6eb; --book-link: #f59e0b; --book-border: rgba(254, 246, 235, 0.22);
    }
    #bookarium-theme-dark:checked ~ .bookarium-page {
      --book-bg: #0f172a; --book-fg: #e2e8f0; --book-link: #38bdf8; --book-border: rgba(226, 232, 240, 0.22);
    }
    .reader-container { max-width: 72ch; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
    .theme-bar { display: flex; gap: 0.5rem; justify-content: flex-end; margin-bottom: 1.5rem; font-family: system-ui, sans-serif; font-size: 0.85rem; }
    .theme-bar label { padding: 0.25rem 0.65rem; border: 1px solid var(--book-border); border-radius: 9999px; cursor: pointer; }
    a { color: var(--book-link); }
    img, svg { max-width: 100%; height: auto; }
    ${SHARED_EXPORT_BODY_CSS}
  </style>
</head>
<body>
  <input class="theme-radio" type="radio" name="bookarium-theme" id="bookarium-theme-light"${activeTheme === 'light' ? ' checked' : ''} />
  <input class="theme-radio" type="radio" name="bookarium-theme" id="bookarium-theme-sepia"${activeTheme === 'sepia' ? ' checked' : ''} />
  <input class="theme-radio" type="radio" name="bookarium-theme" id="bookarium-theme-dark"${activeTheme === 'dark' ? ' checked' : ''} />
  <div class="bookarium-page">
    <main class="reader-container">
      <div class="theme-bar" role="group" aria-label="Reading Theme">
        <label for="bookarium-theme-light">Day</label>
        <label for="bookarium-theme-sepia">Sepia</label>
        <label for="bookarium-theme-dark">Dark</label>
      </div>
      <header>
        <h1>${escapeXmlText(colophonMeta.title)}</h1>
        <p><em>by ${escapeXmlText(colophonMeta.authorsLabel)}</em></p>
      </header>
      <nav aria-label="Table of Contents">
        <h2>Contents</h2>
        <ol>${tocLinks}</ol>
      </nav>
      <hr />
      ${chaptersHtml}
      <hr />
      ${colophonHtml}
    </main>
  </div>
</body>
</html>`;

    return {
      content,
      filename: buildExportFilename(colophonMeta.bookId, colophonMeta.title, '.html'),
      mimeType: 'text/html;charset=utf-8',
    };
  } finally {
    parsed.revokeAssetUrls();
  }
}

/**
 * Converts a `.html.zip` archive into a valid EPUB 3 (`.epub`) package preserving sanitized
 * XHTML chapters, embedded raster images, MathML, SVG geometry, and Bookarium colophon.
 */
export async function buildEpubFromHtmlZipArchive(
  archiveBytes: Uint8Array,
  metadata: ExportBookMetadata
): Promise<RichEpubExportResult> {
  const parsed = await parseRichArchive(archiveBytes, 'html_zip', {
    createBlobUrls: false,
    collectInlineImages: true,
  });

  try {
    const colophonMeta = buildPreparedColophonMetadata(metadata, parsed.language);
    const filename = buildExportFilename(colophonMeta.bookId, colophonMeta.title, '.epub');
    const inlineImages = parsed.inlineImages || {};

    const imageZipPathByArchivePath = new Map<string, string>();
    const imageManifestItems: string[] = [];
    const zipEntries: Zippable = {
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`),
      'OEBPS/styles.css': strToU8(
        `body { margin: 0; padding: 0 0.5em; font-family: Georgia, serif; line-height: 1.6; }\nimg, svg { max-width: 100%; height: auto; }\n${SHARED_EXPORT_BODY_CSS}`
      ),
    };

    let imageIndex = 0;
    for (const [archivePath, img] of Object.entries(inlineImages)) {
      imageIndex += 1;
      const ext = img.mimeType === 'image/png' ? 'png' : img.mimeType === 'image/gif' ? 'gif' : img.mimeType === 'image/webp' ? 'webp' : 'jpg';
      const zipRelPath = `images/img-${imageIndex}.${ext}`;
      imageZipPathByArchivePath.set(archivePath, zipRelPath);
      zipEntries[`OEBPS/${zipRelPath}`] = img.bytes;
      imageManifestItems.push(
        `<item id="img-${imageIndex}" href="${zipRelPath}" media-type="${img.mimeType}" />`
      );
    }

    const chapterManifestItems: string[] = [];
    const spineItemRefs: string[] = [];
    const navItems: string[] = [];

    parsed.chapters.forEach((ch, idx) => {
      const chapterFile = `chapter-${idx + 1}.xhtml`;
      const chapterId = `chap-${idx + 1}`;
      const bodyXhtml = ch.blocks
        .map((block) =>
          block.nodes
            .map((n) =>
              serializeEpubNodeToXhtml(n, (p) => imageZipPathByArchivePath.get(p) ?? null)
            )
            .join('')
        )
        .join('\n');

      zipEntries[`OEBPS/${chapterFile}`] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXmlText(colophonMeta.language)}" lang="${escapeXmlText(colophonMeta.language)}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXmlText(ch.displayTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
${bodyXhtml}
</body>
</html>`);
      chapterManifestItems.push(
        `<item id="${chapterId}" href="${chapterFile}" media-type="application/xhtml+xml" />`
      );
      spineItemRefs.push(`<itemref idref="${chapterId}" />`);
      navItems.push(
        `<li><a href="${chapterFile}">${escapeXmlText(ch.displayTitle)}</a></li>`
      );
    });

    const colophonBody = renderBookariumColophonXhtml(
      colophonMeta,
      'EPUB Edition'
    );
    zipEntries['OEBPS/bookarium-colophon.xhtml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXmlText(colophonMeta.language)}">
<head>
  <meta charset="UTF-8" />
  <title>Bookarium Edition</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>${colophonBody}</body>
</html>`);

    zipEntries['OEBPS/nav.xhtml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXmlText(colophonMeta.language)}">
<head><meta charset="UTF-8" /><title>Contents</title><link rel="stylesheet" type="text/css" href="styles.css" /></head>
<body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${navItems.join('\n')}</ol></nav></body>
</html>`);

    zipEntries['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:bookarium:pg:${colophonMeta.bookId}</dc:identifier>
    <dc:title>${escapeXmlText(colophonMeta.title)}</dc:title>
    <dc:creator>${escapeXmlText(colophonMeta.authorsLabel)}</dc:creator>
    <dc:language>${escapeXmlText(colophonMeta.language)}</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="css" href="styles.css" media-type="text/css" />
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
    ${chapterManifestItems.join('\n    ')}
    <item id="colophon" href="bookarium-colophon.xhtml" media-type="application/xhtml+xml" />
    ${imageManifestItems.join('\n    ')}
  </manifest>
  <spine>
    ${spineItemRefs.join('\n    ')}
    <itemref idref="colophon" />
  </spine>
</package>`);

    const bytes = zipSync(zipEntries, { level: 6 });
    return {
      bytes,
      filename,
      mimeType: 'application/epub+zip',
    };
  } finally {
    parsed.revokeAssetUrls();
  }
}
