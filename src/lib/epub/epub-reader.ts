/**
 * @module src/lib/epub/epub-reader
 * @scope Client-side bounded ZIP unpacker and DOMParser AST sanitizer (`parseRichArchive`, `paginateRichChapterBlocks`, `buildPaginatedRichChapters`) converting `.epub` and `-h.zip` packages into pure React-renderable `EpubNode` trees and aligned `ChapterSection[]` pagination slices.
 * @invariant Enforce `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`), `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), `MAX_ARCHIVE_ENTRY_COUNT`, `MAX_ARCHIVE_SPINE_ITEMS` (`500`), Windows drive-letter/`..`/absolute/duplicate ZIP path rejection, ZIP STORE size integrity, pre-extraction `filter` size bounds, decoded HTML cumulative size ceilings, raster magic-byte validation (`detectRasterImageMimeType`), strict HTML/SVG/MathML namespace nesting, SVG `fill`/`stroke` `url(...)` rejection, and `epub-`-prefixed fragment IDs; parse HTML/XHTML strictly through `DOMParser` with an explicit element/attribute allowlist (stripping `<script>`, `<style>`, `<iframe>`, `on*`, `javascript:`, `@font-face`, external `http(s):` images, and `image/svg+xml` blobs); tag `<svg>`, `<math>`, and `<img>` nodes as `nonProse: true`; and keep `fflate` dynamically imported so initial bundles carry zero archive overhead.
 * @rationale Keeping EPUB/HTML parsing AST-only and isolating `DOMParser` + `blob:` asset management on the client main thread eliminates XSS sinks, namespace-confusion `<title>`/vector injection, ZIP bomb exhaustion, and Web Worker `DOMParser` unavailability while enabling 1:1 highlights, silk bookmarks, and TTS over non-`.txt` editions.
 * @adr ADR-017, ADR-089
 */

import type { ChapterSection } from '@/lib/gutenberg/types';
import { getCharsPerPage } from '@/lib/gutenberg/pagination';
import { detectRasterImageMimeType } from '@/lib/utils';

export const MAX_ARCHIVE_COMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MiB
export const MAX_ARCHIVE_UNPACKED_BYTES = 64 * 1024 * 1024; // 64 MiB
export const MAX_ARCHIVE_ENTRY_COUNT = 2500;
export const MAX_ARCHIVE_SPINE_ITEMS = 500;

export interface EpubTextNode {
  type: 'text';
  text: string;
  nonProse?: boolean;
}

export interface EpubElementNode {
  type: 'element';
  tag: string;
  attrs: Record<string, string>;
  children: EpubNode[];
  nonProse?: boolean;
  inlineEquation?: boolean;
}

export type EpubNode = EpubTextNode | EpubElementNode;

export interface EpubBlock {
  nodes: EpubNode[];
  proseText: string;
}

export interface ParsedRichChapter {
  id: number;
  title: string;
  displayTitle: string;
  blocks: EpubBlock[];
  isPlateOnly: boolean;
  startsWithHeading: boolean;
}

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

const BLOCK_LEVEL_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'blockquote',
  'pre',
  'hr',
  'ul',
  'ol',
  'dl',
  'table',
  'figure',
  'div',
  'section',
  'aside',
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

/**
 * Decompresses `.epub` or `-h.zip` bytes via dynamically imported `fflate` under strict
 * compressed (`MAX_ARCHIVE_COMPRESSED_BYTES`), unpacked (`MAX_ARCHIVE_UNPACKED_BYTES`),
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
  const { unzipSync } = await import('fflate');

  let entryCount = 0;
  let totalUnpackedBytes = 0;
  const seenFilterPaths = new Set<string>();

  const rawEntries = unzipSync(bytes, {
    filter: (file) => {
      entryCount += 1;
      if (entryCount > MAX_ARCHIVE_ENTRY_COUNT) {
        throw new Error('Archive exceeds maximum ZIP entry count limit.');
      }
      if (file.name.endsWith('/') || file.name.startsWith('__MACOSX/')) {
        return false;
      }
      const safePath = normalizeArchivePath(file.name);
      if (!safePath) {
        throw new Error(`Unsafe ZIP entry path rejected: ${file.name}`);
      }
      const lowerKey = safePath.toLowerCase();
      if (seenFilterPaths.has(lowerKey)) {
        throw new Error(`Duplicate ZIP entry path rejected: ${file.name}`);
      }
      seenFilterPaths.add(lowerKey);

      if (
        typeof file.compression === 'number' &&
        file.compression !== 0 &&
        file.compression !== 8
      ) {
        throw new Error(
          `Unsupported ZIP compression method (${file.compression}) for entry: ${file.name}`
        );
      }
      if (
        (typeof file.originalSize === 'number' && (!Number.isFinite(file.originalSize) || file.originalSize < 0)) ||
        (typeof file.size === 'number' && (!Number.isFinite(file.size) || file.size < 0))
      ) {
        throw new Error(`Invalid negative or non-finite ZIP size metadata: ${file.name}`);
      }
      if (
        file.compression === 0 &&
        typeof file.size === 'number' &&
        typeof file.originalSize === 'number' &&
        file.size !== file.originalSize
      ) {
        throw new Error(`Corrupt ZIP STORE entry size mismatch: ${file.name}`);
      }

      const declaredBytes = Math.max(file.originalSize || 0, file.size || 0);
      totalUnpackedBytes += declaredBytes;
      if (totalUnpackedBytes > MAX_ARCHIVE_UNPACKED_BYTES) {
        throw new Error('Archive exceeds maximum unpacked size ceiling (64 MiB).');
      }
      return true;
    },
  });

  const normalizedEntries: Record<string, Uint8Array> = Object.create(null);
  let verifiedUnpackedBytes = 0;
  for (const [rawName, data] of Object.entries(rawEntries)) {
    const safePath = normalizeArchivePath(rawName);
    if (!safePath) {
      throw new Error(`Unsafe ZIP entry path rejected: ${rawName}`);
    }
    verifiedUnpackedBytes += data.byteLength;
    if (verifiedUnpackedBytes > MAX_ARCHIVE_UNPACKED_BYTES) {
      throw new Error('Archive exceeds maximum unpacked size ceiling (64 MiB).');
    }
    normalizedEntries[safePath] = data;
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
  namespace: DomSanitizeNamespace = 'html'
): EpubNode[] {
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

  let activeNamespace: DomSanitizeNamespace | null = null;
  if (namespace === 'svg') {
    if (ALLOWED_SVG_TAGS.has(tag)) {
      activeNamespace = 'svg';
    }
  } else if (namespace === 'math') {
    if (ALLOWED_MATHML_TAGS.has(tag)) {
      activeNamespace = 'math';
    }
  } else if (tag === 'svg' && ALLOWED_SVG_TAGS.has(tag)) {
    activeNamespace = 'svg';
  } else if (tag === 'math' && ALLOWED_MATHML_TAGS.has(tag)) {
    activeNamespace = 'math';
  } else if (ALLOWED_HTML_TAGS.has(tag)) {
    activeNamespace = 'html';
  }

  if (!activeNamespace) {
    // Unwrap unknown containers (e.g. <article>, <header>, <font>) cleanly inside current namespace
    const unwrapped: EpubNode[] = [];
    for (const child of Array.from(el.childNodes)) {
      unwrapped.push(...sanitizeDomNode(child, ctx, inNonProse, namespace));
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
      children.push(...sanitizeDomNode(child, ctx, nextNonProse, activeNamespace));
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

/**
 * Collects normalized inline prose text from an `EpubNode[]` tree while excluding
 * `nonProse` subtrees (`svg`, `math`, `img`) so annotation and TTS offsets stay 1:1.
 */
export function extractProseTextFromNodes(nodes: EpubNode[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if (node.nonProse) continue;
    if (node.type === 'text') {
      parts.push(node.text);
    } else if (node.tag === 'br') {
      parts.push(' ');
    } else {
      parts.push(extractProseTextFromNodes(node.children));
    }
  }
  return parts.join('').replace(/[ \t]+/g, ' ').trim();
}

function hasNonEmptyVisualOrText(nodes: EpubNode[]): boolean {
  for (const node of nodes) {
    if (node.type === 'text' && node.text.trim().length > 0) return true;
    if (node.type === 'element') {
      if (node.tag === 'img' || node.tag === 'svg' || node.tag === 'math' || node.tag === 'hr') {
        return true;
      }
      if (hasNonEmptyVisualOrText(node.children)) return true;
    }
  }
  return false;
}

function collectBlocksFromNodes(nodes: EpubNode[]): EpubBlock[] {
  const blocks: EpubBlock[] = [];
  let inlineBuffer: EpubNode[] = [];

  const flushInlineBuffer = () => {
    if (inlineBuffer.length === 0) return;
    if (hasNonEmptyVisualOrText(inlineBuffer)) {
      const proseText = extractProseTextFromNodes(inlineBuffer);
      blocks.push({ nodes: inlineBuffer, proseText });
    }
    inlineBuffer = [];
  };

  for (const node of nodes) {
    if (node.type === 'element' && BLOCK_LEVEL_TAGS.has(node.tag)) {
      const hasBlockChildren = node.children.some(
        (c) => c.type === 'element' && BLOCK_LEVEL_TAGS.has(c.tag)
      );
      if (hasBlockChildren && (node.tag === 'div' || node.tag === 'section')) {
        flushInlineBuffer();
        blocks.push(...collectBlocksFromNodes(node.children));
      } else {
        flushInlineBuffer();
        if (hasNonEmptyVisualOrText([node])) {
          blocks.push({
            nodes: [node],
            proseText: extractProseTextFromNodes([node]),
          });
        }
      }
    } else {
      inlineBuffer.push(node);
    }
  }
  flushInlineBuffer();
  return blocks;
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
      .sort();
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

function deriveChapterHeadingFromBlocks(blocks: EpubBlock[], fallbackLabel: string): {
  title: string;
  startsWithHeading: boolean;
} {
  const firstNode = blocks[0]?.nodes[0];
  if (firstNode && firstNode.type === 'element' && /^h[1-3]$/.test(firstNode.tag)) {
    const headingText = extractProseTextFromNodes([firstNode]);
    if (headingText) {
      return { title: headingText, startsWithHeading: true };
    }
  }
  return { title: fallbackLabel, startsWithHeading: false };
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
  }
): Promise<ParsedRichArchive> {
  const entries = await unzipBoundedArchive(bytes);
  const blobUrlMap = new Map<string, string>();
  const inlineImages: Record<string, EmbeddedRasterImage> = Object.create(null);
  const createBlobUrls = options?.createBlobUrls ?? true;
  const collectInlineImages = options?.collectInlineImages ?? false;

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

    const chapters: ParsedRichChapter[] = [];
    let chapterIdx = 0;
    let totalDecodedHtmlBytes = 0;

    for (const docPath of docPaths) {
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
      };

      const sanitizedNodes: EpubNode[] = [];
      for (const child of Array.from(doc.body.childNodes)) {
        sanitizedNodes.push(...sanitizeDomNode(child, ctx, false));
      }

      const blocks = collectBlocksFromNodes(sanitizedNodes);
      if (blocks.length === 0) continue;

      // Split single-file HTML-ZIP editions cleanly on top-level H1/H2 headings
      if (format === 'html_zip' && docPaths.length === 1) {
        let currentBlocks: EpubBlock[] = [];
        let currentTitle = 'Opening';
        let currentStartsWithHeading = false;

        const flushSection = () => {
          if (currentBlocks.length === 0) return;
          const totalProse = currentBlocks.map((b) => b.proseText).filter(Boolean).join('');
          chapters.push({
            id: chapterIdx,
            title: currentTitle,
            displayTitle: currentTitle,
            blocks: currentBlocks,
            isPlateOnly: totalProse.length === 0,
            startsWithHeading: currentStartsWithHeading,
          });
          chapterIdx += 1;
          currentBlocks = [];
        };

        for (const block of blocks) {
          const first = block.nodes[0];
          const isSplitHeading =
            first &&
            first.type === 'element' &&
            (first.tag === 'h1' || first.tag === 'h2') &&
            block.proseText.length > 0 &&
            block.proseText.length <= 180;

          if (isSplitHeading && currentBlocks.length > 0) {
            flushSection();
            currentTitle = block.proseText;
            currentStartsWithHeading = true;
          } else if (isSplitHeading && currentBlocks.length === 0) {
            currentTitle = block.proseText;
            currentStartsWithHeading = true;
          }
          currentBlocks.push(block);
        }
        flushSection();
        continue;
      }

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
      });
      chapterIdx += 1;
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

/**
 * Paginates a rich chapter's `EpubBlock[]` AST sequence by character budget into
 * synchronized plain-text `pages` and JSX `richPages` arrays.
 */
export function paginateRichChapterBlocks(
  blocks: EpubBlock[],
  fontSize: number = 18
): {
  pages: string[];
  richPages: EpubNode[][];
  pageCount: number;
} {
  if (!blocks || blocks.length === 0) {
    return { pages: [''], richPages: [[]], pageCount: 1 };
  }

  const charsPerPage = getCharsPerPage(fontSize);
  const pages: string[] = [];
  const richPages: EpubNode[][] = [];

  let currentNodes: EpubNode[] = [];
  let currentProseParts: string[] = [];
  let currentCharCount = 0;

  const flushPage = () => {
    if (currentNodes.length === 0) return;
    pages.push(currentProseParts.join('\n\n'));
    richPages.push(currentNodes);
    currentNodes = [];
    currentProseParts = [];
    currentCharCount = 0;
  };

  for (const block of blocks) {
    const prose = block.proseText;
    const blockChars = Math.max(prose.length, 40);

    if (currentNodes.length > 0 && currentCharCount + blockChars > charsPerPage) {
      flushPage();
    }

    currentNodes.push(...block.nodes);
    if (prose) {
      currentProseParts.push(prose);
    }
    currentCharCount += blockChars;
  }

  flushPage();

  if (pages.length === 0) {
    return { pages: [''], richPages: [[]], pageCount: 1 };
  }

  return {
    pages,
    richPages,
    pageCount: pages.length,
  };
}

/**
 * Maps parsed rich chapters through `paginateRichChapterBlocks` into `ChapterSection[]`
 * with global cumulative `startPageNumber` coordinates and `richPagesByChapter`.
 */
export function buildPaginatedRichChapters(
  chapters: ParsedRichChapter[],
  fontSize: number = 18
): {
  chaptersWithPagination: ChapterSection[];
  richPagesByChapter: EpubNode[][][];
  totalVolumePages: number;
} {
  let cumulativePage = 1;
  const richPagesByChapter: EpubNode[][][] = [];

  const chaptersWithPagination: ChapterSection[] = chapters.map((ch) => {
    const { pages, richPages, pageCount } = paginateRichChapterBlocks(ch.blocks, fontSize);
    const startPage = cumulativePage;
    cumulativePage += pageCount;
    richPagesByChapter.push(richPages);
    return {
      id: ch.id,
      title: ch.title,
      displayTitle: ch.displayTitle,
      content: pages.join('\n\n'),
      pages,
      startPageNumber: startPage,
      pageCount,
    };
  });

  const totalVolumePages = Math.max(1, cumulativePage - 1);
  return {
    chaptersWithPagination,
    richPagesByChapter,
    totalVolumePages,
  };
}
