/**
 * @module src/lib/epub/epub-pagination
 * @scope Pure zero-DOM EPUB/HTML-ZIP AST block collector, single-file heading splitter, prose extractor, and character-budget paginator (`extractProseTextFromNodes`, `collectBlocksFromNodes`, `deriveChapterHeadingFromBlocks`, `splitSingleHtmlBlocksIntoChapters`, `paginateRichChapterBlocks`, `buildPaginatedRichChapters`) plus canonical AST node/block/chapter interfaces.
 * @invariant Contain zero `DOMParser`, DOM, `fflate`, or `epub-reader.ts` imports; exclude `nonProse` subtrees (`svg`, `math`, `img`) when extracting `proseText` so annotation and Read Aloud character offsets stay 1:1 with rendered text; split single-file HTML-ZIP editions cleanly on top-level `h1`/`h2` headings (`<= 180` chars); index `epub-*` element IDs and `sourceDocPath` entries inside `fragmentLocations` for cross-page/cross-spine link jumps; and compute global cumulative `startPageNumber` coordinates via `getCharsPerPage`.
 * @rationale Keeping pure AST block slicing and pagination separate from `DOMParser` sanitization in `epub-reader.ts` ensures zero `DOMParser` surface outside the allowlisted sanitizer module and makes rich pagination independently unit-testable.
 * @adr ADR-017, ADR-089
 */

import type { ChapterSection } from '@/lib/gutenberg/types';
import { getCharsPerPage } from '@/lib/gutenberg/pagination';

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
  sourceDocPath?: string;
}

export interface RichFragmentLocation {
  chapterIndex: number;
  page: number;
}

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

/**
 * Groups sanitized inline and block `EpubNode[]` trees into logical `EpubBlock[]` segments.
 */
export function collectBlocksFromNodes(nodes: EpubNode[]): EpubBlock[] {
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

/**
 * Derives a chapter heading from the opening `h1`–`h3` block when present, else falls back.
 */
export function deriveChapterHeadingFromBlocks(blocks: EpubBlock[], fallbackLabel: string): {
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

function collectNodeFragmentIds(nodes: EpubNode[], out: Set<string>): void {
  for (const node of nodes) {
    if (node.type !== 'element') continue;
    const rawId = node.attrs?.id;
    if (typeof rawId === 'string' && rawId.trim()) {
      const normalized = rawId.trim().startsWith('epub-') ? rawId.trim() : `epub-${rawId.trim()}`;
      out.add(normalized);
    }
    if (node.children.length > 0) {
      collectNodeFragmentIds(node.children, out);
    }
  }
}

/**
 * Splits a single-file HTML-ZIP block stream cleanly into chapters on top-level `h1`/`h2` headings.
 */
export function splitSingleHtmlBlocksIntoChapters(
  blocks: EpubBlock[],
  startChapterId: number,
  fallbackTitle = 'Opening',
  sourceDocPath?: string
): ParsedRichChapter[] {
  const chapters: ParsedRichChapter[] = [];
  let chapterIdx = startChapterId;
  let currentBlocks: EpubBlock[] = [];
  let currentTitle = fallbackTitle;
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
      ...(sourceDocPath ? { sourceDocPath } : {}),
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
  return chapters;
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
  fragmentLocations: Record<string, RichFragmentLocation>;
} {
  let cumulativePage = 1;
  const richPagesByChapter: EpubNode[][][] = [];
  const fragmentLocations: Record<string, RichFragmentLocation> = Object.create(null);

  const chaptersWithPagination: ChapterSection[] = chapters.map((ch, chapterIndex) => {
    const { pages, richPages, pageCount } = paginateRichChapterBlocks(ch.blocks, fontSize);
    const startPage = cumulativePage;
    cumulativePage += pageCount;
    richPagesByChapter.push(richPages);

    if (ch.sourceDocPath && !fragmentLocations[ch.sourceDocPath]) {
      fragmentLocations[ch.sourceDocPath] = { chapterIndex, page: 1 };
    }
    for (let pIdx = 0; pIdx < richPages.length; pIdx++) {
      const ids = new Set<string>();
      collectNodeFragmentIds(richPages[pIdx], ids);
      const loc: RichFragmentLocation = { chapterIndex, page: pIdx + 1 };
      for (const id of ids) {
        if (ch.sourceDocPath) {
          const scopedKey = `${ch.sourceDocPath}#${id}`;
          if (!fragmentLocations[scopedKey]) {
            fragmentLocations[scopedKey] = loc;
          }
        }
        if (!fragmentLocations[id]) {
          fragmentLocations[id] = loc;
        }
      }
    }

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
    fragmentLocations,
  };
}
