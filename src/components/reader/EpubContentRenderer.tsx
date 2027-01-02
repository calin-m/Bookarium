'use client';

/**
 * @module src/components/reader/EpubContentRenderer
 * @scope Pure React JSX AST renderer translating sanitized `EpubNode[]` trees (`epub-reader.ts`) into styled typography, illustrations, SVG/MathML figures, personal/symposium highlights, `@username` marginalia badges, and TTS sentence spans.
 * @invariant Never emit `dangerouslySetInnerHTML`, raw HTML strings, `style`, `on*`, `srcdoc`, or `data-archive-path` attributes into the DOM, projecting element props strictly through `ALLOWED_RENDER_ATTRS` with `#epub-...` `href` and safe `blob:`/raster-`data:` `src` checks; tag `<svg>`, `<math>`, and `<img>` nodes with `data-epub-nonprose="true"` while excluding `node.nonProse` text from `collectDomProseText()` and emitting synchronized single-space virtual separators at `<br>` and `PROSE_BOUNDARY_TAGS` block/cell boundaries in both `collectDomProseText()` and `renderNode()` so cross-block character offsets stay 1:1 with annotations and canonical TTS (`resolveHighlightedSentenceSpan` / `splitSliceWithSpeechRange`); avoid hardcoded `leading-relaxed` on `<p>`/`<li>` so dynamic `lineHeight` cascades from `ReaderSurface`; apply dark-mode light backing (`bg-[#fcfbf9]`) to raster/vector illustrations; normalize element `id` props with the `epub-` prefix and scope `#epub-...` fragment anchor `scrollIntoView` lookups strictly inside `containerRef.current`.
 * @rationale Rendering sanitized AST nodes directly through `React.createElement` preserves Focus Reader highlights, fellow marginalia, and Read-Aloud parity across `.epub` and `.html.zip` editions with zero XSS surface.
 * @adr ADR-018, ADR-089
 */

import React, { useMemo, useRef } from 'react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import type { FellowAnnotation } from '@/stores/useAnnotationStore';
import { getReaderTheme } from '@/config/reader-themes';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';
import { ANNOTATION_COLOR_CONFIG } from '@/config/annotation-tokens';
import { MAX_ARCHIVE_DOM_DEPTH, type EpubNode } from '@/lib/epub/epub-reader';
import {
  computeAnnotationSpans,
  resolveHighlightedSentenceSpan,
  splitSliceWithSpeechRange,
  type AnnotationSpan,
  type AnyAnnotation,
} from '@/lib/reader-annotator';

export interface EpubContentRendererProps {
  nodes: EpubNode[];
  annotations: AnyAnnotation[];
  highlightedSentence?: string;
  highlightedSentenceOffsetRatio?: number;
  theme: ReaderTheme;
  onSelectAnnotation?: (
    annotation: AnyAnnotation,
    position?: { top: number; left: number; bottom?: number },
    overlappingFellow?: FellowAnnotation
  ) => void;
  priorityAnnotationId?: string;
  onImageLoad?: () => void;
  currentDocPath?: string;
  onNavigateFragment?: (targetId: string, targetDocPath?: string) => void;
}

const PROSE_BOUNDARY_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'dt',
  'dd',
  'blockquote',
  'pre',
  'tr',
  'td',
  'th',
  'figcaption',
  'caption',
  'div',
  'section',
  'article',
  'aside',
  'header',
  'footer',
  'hr',
]);

function collectDomProseText(nodes: EpubNode[]): string {
  const parts: string[] = [];
  const walk = (list: EpubNode[], depth: number) => {
    if (depth > MAX_ARCHIVE_DOM_DEPTH) return;
    for (const node of list) {
      if (node.nonProse) continue;
      if (node.type === 'text') {
        parts.push(node.text);
      } else if (node.tag === 'br') {
        parts.push(' ');
      } else {
        walk(node.children, depth + 1);
        if (PROSE_BOUNDARY_TAGS.has(node.tag)) {
          parts.push(' ');
        }
      }
    }
  };
  walk(nodes, 0);
  return parts.join('');
}

const PROSE_TAG_CLASS_MAP: Record<string, string> = {
  h1: 'text-[1.75em] font-bold tracking-tight mt-6 mb-4 text-center',
  h2: 'text-[1.45em] font-bold tracking-tight mt-6 mb-3',
  h3: 'text-[1.25em] font-semibold mt-5 mb-2.5',
  h4: 'text-[1.12em] font-semibold mt-4 mb-2',
  h5: 'text-[1.05em] font-semibold mt-3 mb-1.5',
  h6: 'text-[0.95em] font-semibold uppercase tracking-wider mt-3 mb-1.5',
  p: 'mb-4',
  blockquote: 'my-4 pl-4 border-l-2 border-primary/40 italic opacity-90',
  pre: 'my-4 p-3 rounded-lg bg-muted/40 font-mono text-[0.85em] overflow-x-auto',
  code: 'font-mono text-[0.9em] px-1 py-0.5 rounded bg-muted/40',
  ul: 'my-4 pl-6 list-disc space-y-1',
  ol: 'my-4 pl-6 list-decimal space-y-1',
  dl: 'my-4 space-y-2',
  dt: 'font-semibold',
  dd: 'pl-4 mb-2',
  hr: 'my-6 border-t border-current/20',
  table: 'my-5 w-full border-collapse text-[0.9em] overflow-x-auto block',
  th: 'border border-current/20 px-2.5 py-1.5 font-semibold text-left bg-muted/30',
  td: 'border border-current/20 px-2.5 py-1.5 align-top',
  caption: 'text-[0.82em] font-mono uppercase tracking-wider opacity-75 mb-2',
  figure: 'my-6 flex flex-col items-center text-center',
  figcaption: 'mt-2 text-[0.85em] italic opacity-75 max-w-prose',
  a: 'underline decoration-primary/50 underline-offset-2 hover:text-primary',
  sup: 'text-[0.72em] align-super',
  sub: 'text-[0.72em] align-sub',
  small: 'text-[0.85em]',
};

const SELF_CLOSING_HTML_TAGS = new Set(['br', 'hr', 'img']);

const SAFE_RENDER_IMG_SRC_RE =
  /^(?:blob:https?:\/\/[^\s"'<>]+|data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+)$/i;

const RENDER_ATTR_PROP_MAP: Record<string, string> = {
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  viewbox: 'viewBox',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'text-anchor': 'textAnchor',
  'font-size': 'fontSize',
  columnspan: 'columnSpan',
};

const ALLOWED_RENDER_ATTRS = new Set([
  'alt',
  'width',
  'height',
  'role',
  'aria-label',
  'aria-hidden',
  'title',
  'scope',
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
  'opacity',
  'transform',
  'xmlns',
  'display',
  'mathvariant',
  'fence',
  'separator',
  'stretchy',
  'lspace',
  'rspace',
]);

export const EpubContentRenderer: React.FC<EpubContentRendererProps> = ({
  nodes,
  annotations,
  highlightedSentence,
  highlightedSentenceOffsetRatio,
  theme,
  onSelectAnnotation,
  priorityAnnotationId,
  onImageLoad,
  currentDocPath,
  onNavigateFragment,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const domProseText = useMemo(() => collectDomProseText(nodes), [nodes]);
  const speechHighlightClass = getReaderTheme(theme).speechHighlight;
  const illustrationBackingClass =
    theme === 'sepia'
      ? 'bg-[#f7efe2] text-[#2b1d16]'
      : theme === 'dark'
        ? 'bg-[#fcfbf9] text-[#1f1b18]'
        : '';

  const cleanSpans = useMemo(
    () =>
      computeAnnotationSpans(
        domProseText,
        annotations || [],
        priorityAnnotationId ? { priorityAnnotationId } : undefined
      ),
    [domProseText, annotations, priorityAnnotationId]
  );

  const speechSpan = useMemo(
    () =>
      resolveHighlightedSentenceSpan(domProseText, highlightedSentence, {
        preferredStartRatio: highlightedSentenceOffsetRatio,
      }),
    [domProseText, highlightedSentence, highlightedSentenceOffsetRatio]
  );

  const cursorRef = { pos: 0 };

  const renderSpeechParts = (
    rawSlice: string,
    sliceStart: number,
    keyPrefix: string,
    isInsideAnnotation = false
  ): React.ReactNode => {
    const parts = splitSliceWithSpeechRange(rawSlice, sliceStart, speechSpan);
    if (parts.length === 1 && !parts[0].isSpeechHighlighted) {
      return rawSlice;
    }
    const nestedContrastClass = isInsideAnnotation
      ? 'ring-1 ring-inset ring-primary-600/45 dark:ring-primary-400/45 sepia:ring-amber-400/45 font-medium'
      : '';

    return (
      <React.Fragment key={keyPrefix}>
        {parts.map((part, pIdx) =>
          part.isSpeechHighlighted ? (
            <mark
              key={pIdx}
              data-testid="speech-highlight"
              className={`rounded-xs px-1 transition-colors duration-200 ${speechHighlightClass} ${nestedContrastClass}`.trim()}
            >
              {part.text}
            </mark>
          ) : (
            <React.Fragment key={pIdx}>{part.text}</React.Fragment>
          )
        )}
      </React.Fragment>
    );
  };

  const renderTextSlice = (
    slice: string,
    sliceStart: number,
    keyPrefix: string
  ): React.ReactNode => {
    if (!slice) return null;
    const sliceEnd = sliceStart + slice.length;

    const overlappingSpans: AnnotationSpan[] = cleanSpans.filter(
      (s) => s.start < sliceEnd && s.end > sliceStart
    );

    if (overlappingSpans.length === 0) {
      return renderSpeechParts(slice, sliceStart, keyPrefix, false);
    }

    const parts: React.ReactNode[] = [];
    let localPos = 0;

    overlappingSpans.forEach((span, idx) => {
      const segStart = Math.max(0, span.start - sliceStart);
      const segEnd = Math.min(slice.length, span.end - sliceStart);

      if (segStart > localPos) {
        parts.push(
          renderSpeechParts(
            slice.slice(localPos, segStart),
            sliceStart + localPos,
            `${keyPrefix}-pre-${idx}`,
            false
          )
        );
      }

      const colorConfig =
        ANNOTATION_COLOR_CONFIG[span.annotation.color] || ANNOTATION_COLOR_CONFIG.yellow;
      const isFellowOnly = Boolean(span.fellowAnnotation && !span.selfAnnotation);
      const hasOverlap = Boolean(span.selfAnnotation && span.fellowAnnotation);
      const highlightClass = isFellowOnly
        ? 'bg-amber-500/15 border-b-2 border-dashed border-amber-600/75 dark:border-amber-400/75 sepia:border-amber-400/75 rounded-xs px-0.5 cursor-pointer transition-colors hover:bg-amber-500/25 text-inherit'
        : hasOverlap
          ? 'py-[3.5px] px-0.5 bg-amber-500/20 dark:bg-amber-500/25 sepia:bg-amber-500/25 border-b-2 border-dashed border-amber-600/85 dark:border-amber-400/85 sepia:border-amber-400/85 rounded-xs cursor-pointer transition-colors text-inherit'
          : colorConfig.surfaceHighlightClass;

      const isFinalSpanSegment = sliceStart + segEnd >= span.end && Boolean(span.isFellowEnd);
      const segmentText = slice.slice(segStart, segEnd);
      const renderedSegment = renderSpeechParts(
        segmentText,
        sliceStart + segStart,
        `${keyPrefix}-ann-speech-${idx}`,
        true
      );

      const openHighlight = (targetEl: HTMLElement) => {
        const rect = targetEl.getBoundingClientRect();
        const pos = {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left + rect.width / 2,
        };
        if (hasOverlap && span.selfAnnotation && span.fellowAnnotation) {
          onSelectAnnotation?.(span.selfAnnotation, pos, span.fellowAnnotation);
        } else {
          onSelectAnnotation?.(span.annotation, pos);
        }
      };

      parts.push(
        <mark
          key={`${keyPrefix}-ann-${span.annotation.id}-${idx}`}
          data-testid={isFellowOnly ? 'fellow-annotation-highlight' : 'user-annotation-highlight'}
          data-annotation-id={span.annotation.id}
          data-annotation-color={span.annotation.color}
          data-fellow-username={span.fellowAnnotation?.fellowUsername}
          data-fellow-display-name={span.fellowAnnotation?.fellowDisplayName}
          role="button"
          tabIndex={0}
          aria-label={
            isFellowOnly
              ? 'View fellow highlight'
              : hasOverlap
                ? 'View your highlight and fellow note'
                : 'Edit highlight'
          }
          className={`${highlightClass} focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
          onClick={(e) => {
            e.stopPropagation();
            const sel = typeof window !== 'undefined' ? window.getSelection() : null;
            if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) {
              return;
            }
            openHighlight(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              openHighlight(e.currentTarget);
            }
          }}
        >
          {hasOverlap ? (
            <span
              data-testid="overlapping-inner-highlight"
              className={`py-[0.5px] px-0.5 rounded-xs ring-1 ring-inset ${colorConfig.overlapRingClass} ${colorConfig.surfaceHighlightClass}`}
            >
              {renderedSegment}
            </span>
          ) : (
            renderedSegment
          )}
          {isFinalSpanSegment &&
            (span.fellowAnnotation?.fellowDisplayName || span.fellowAnnotation?.fellowUsername) && (
              <sup
                data-testid="fellow-highlight-badge"
                className="ml-0.5 px-1 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 sepia:text-amber-300 select-none"
              >
                {span.fellowAnnotation.fellowDisplayName ||
                  `@${span.fellowAnnotation.fellowUsername}`}
              </sup>
            )}
        </mark>
      );
      localPos = segEnd;
    });

    if (localPos < slice.length) {
      parts.push(
        renderSpeechParts(
          slice.slice(localPos),
          sliceStart + localPos,
          `${keyPrefix}-tail`,
          false
        )
      );
    }

    return <React.Fragment key={keyPrefix}>{parts}</React.Fragment>;
  };

  const renderNode = (node: EpubNode, key: string, depth: number = 0): React.ReactNode => {
    if (depth > MAX_ARCHIVE_DOM_DEPTH) {
      return null;
    }
    if (node.type === 'text') {
      if (node.nonProse) {
        return node.text;
      }
      const start = cursorRef.pos;
      cursorRef.pos += node.text.length;
      return renderTextSlice(node.text, start, key);
    }

    const tag = node.tag;
    const props: Record<string, unknown> = { key };

    for (const [k, v] of Object.entries(node.attrs)) {
      const lowerKey = k.toLowerCase();
      if (lowerKey === 'data-archive-path' || lowerKey === 'data-epub-target-doc') continue;
      if (lowerKey === 'id') {
        props.id = v.startsWith('epub-') ? v : `epub-${v}`;
      } else if (lowerKey === 'href') {
        if (tag === 'a' && v.startsWith('#')) {
          const rawTargetId = v.slice(1);
          if (/^[a-zA-Z][\w:-]{0,80}$/.test(rawTargetId)) {
            props.href = `#${rawTargetId.startsWith('epub-') ? rawTargetId : `epub-${rawTargetId}`}`;
          }
        }
      } else if (lowerKey === 'src') {
        if (tag === 'img' && SAFE_RENDER_IMG_SRC_RE.test(v.trim())) {
          props.src = v.trim();
        }
      } else if (lowerKey === 'colspan' || lowerKey === 'rowspan' || lowerKey === 'columnspan') {
        props[RENDER_ATTR_PROP_MAP[lowerKey]] = Number(v) || undefined;
      } else if (RENDER_ATTR_PROP_MAP[lowerKey]) {
        props[RENDER_ATTR_PROP_MAP[lowerKey]] = v;
      } else if (ALLOWED_RENDER_ATTRS.has(lowerKey)) {
        props[lowerKey] = v;
      }
    }

    if (node.nonProse) {
      props['data-epub-nonprose'] = 'true';
    }

    if (tag === 'img') {
      const darkBacking = illustrationBackingClass ? `${illustrationBackingClass} p-1.5 rounded-md` : '';
      props.className = node.inlineEquation
        ? `inline-block align-middle max-h-12 w-auto mx-0.5 select-none ${darkBacking}`
        : `max-w-full h-auto mx-auto my-3 rounded-lg select-none ${darkBacking}`;
      if (onImageLoad) {
        props.onLoad = onImageLoad;
      }
      return React.createElement('img', props);
    }

    if (tag === 'svg' || tag === 'math') {
      const darkBacking = illustrationBackingClass ? `${illustrationBackingClass} p-2 rounded-lg` : '';
      props.className = `max-w-full h-auto select-none ${darkBacking}`;
    } else if (tag === 'a') {
      if (props.href) {
        props.className = PROSE_TAG_CLASS_MAP.a;
      }
    } else if (PROSE_TAG_CLASS_MAP[tag]) {
      props.className = PROSE_TAG_CLASS_MAP[tag];
    }

    if (props.id) {
      props.className = `${String(props.className || '')} scroll-mt-28 sm:scroll-mt-36`.trim();
    }

    if (tag === 'a' && typeof node.attrs.href === 'string' && node.attrs.href.startsWith('#')) {
      const rawTargetId = node.attrs.href.slice(1);
      const targetId = rawTargetId.startsWith('epub-') ? rawTargetId : `epub-${rawTargetId}`;
      const targetDocPath =
        typeof node.attrs['data-epub-target-doc'] === 'string'
          ? node.attrs['data-epub-target-doc']
          : undefined;
      props.href = `#${targetId}`;
      props.onClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
        e.preventDefault();
        const isDifferentDoc = Boolean(
          targetDocPath &&
            currentDocPath &&
            targetDocPath.toLowerCase() !== currentDocPath.toLowerCase()
        );
        if (typeof document !== 'undefined' && !isDifferentDoc) {
          const targetEl = document.getElementById(targetId);
          if (targetEl && containerRef.current?.contains(targetEl)) {
            targetEl.scrollIntoView({ behavior: resolveAccessibleScrollBehavior('smooth'), block: 'start' });
            return;
          }
        }
        onNavigateFragment?.(targetId, targetDocPath);
      };
    }

    if (SELF_CLOSING_HTML_TAGS.has(tag)) {
      if (!node.nonProse && (tag === 'br' || PROSE_BOUNDARY_TAGS.has(tag))) {
        cursorRef.pos += 1;
      }
      return React.createElement(tag, props);
    }

    const renderedChildren = node.children.map((child, idx) =>
      renderNode(child, `${key}-${idx}`, depth + 1)
    );
    if (!node.nonProse && PROSE_BOUNDARY_TAGS.has(tag)) {
      cursorRef.pos += 1;
    }
    return React.createElement(tag, props, renderedChildren);
  };

  return (
    <div ref={containerRef} data-testid="epub-content-renderer" className="epub-rich-prose">
      {nodes.map((node, idx) => renderNode(node, `epub-node-${idx}`, 0))}
    </div>
  );
};
