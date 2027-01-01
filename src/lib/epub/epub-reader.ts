/**
 * @module src/lib/epub/epub-reader
 * @scope Client-side bounded ZIP unpacker and DOMParser AST sanitizer (`parseRichArchive`, re-exporting pure AST types, `extractProseTextFromNodes`, `paginateRichChapterBlocks`, and `buildPaginatedRichChapters` from `src/lib/epub/epub-pagination.ts`) converting `.epub` and `-h.zip` packages into pure React-renderable `EpubNode` trees and aligned `ChapterSection[]` pagination slices.
 * @invariant Enforce `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`), `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), `MAX_ARCHIVE_DEFLATE_RATIO` (`100` for entries `> 1 MiB` unpacked), `MAX_ARCHIVE_ENTRY_COUNT`, `MAX_ARCHIVE_SPINE_ITEMS` (`500`, including OPF-less fallback), `MAX_ARCHIVE_DOM_DEPTH` (`64`), Windows drive-letter/`..`/absolute/duplicate ZIP path rejection, streaming `fflate.Unzip` (`UnzipInflate` / `UnzipPassThrough`, `256 KiB` slices) enforcing live cumulative unpacked byte, ratio, STORE, and exact DEFLATE size integrity, decoded HTML cumulative size ceilings, raster magic-byte validation (`detectRasterImageMimeType`), strict `el.namespaceURI` HTML/SVG/MathML namespace isolation, SVG `fill`/`stroke` `url(...)` rejection, and `epub-`-prefixed fragment IDs plus safe intra-archive document `href` resolution (`data-epub-target-doc` strictly matching `knownDocPaths`, rejecting external schemes/`//`); support `AbortSignal` cancellation and periodic `yieldIntervalMs` (`12ms` default) macrotask yielding across spine documents; parse HTML/XHTML strictly through `DOMParser` with an explicit element/attribute allowlist (stripping `<script>`, `<style>`, `<iframe>`, `on*`, `javascript:`, `@font-face`, external `http(s):` images, and `image/svg+xml` blobs); tag `<svg>`, `<math>`, and `<img>` nodes as `nonProse: true`; and keep `fflate` dynamically imported so initial bundles carry zero archive overhead.
 * @rationale Keeping EPUB/HTML parsing AST-only and isolating `DOMParser` + `blob:` asset management on the client main thread (with pure block splitting & pagination delegated to `epub-pagination.ts`) eliminates XSS sinks, namespace-confusion `<title>`/vector injection, ZIP bomb exhaustion, and Web Worker `DOMParser` unavailability while enabling 1:1 highlights, silk bookmarks, cross-page/cross-spine footnote jumps, and TTS over non-`.txt` editions.
 * @adr ADR-017, ADR-089
 */

import { detectRasterImageMimeType } from '@/lib/utils';
import {
  collectBlocksFromNodes,
  deriveChapterHeadingFromBlocks,
  extractProseTextFromNodes,
  splitSingleHtmlBlocksIntoChapters,
  paginateRichChapterBlocks,
  buildPaginatedRichChapters,
  type EpubTextNode,
  type EpubElementNode,
  type EpubNode,
  type EpubBlock,
  type ParsedRichChapter,
  type RichFragmentLocation,
} from './epub-pagination';

export {
  extractProseTextFromNodes,
  paginateRichChapterBlocks,
  buildPaginatedRichChapters,
  type EpubTextNode,
  type EpubElementNode,
  type EpubNode,
  type EpubBlock,
  type ParsedRichChapter,
  type RichFragmentLocation,
};

export const MAX_ARCHIVE_COMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MiB
export const MAX_ARCHIVE_UNPACKED_BYTES = 64 * 1024 * 1024; // 64 MiB
export const MAX_ARCHIVE_DEFLATE_RATIO = 100;
const DEFLATE_RATIO_CHECK_THRESHOLD_BYTES = 1024 * 1024; // 1 MiB
const UNZIP_STREAM_SLICE_BYTES = 256 * 1024; // 256 KiB
export const MAX_ARCHIVE_ENTRY_COUNT = 2500;
export const MAX_ARCHIVE_SPINE_ITEMS = 500;
export const MAX_ARCHIVE_DOM_DEPTH = 64;

const HTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';
const MATHML_NS = 'http://www.w3.org/1998/Math/MathML';

export interface EmbeddedRasterImage {
  path: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  bytes: Uint8Array;
}

export interface ParsedRichArchive {
  format: 'epub' | 'html_zip';
  chapters: ParsedRichChapter[];
  title?: string;
  author?: string;
  language?: string;
  inlineImages?: Record<string, EmbeddedRasterImage>;
  revokeAssetUrls: () => void;
}

const RASTER_MIME_BY_EXT: Record<string, EmbeddedRasterImage['mimeType']> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const BLOCKED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'foreignobject',
  'audio',
  'video',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'link',
  'meta',
  'base',
  'use',
  'noscript',
]);

const ALLOWED_HTML_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'blockquote',
  'pre',
  'code',
  'em',
  'i',
  'strong',
  'b',
  'u',
  's',
  'small',
  'sup',
  'sub',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'caption',
  'figure',
  'figcaption',
  'span',
  'div',
  'section',
  'aside',
  'a',
  'img',
]);

const ALLOWED_MATHML_TAGS = new Set([
  'math',
  'mi',
  'mn',
  'mo',
  'mtext',
  'mrow',
  'mfrac',
  'msqrt',
  'mroot',
  'msup',
  'msub',
  'msubsup',
  'munder',
  'mover',
  'munderover',
  'mtable',
  'mtr',
  'mtd',
]);

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'title',
  'desc',
]);

const NON_PROSE_TAGS = new Set(['svg', 'math', 'img']);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'transform',
  'text-anchor',
  'font-size',
  'xmlns',
  'role',
  'aria-label',
  'aria-hidden',
]);

const ALLOWED_MATH_ATTRS = new Set([
  'display',
  'mathvariant',
  'fence',
  'separator',
  'stretchy',
  'lspace',
  'rspace',
  'columnspan',
  'rowspan',
  'xmlns',
  'role',
  'aria-label',
]);

const ALLOWED_COMMON_ATTRS = new Set([
  'role',
  'aria-label',
  'aria-hidden',
  'title',
  'colspan',
  'rowspan',
  'scope',
]);

function normalizeArchivePath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;
  const cleaned = rawPath.replace(/\\/g, '/').trim();
  if (!cleaned || cleaned.startsWith('/') || /^[a-zA-Z]:/.test(cleaned)) return null;
  const parts = cleaned.split('/').filter((seg) => seg.length > 0 && seg !== '.');
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === '..') {
      return null;
    }
    resolved.push(part);
  }
  return resolved.length > 0 ? resolved.join('/') : null;
}

function resolveRelativeArchivePath(baseFilePath: string, relativeRef: string): string | null {
  const withoutHash = relativeRef.split('#')[0].split('?')[0].trim();
  if (!withoutHash) return null;
  let decoded = withoutHash;
  try {
    decoded = decodeURIComponent(withoutHash);
  } catch {
    // Keep raw relative string if malformed percent-encoding
  }
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(decoded) || decoded.startsWith('//')) {
    return null;
  }
  const cleanRel = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  const baseDir = baseFilePath.includes('/')
    ? baseFilePath.slice(0, baseFilePath.lastIndexOf('/'))
    : '';
  const combined = baseDir ? `${baseDir}/${cleanRel}` : cleanRel;
  const segments = combined.split('/').filter((s) => s.length > 0 && s !== '.');
  const stack: string[] = [];
  for (const seg of segments) {
    if (seg === '..') {
      if (stack.length === 0) return null;
      stack.pop();
    } else {
      stack.push(seg);
    }
  }
  return stack.join('/');
}

function getRasterMimeType(filePath: string): EmbeddedRasterImage['mimeType'] | null {
  const lower = filePath.toLowerCase();
  for (const [ext, mime] of Object.entries(RASTER_MIME_BY_EXT)) {
    if (lower.endsWith(ext)) return mime;
  }
  return null;
}

interface ZipCentralDirectoryEntry {
  safePath: string;
  compression: number;
  compressedSize: number;
  uncompressedSize: number;
}

/**
 * Parses and validates the ZIP Central Directory (`PK\x05\x06` EOCD -> `PK\x01\x02` entries)
 * before streaming through `fflate.Unzip`, because `fflate.Unzip` reads Local File Headers
 * only and otherwise ignores Central Directory method/size/duplicate tampering.
 */
function inspectZipCentralDirectory(bytes: Uint8Array): Map<string, ZipCentralDirectoryEntry> | null {
  const minEocdSize = 22;
  if (bytes.byteLength < minEocdSize) return null;
  const maxCommentLen = Math.min(65535, bytes.byteLength - minEocdSize);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - minEocdSize; i >= bytes.byteLength - minEocdSize - maxCommentLen; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const cdCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdCount > MAX_ARCHIVE_ENTRY_COUNT) {
    throw new Error('Archive exceeds maximum ZIP entry count limit.');
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const entries = new Map<string, ZipCentralDirectoryEntry>();
  let cursor = cdOffset;
  let declaredTotalUnpacked = 0;

  for (let i = 0; i < cdCount; i++) {
    if (cursor + 46 > eocdOffset || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP Central Directory header.');
    }
    const compression = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > eocdOffset) {
      throw new Error('Corrupt ZIP Central Directory entry filename.');
    }
    const rawName = decoder.decode(bytes.subarray(nameStart, nameEnd));
    cursor = nameEnd + extraLen + commentLen;

    if (rawName.endsWith('/') || rawName.startsWith('__MACOSX/')) {
      continue;
    }
    const safePath = normalizeArchivePath(rawName);
    if (!safePath) {
      throw new Error(`Unsafe ZIP entry path rejected: ${rawName}`);
    }
    const lowerKey = safePath.toLowerCase();
    if (entries.has(lowerKey)) {
      throw new Error(`Duplicate ZIP entry path rejected: ${rawName}`);
    }
    if (compression !== 0 && compression !== 8) {
      throw new Error(
        `Unsupported ZIP compression method (${compression}) for entry: ${rawName}`
      );
    }
    if (compression === 0 && compressedSize !== uncompressedSize) {
      throw new Error(`Corrupt ZIP STORE entry size mismatch: ${rawName}`);
    }
    const declaredBytes = Math.max(uncompressedSize, compressedSize);
    declaredTotalUnpacked += declaredBytes;
    if (declaredTotalUnpacked > MAX_ARCHIVE_UNPACKED_BYTES) {
      throw new Error('Archive exceeds maximum unpacked size ceiling (64 MiB).');
    }
    entries.set(lowerKey, {
      safePath,
      compression,
      compressedSize,
      uncompressedSize,
    });
  }

  return entries;
}

/**
 * Decompresses `.epub` or `-h.zip` bytes via Central Directory validation + dynamically imported
 * streaming `fflate.Unzip` under strict compressed (`MAX_ARCHIVE_COMPRESSED_BYTES`), live unpacked
 * (`MAX_ARCHIVE_UNPACKED_BYTES`), per-entry ratio (`MAX_ARCHIVE_DEFLATE_RATIO`),
 * entry-count (`MAX_ARCHIVE_ENTRY_COUNT`), and path-traversal bounds.
 */
export async function unzipBoundedArchive(
  bytes: Uint8Array
): Promise<Record<string, Uint8Array>> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw new Error('Archive payload is empty.');
  }
  if (bytes.byteLength > MAX_ARCHIVE_COMPRESSED_BYTES) {
    throw new Error('Archive exceeds maximum compressed size ceiling (25 MiB).');
  }
  const cdEntries = inspectZipCentralDirectory(bytes);
  const { Unzip, UnzipInflate, UnzipPassThrough } = await import('fflate');

  const normalizedEntries: Record<string, Uint8Array> = Object.create(null);
  const seenPaths = new Set<string>();
  let entryCount = 0;
  let declaredTotalUnpacked = 0;
  let actualTotalUnpacked = 0;
  let abortError: Error | null = null;

  const failStream = (err: unknown): void => {
    if (!abortError) {
      abortError = err instanceof Error ? err : new Error(String(err));
    }
  };

  const unzipper = new Unzip((file) => {
    if (abortError) return;
    try {
      entryCount += 1;
      if (entryCount > MAX_ARCHIVE_ENTRY_COUNT) {
        throw new Error('Archive exceeds maximum ZIP entry count limit.');
      }
      if (file.name.endsWith('/') || file.name.startsWith('__MACOSX/')) {
        return;
      }
      const safePath = normalizeArchivePath(file.name);
      if (!safePath) {
        throw new Error(`Unsafe ZIP entry path rejected: ${file.name}`);
      }
      const lowerKey = safePath.toLowerCase();
      if (seenPaths.has(lowerKey)) {
        throw new Error(`Duplicate ZIP entry path rejected: ${file.name}`);
      }
      seenPaths.add(lowerKey);

      const cdMeta = cdEntries?.get(lowerKey);
      const effectiveCompression = cdMeta?.compression ?? file.compression;

      if (
        typeof effectiveCompression === 'number' &&
        effectiveCompression !== 0 &&
        effectiveCompression !== 8
      ) {
        throw new Error(
          `Unsupported ZIP compression method (${effectiveCompression}) for entry: ${file.name}`
        );
      }
      if (
        (typeof file.originalSize === 'number' &&
          (!Number.isFinite(file.originalSize) || file.originalSize < 0)) ||
        (typeof file.size === 'number' && (!Number.isFinite(file.size) || file.size < 0))
      ) {
        throw new Error(`Invalid negative or non-finite ZIP size metadata: ${file.name}`);
      }

      const expectedOriginalSize =
        cdMeta?.uncompressedSize ??
        (typeof file.originalSize === 'number' ? file.originalSize : undefined);
      const compressedSize =
        cdMeta?.compressedSize ?? (typeof file.size === 'number' ? file.size : undefined);

      if (
        effectiveCompression === 0 &&
        compressedSize !== undefined &&
        expectedOriginalSize !== undefined &&
        compressedSize !== expectedOriginalSize
      ) {
        throw new Error(`Corrupt ZIP STORE entry size mismatch: ${file.name}`);
      }

      const declaredBytes = Math.max(expectedOriginalSize || 0, compressedSize || 0);
      declaredTotalUnpacked += declaredBytes;
      if (declaredTotalUnpacked > MAX_ARCHIVE_UNPACKED_BYTES) {
        throw new Error('Archive exceeds maximum unpacked size ceiling (64 MiB).');
      }

      const chunks: Uint8Array[] = [];
      let entryBytes = 0;

      file.ondata = (err, chunk, final) => {
        if (abortError) return;
        if (err) {
          failStream(err);
          return;
        }
        try {
          if (chunk && chunk.byteLength > 0) {
            entryBytes += chunk.byteLength;
            actualTotalUnpacked += chunk.byteLength;
            if (actualTotalUnpacked > MAX_ARCHIVE_UNPACKED_BYTES) {
              throw new Error('Archive exceeds maximum unpacked size ceiling (64 MiB).');
            }
            if (expectedOriginalSize !== undefined && entryBytes > expectedOriginalSize) {
              throw new Error(
                effectiveCompression === 0
                  ? `Corrupt ZIP STORE entry size mismatch: ${file.name}`
                  : `Corrupt ZIP DEFLATE entry size mismatch: ${file.name}`
              );
            }
            if (
              effectiveCompression === 8 &&
              entryBytes > DEFLATE_RATIO_CHECK_THRESHOLD_BYTES &&
              compressedSize !== undefined &&
              compressedSize > 0 &&
              entryBytes / compressedSize > MAX_ARCHIVE_DEFLATE_RATIO
            ) {
              throw new Error(
                `ZIP entry exceeds maximum compression ratio limit (${MAX_ARCHIVE_DEFLATE_RATIO}:1): ${file.name}`
              );
            }
            chunks.push(chunk);
          }

          if (final) {
            if (expectedOriginalSize !== undefined && entryBytes !== expectedOriginalSize) {
              throw new Error(
                effectiveCompression === 0
                  ? `Corrupt ZIP STORE entry size mismatch: ${file.name}`
                  : `Corrupt ZIP DEFLATE entry size mismatch: ${file.name}`
              );
            }
            if (chunks.length === 0) {
              normalizedEntries[safePath] = new Uint8Array(0);
            } else if (chunks.length === 1) {
              normalizedEntries[safePath] = chunks[0];
            } else {
              const combined = new Uint8Array(entryBytes);
              let offset = 0;
              for (const part of chunks) {
                combined.set(part, offset);
                offset += part.byteLength;
              }
              normalizedEntries[safePath] = combined;
            }
          }
        } catch (chunkErr) {
          failStream(chunkErr);
        }
      };

      file.start();
    } catch (entryErr) {
      failStream(entryErr);
    }
  });

  unzipper.register(UnzipInflate);
  unzipper.register(UnzipPassThrough);

  try {
    for (let offset = 0; offset < bytes.byteLength; offset += UNZIP_STREAM_SLICE_BYTES) {
      const end = Math.min(offset + UNZIP_STREAM_SLICE_BYTES, bytes.byteLength);
      const isLast = end === bytes.byteLength;
      unzipper.push(bytes.subarray(offset, end), isLast);
      if (abortError) {
        throw abortError;
      }
    }
  } catch (pushErr) {
    if (abortError) {
      throw abortError;
    }
    throw pushErr;
  }

  if (abortError) {
    throw abortError;
  }
  return normalizedEntries;
}

function parseXmlOrHtml(source: string, mode: 'xml' | 'html'): Document | null {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser is required to parse rich EPUB/HTML archives.');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(
    source,
    mode === 'xml' ? 'application/xml' : 'text/html'
  );
  if (mode === 'xml' && doc.querySelector('parsererror')) {
    return parser.parseFromString(source, 'text/html');
  }
  return doc;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function lookupFileCaseInsensitive(
  entries: Record<string, Uint8Array>,
  targetPath: string
): { path: string; bytes: Uint8Array } | null {
  if (entries[targetPath]) {
    return { path: targetPath, bytes: entries[targetPath] };
  }
  const lowerTarget = targetPath.toLowerCase();
  for (const [k, v] of Object.entries(entries)) {
    if (k.toLowerCase() === lowerTarget) {
      return { path: k, bytes: v };
    }
  }
  return null;
}

interface SanitizeContext {
  baseDocPath: string;
  entries: Record<string, Uint8Array>;
  blobUrlMap: Map<string, string>;
  inlineImages?: Record<string, EmbeddedRasterImage>;
  createBlobUrls: boolean;
  collectInlineImages: boolean;
  knownDocPaths: Map<string, string>;
}

function resolveSafeRasterImageSrc(
  rawSrc: string,
  ctx: SanitizeContext
): { src: string; resolvedPath: string } | null {
  const resolvedPath = resolveRelativeArchivePath(ctx.baseDocPath, rawSrc);
  if (!resolvedPath) return null;
  const mime = getRasterMimeType(resolvedPath);
  if (!mime) return null;

  const found = lookupFileCaseInsensitive(ctx.entries, resolvedPath);
  if (!found) return null;

  const detectedMime = detectRasterImageMimeType(found.bytes);
  if (!detectedMime) return null;

  if (ctx.collectInlineImages && ctx.inlineImages) {
    ctx.inlineImages[found.path] = {
      path: found.path,
      mimeType: detectedMime,
      bytes: found.bytes,
    };
  }

  if (ctx.createBlobUrls) {
    let url = ctx.blobUrlMap.get(found.path);
    if (!url && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const copy = new Uint8Array(found.bytes.byteLength);
      copy.set(found.bytes);
      url = URL.createObjectURL(new Blob([copy], { type: detectedMime }));
      ctx.blobUrlMap.set(found.path, url);
    }
    if (url) {
      return { src: url, resolvedPath: found.path };
    }
  }

  return { src: found.path, resolvedPath: found.path };
}

function isInlineEquationElement(el: Element, widthAttr?: string, heightAttr?: string): boolean {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  const alt = (el.getAttribute('alt') || '').toLowerCase();
  if (/\b(?:math|equation|formula|inline)\b/.test(cls) || alt.includes('=')) {
    return true;
  }
  const heightNum = heightAttr ? Number.parseInt(heightAttr, 10) : NaN;
  const widthNum = widthAttr ? Number.parseInt(widthAttr, 10) : NaN;
  if (Number.isFinite(heightNum) && heightNum > 0 && heightNum <= 48) {
    return true;
  }
  if (Number.isFinite(widthNum) && widthNum > 0 && widthNum <= 64 && el.parentElement?.tagName.toLowerCase() === 'p') {
    return true;
  }
  return false;
}

function normalizeSafeEpubFragmentId(rawId: string): string | null {
  const trimmed = rawId.trim();
  if (!/^[a-zA-Z][\w:-]{0,80}$/.test(trimmed)) {
    return null;
  }
  return trimmed.startsWith('epub-') ? trimmed : `epub-${trimmed}`;
}

type DomSanitizeNamespace = 'html' | 'svg' | 'math';

function sanitizeDomNode(
  domNode: Node,
  ctx: SanitizeContext,
  inNonProse: boolean,
  namespace: DomSanitizeNamespace = 'html',
  depth: number = 0
): EpubNode[] {
  if (depth > MAX_ARCHIVE_DOM_DEPTH) {
    return [];
  }
  if (domNode.nodeType === 3) {
    const rawText = domNode.textContent || '';
    if (!rawText) return [];
    const normalized = rawText.replace(/\s+/g, ' ');
    if (!normalized) return [];
    return [{ type: 'text', text: normalized, ...(inNonProse ? { nonProse: true } : {}) }];
  }

  if (domNode.nodeType !== 1) return [];
  const el = domNode as Element;
  const tag = el.tagName.toLowerCase();

  if (BLOCKED_TAGS.has(tag)) {
    return [];
  }

  // Drop <title> outside <svg> so HTML/MathML metadata never leaks or alters DOM semantics
  if (tag === 'title' && namespace !== 'svg') {
    return [];
  }

  const elNamespace = el.namespaceURI;
  const isHtmlNs = !elNamespace || elNamespace === HTML_NS;
  const isSvgNs = elNamespace === SVG_NS;
  const isMathNs = elNamespace === MATHML_NS;

  let activeNamespace: DomSanitizeNamespace | null = null;
  if (namespace === 'svg') {
    if (isSvgNs && ALLOWED_SVG_TAGS.has(tag)) {
      activeNamespace = 'svg';
    }
  } else if (namespace === 'math') {
    if (isMathNs && ALLOWED_MATHML_TAGS.has(tag)) {
      activeNamespace = 'math';
    }
  } else if (tag === 'svg' && isSvgNs && ALLOWED_SVG_TAGS.has(tag)) {
    activeNamespace = 'svg';
  } else if (tag === 'math' && isMathNs && ALLOWED_MATHML_TAGS.has(tag)) {
    activeNamespace = 'math';
  } else if (isHtmlNs && ALLOWED_HTML_TAGS.has(tag)) {
    activeNamespace = 'html';
  }

  if (!activeNamespace) {
    // Unwrap unknown containers (e.g. <article>, <header>, <font>) cleanly inside current namespace
    const unwrapped: EpubNode[] = [];
    for (const child of Array.from(el.childNodes)) {
      unwrapped.push(...sanitizeDomNode(child, ctx, inNonProse, namespace, depth + 1));
    }
    return unwrapped;
  }

  const nextNonProse = inNonProse || NON_PROSE_TAGS.has(tag);
  const attrs: Record<string, string> = {};

  for (const attr of Array.from(el.attributes)) {
    const attrName = attr.name.toLowerCase();
    const attrVal = attr.value.trim();
    if (!attrVal || attrName.startsWith('on') || attrName === 'style') continue;

    if (activeNamespace === 'svg') {
      if (attrName === 'xmlns') {
        if (tag === 'svg' && attrVal === 'http://www.w3.org/2000/svg') {
          attrs.xmlns = attrVal;
        }
        continue;
      }
      if (attrName === 'fill' || attrName === 'stroke') {
        if (
          /^(?:none|currentcolor|transparent|#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([\d.,%\s/]+\)|[a-z]{3,24})$/i.test(
            attrVal
          )
        ) {
          attrs[attr.name] = attrVal;
        }
        continue;
      }
      if (ALLOWED_SVG_ATTRS.has(attrName)) {
        attrs[attr.name] = attrVal;
      }
      continue;
    }

    if (activeNamespace === 'math') {
      if (attrName === 'xmlns') {
        if (tag === 'math' && attrVal === 'http://www.w3.org/1998/Math/MathML') {
          attrs.xmlns = attrVal;
        }
        continue;
      }
      if (ALLOWED_MATH_ATTRS.has(attrName)) {
        attrs[attr.name] = attrVal;
      }
      continue;
    }

    if (tag === 'a' && attrName === 'href') {
      if (attrVal.startsWith('#') && attrVal.length > 1) {
        const prefixedId = normalizeSafeEpubFragmentId(attrVal.slice(1));
        if (prefixedId) {
          attrs.href = `#${prefixedId}`;
        }
      } else if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(attrVal) && !attrVal.startsWith('//')) {
        const hashIdx = attrVal.indexOf('#');
        const rawRelPath = hashIdx >= 0 ? attrVal.slice(0, hashIdx) : attrVal;
        const rawHash = hashIdx >= 0 ? attrVal.slice(hashIdx + 1) : '';
        const resolvedDocPath = resolveRelativeArchivePath(ctx.baseDocPath, rawRelPath);
        const canonicalDocPath = resolvedDocPath
          ? ctx.knownDocPaths.get(resolvedDocPath.toLowerCase())
          : undefined;
        if (canonicalDocPath) {
          const prefixedId = rawHash ? normalizeSafeEpubFragmentId(rawHash) : null;
          attrs.href = prefixedId ? `#${prefixedId}` : '#epub-doc-start';
          attrs['data-epub-target-doc'] = canonicalDocPath;
        }
      }
      continue;
    }

    if (tag === 'img' && attrName === 'src') {
      const resolved = resolveSafeRasterImageSrc(attrVal, ctx);
      if (!resolved) {
        return [];
      }
      attrs.src = resolved.src;
      attrs['data-archive-path'] = resolved.resolvedPath;
      continue;
    }

    if (tag === 'img' && (attrName === 'alt' || attrName === 'width' || attrName === 'height')) {
      attrs[attrName] = attrVal;
      continue;
    }

    if (attrName === 'id') {
      const prefixedId = normalizeSafeEpubFragmentId(attrVal);
      if (prefixedId) {
        attrs.id = prefixedId;
      }
      continue;
    }

    if (ALLOWED_COMMON_ATTRS.has(attrName)) {
      attrs[attrName] = attrVal;
    }
  }

  if (tag === 'img' && !attrs.src) {
    return [];
  }

  const children: EpubNode[] = [];
  if (tag !== 'img' && tag !== 'br' && tag !== 'hr') {
    for (const child of Array.from(el.childNodes)) {
      children.push(...sanitizeDomNode(child, ctx, nextNonProse, activeNamespace, depth + 1));
    }
  }

  const inlineEquation =
    tag === 'img' ? isInlineEquationElement(el, attrs.width, attrs.height) : undefined;

  return [
    {
      type: 'element',
      tag,
      attrs,
      children,
      ...(nextNonProse ? { nonProse: true } : {}),
      ...(inlineEquation ? { inlineEquation: true } : {}),
    },
  ];
}

function parseEpubPackage(entries: Record<string, Uint8Array>): {
  title?: string;
  author?: string;
  language?: string;
  spinePaths: string[];
  tocTitlesByPath: Map<string, string>;
} {
  const tocTitlesByPath = new Map<string, string>();
  const containerFound = lookupFileCaseInsensitive(entries, 'META-INF/container.xml');
  let opfPath: string | null = null;

  if (containerFound) {
    const containerDoc = parseXmlOrHtml(decodeUtf8(containerFound.bytes), 'xml');
    const rootfile = containerDoc?.querySelector('rootfile');
    const rawFullPath = rootfile?.getAttribute('full-path');
    if (rawFullPath) {
      opfPath = normalizeArchivePath(rawFullPath);
    }
  }

  if (!opfPath) {
    opfPath = Object.keys(entries).find((k) => k.toLowerCase().endsWith('.opf')) || null;
  }

  if (!opfPath || !lookupFileCaseInsensitive(entries, opfPath)) {
    const htmlPaths = Object.keys(entries)
      .filter((k) => /\.(?:xhtml|html|htm)$/i.test(k))
      .sort()
      .slice(0, MAX_ARCHIVE_SPINE_ITEMS);
    return { spinePaths: htmlPaths, tocTitlesByPath };
  }

  const opfFound = lookupFileCaseInsensitive(entries, opfPath)!;
  const opfDoc = parseXmlOrHtml(decodeUtf8(opfFound.bytes), 'xml');
  if (!opfDoc) {
    return { spinePaths: [], tocTitlesByPath };
  }

  const title =
    opfDoc.querySelector('title, dc\\:title')?.textContent?.trim() || undefined;
  const author =
    opfDoc.querySelector('creator, dc\\:creator')?.textContent?.trim() || undefined;
  const language =
    opfDoc.querySelector('language, dc\\:language')?.textContent?.trim() || undefined;

  const manifestMap = new Map<string, { path: string; mediaType: string; properties: string }>();
  let ncxPath: string | null = null;
  let navPath: string | null = null;

  for (const item of Array.from(opfDoc.querySelectorAll('manifest > item'))) {
    const id = item.getAttribute('id') || '';
    const href = item.getAttribute('href') || '';
    const mediaType = item.getAttribute('media-type') || '';
    const properties = item.getAttribute('properties') || '';
    const resolved = resolveRelativeArchivePath(opfFound.path, href);
    if (!id || !resolved) continue;
    manifestMap.set(id, { path: resolved, mediaType, properties });
    if (properties.split(/\s+/).includes('nav')) {
      navPath = resolved;
    }
    if (mediaType === 'application/x-dtbncx+xml' || resolved.toLowerCase().endsWith('.ncx')) {
      ncxPath = resolved;
    }
  }

  if (navPath) {
    const navFound = lookupFileCaseInsensitive(entries, navPath);
    if (navFound) {
      const navDoc = parseXmlOrHtml(decodeUtf8(navFound.bytes), 'html');
      for (const link of Array.from(navDoc?.querySelectorAll('nav a[href]') || [])) {
        const href = link.getAttribute('href') || '';
        const label = link.textContent?.replace(/\s+/g, ' ').trim();
        const target = resolveRelativeArchivePath(navFound.path, href);
        if (target && label && !tocTitlesByPath.has(target)) {
          tocTitlesByPath.set(target, label);
        }
      }
    }
  } else if (ncxPath) {
    const ncxFound = lookupFileCaseInsensitive(entries, ncxPath);
    if (ncxFound) {
      const ncxDoc = parseXmlOrHtml(decodeUtf8(ncxFound.bytes), 'xml');
      for (const navPoint of Array.from(ncxDoc?.querySelectorAll('navPoint') || [])) {
        const label = navPoint.querySelector('navLabel > text')?.textContent?.replace(/\s+/g, ' ').trim();
        const src = navPoint.querySelector('content')?.getAttribute('src') || '';
        const target = resolveRelativeArchivePath(ncxFound.path, src);
        if (target && label && !tocTitlesByPath.has(target)) {
          tocTitlesByPath.set(target, label);
        }
      }
    }
  }

  const spinePaths: string[] = [];
  const seenSpinePaths = new Set<string>();
  for (const itemref of Array.from(opfDoc.querySelectorAll('spine > itemref'))) {
    if (spinePaths.length >= MAX_ARCHIVE_SPINE_ITEMS) break;
    const idref = itemref.getAttribute('idref') || '';
    const entry = manifestMap.get(idref);
    if (
      entry &&
      entry.path !== navPath &&
      /\.(?:xhtml|html|htm)$/i.test(entry.path) &&
      !seenSpinePaths.has(entry.path)
    ) {
      seenSpinePaths.add(entry.path);
      spinePaths.push(entry.path);
    }
  }

  if (spinePaths.length === 0) {
    for (const entry of manifestMap.values()) {
      if (spinePaths.length >= MAX_ARCHIVE_SPINE_ITEMS) break;
      if (
        /\.(?:xhtml|html|htm)$/i.test(entry.path) &&
        entry.path !== navPath &&
        !seenSpinePaths.has(entry.path)
      ) {
        seenSpinePaths.add(entry.path);
        spinePaths.push(entry.path);
      }
    }
  }

  return { title, author, language, spinePaths, tocTitlesByPath };
}

/**
 * Unpacks and parses an `.epub` (OPF spine, NAV/NCX TOC) or `.html.zip` archive into
 * allowlist-sanitized `EpubNode[]` chapters, optional embedded raster assets, and `revokeAssetUrls()`.
 */
export async function parseRichArchive(
  bytes: Uint8Array,
  format: 'epub' | 'html_zip',
  options?: {
    createBlobUrls?: boolean;
    collectInlineImages?: boolean;
    signal?: AbortSignal;
    yieldIntervalMs?: number;
  }
): Promise<ParsedRichArchive> {
  const entries = await unzipBoundedArchive(bytes);
  const blobUrlMap = new Map<string, string>();
  const inlineImages: Record<string, EmbeddedRasterImage> = Object.create(null);
  const createBlobUrls = options?.createBlobUrls ?? true;
  const collectInlineImages = options?.collectInlineImages ?? false;
  const signal = options?.signal;
  const yieldIntervalMs = options?.yieldIntervalMs ?? 12;

  const revokeAssetUrls = () => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of blobUrlMap.values()) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Non-blocking cleanup
        }
      }
    }
    blobUrlMap.clear();
  };

  try {
    let title: string | undefined;
    let author: string | undefined;
    let language: string | undefined;
    let docPaths: string[] = [];
    let tocTitlesByPath = new Map<string, string>();

    if (format === 'epub') {
      const epubMeta = parseEpubPackage(entries);
      title = epubMeta.title;
      author = epubMeta.author;
      language = epubMeta.language;
      docPaths = epubMeta.spinePaths;
      tocTitlesByPath = epubMeta.tocTitlesByPath;
    } else {
      docPaths = Object.keys(entries)
        .filter((k) => /\.(?:xhtml|html|htm)$/i.test(k))
        .sort()
        .slice(0, MAX_ARCHIVE_SPINE_ITEMS);
    }

    const knownDocPaths = new Map<string, string>();
    for (const candidateDocPath of docPaths) {
      const foundCandidate = lookupFileCaseInsensitive(entries, candidateDocPath);
      if (foundCandidate) {
        knownDocPaths.set(foundCandidate.path.toLowerCase(), foundCandidate.path);
      }
    }

    const chapters: ParsedRichChapter[] = [];
    let chapterIdx = 0;
    let totalDecodedHtmlBytes = 0;
    const getNow = () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    let sliceStartMs = getNow();

    for (let docIdx = 0; docIdx < docPaths.length; docIdx++) {
      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      const docPath = docPaths[docIdx];
      const found = lookupFileCaseInsensitive(entries, docPath);
      if (!found) continue;
      totalDecodedHtmlBytes += found.bytes.byteLength;
      if (totalDecodedHtmlBytes > MAX_ARCHIVE_UNPACKED_BYTES) {
        throw new Error('Archive exceeds maximum parsed HTML size ceiling (64 MiB).');
      }
      const htmlStr = decodeUtf8(found.bytes);
      const doc = parseXmlOrHtml(htmlStr, 'html');
      if (!doc || !doc.body) continue;

      if (format === 'html_zip' && !title) {
        const docTitle = doc.querySelector('title')?.textContent?.trim();
        if (docTitle) title = docTitle;
      }

      const ctx: SanitizeContext = {
        baseDocPath: found.path,
        entries,
        blobUrlMap,
        inlineImages: collectInlineImages ? inlineImages : undefined,
        createBlobUrls,
        collectInlineImages,
        knownDocPaths,
      };

      const sanitizedNodes: EpubNode[] = [];
      for (const child of Array.from(doc.body.childNodes)) {
        sanitizedNodes.push(...sanitizeDomNode(child, ctx, false));
      }

      const blocks = collectBlocksFromNodes(sanitizedNodes);
      if (blocks.length > 0) {
        // Split single-file HTML-ZIP editions cleanly on top-level H1/H2 headings
        if (format === 'html_zip' && docPaths.length === 1) {
          const splitChapters = splitSingleHtmlBlocksIntoChapters(
            blocks,
            chapterIdx,
            'Opening',
            found.path
          );
          chapters.push(...splitChapters);
          chapterIdx += splitChapters.length;
        } else {
          const tocLabel = tocTitlesByPath.get(found.path);
          const fallbackHeading = deriveChapterHeadingFromBlocks(
            blocks,
            chapterIdx === 0 ? 'Front Matter' : `Section ${chapterIdx + 1}`
          );
          const resolvedTitle = tocLabel || fallbackHeading.title;
          const totalProse = blocks.map((b) => b.proseText).filter(Boolean).join('');

          chapters.push({
            id: chapterIdx,
            title: resolvedTitle,
            displayTitle: resolvedTitle,
            blocks,
            isPlateOnly: totalProse.length === 0,
            startsWithHeading: fallbackHeading.startsWithHeading,
            sourceDocPath: found.path,
          });
          chapterIdx += 1;
        }
      }

      if (yieldIntervalMs >= 0 && docIdx < docPaths.length - 1 && getNow() - sliceStartMs >= yieldIntervalMs) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        sliceStartMs = getNow();
      }
    }

    if (chapters.length === 0) {
      throw new Error('No readable chapters were found inside this archive.');
    }

    return {
      format,
      chapters,
      title,
      author,
      language,
      ...(collectInlineImages ? { inlineImages } : {}),
      revokeAssetUrls,
    };
  } catch (err) {
    revokeAssetUrls();
    throw err;
  }
}
