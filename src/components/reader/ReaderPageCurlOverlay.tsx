'use client';

/**
 * @module src/components/reader/ReaderPageCurlOverlay
 * @scope Reusable Framer Motion diagonal corner-peel and cylindrical paper-back curl overlay (`ReaderPageCurlOverlay`) shared by `ReaderSurface` (both triggered clicks and live finger-scrubbed tactile curls) and `AccountTypographySubPanel`.
 * @invariant Isolate all curl clipping and cylindrical paper transforms inside `aria-hidden="true"`, `pointer-events-none`, `isolate` overlay layers (`z-0 isolate` `underlayContent` < `z-10` `sheet` < `z-20` `flap`) so live reader DOM and `<article>` bounding rects remain completely untransformed (`transform: none`) and inner `z-10` prose blocks in `underlayContent` cannot paint above the peeling sheet or flap, clamp vertical reader flow inside the visible viewport via `translateY(-outgoingScrollTop)` whenever `variant === 'reader' && outgoingScrollTop > 0` across both `outgoing-peel` and `incoming-unfurl` curls, render non-interactive (`pointer-events-none`) bookmark ribbon indicators (`reader-curl-underlay-bookmark` / `reader-curl-sheet-bookmark`) when `variant === 'reader'` and `underlayBookmarkRow > 0` / `outgoingBookmarkRow > 0`, keep the curled reverse-paper flap 100% opaque (`opacity: 1`) across active turn progression with sub-pixel fold seam overlap so underlying text never bleeds through, compute direction/vertical-anchor-aware (`externalAnchorY` / `rawAnchorY`) 6-point fold paths strictly from Framer Motion `MotionValue`s (`0` React re-renders per drag frame), and skip self-driving auto `animate()` timers when `externalProgress` governs lifecycle.
 * @rationale Driving `progress` and vertical touch anchor (`externalAnchorY` / `rawAnchorY`) `MotionValue`s through `computeCurlGeometryPaths` yields responsive finger-following corner peels, tapered conical flaps, and optional `underlayContent` page previews without shifting bookmark layout coordinates.
 * @adr ADR-080
 */

import React, { useEffect, useRef } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { READER_PAGE_TRANSITION_CONFIG } from '@/config/reader-config';
import { READER_FONT_FAMILY_CLASS } from '@/config/reader-themes';
import type { ReaderFontFamily, ReaderTheme } from '@/stores/useReaderStore';

export type ReaderCurlBehavior = 'outgoing-peel' | 'incoming-unfurl';

export interface CurlGeometryPaths {
  sheetClipPath: string;
  flapClipPath: string;
}

/**
 * Returns strict `1` (`100%` opaque paper stock) whenever a curl is actively open (`0 < p < 1`)
 * and `0` at rest (`0` or `1`) so underlying text never bleeds through the folded paper flap.
 */
export function computeCurlFlapOpacity(rawProgress: number): number {
  return rawProgress > 0.001 && rawProgress < 0.999 ? 1 : 0;
}

/**
 * Pure geometry solver computing CSS `polygon(...)` clip paths for the active sheet and
 * tapered conical reverse-paper flap from normalized progress `p ∈ [0, 1]` and touch
 * vertical anchor `anchorY ∈ [0, 1]`.
 */
export function computeCurlGeometryPaths(
  rawProgress: number,
  rawAnchorY: number,
  direction: 1 | -1,
  curlBehavior: ReaderCurlBehavior = 'outgoing-peel'
): CurlGeometryPaths {
  const p = Math.min(1, Math.max(0, rawProgress));
  const y = Math.min(0.95, Math.max(0.05, rawAnchorY));
  const rowPositions = [0, 0.33, 0.67, 1] as const;
  const bell = Math.sin(p * Math.PI);
  const flapBell = p <= 0 || p >= 1 ? 0 : Math.min(1, Math.pow(bell, 0.72));
  const isSweepLeftToRight = curlBehavior === 'incoming-unfurl' || direction === -1;

  const foldPoints: number[] = [];
  const sheetFoldPoints: number[] = [];
  const flapEdges: number[] = [];

  for (const rowY of rowPositions) {
    const distFromAnchor = Math.abs(rowY - y);
    const radialWeight = Math.max(0, 1 - Math.pow(distFromAnchor, 1.35));
    const cornerSkew = (rowY - 0.5) * (y - 0.5) * 44 * bell;
    const radialBow = radialWeight * 9 * bell;

    const flapWidth = (6.5 + 9.5 * radialWeight) * flapBell;
    const seamOverlap = Math.min(0.35, flapWidth * 0.5);

    if (!isSweepLeftToRight) {
      // Forward peel right -> left (100% -> -3%)
      const base = 100 - 103.5 * p;
      const foldX = Math.max(-6, Math.min(100, base - cornerSkew - radialBow));
      const flapX = Math.max(-4, Math.min(101, foldX + flapWidth));
      const sheetEdgeX = Math.min(flapX, foldX + seamOverlap);
      foldPoints.push(Number(foldX.toFixed(2)));
      sheetFoldPoints.push(Number(sheetEdgeX.toFixed(2)));
      flapEdges.push(Number(flapX.toFixed(2)));
    } else {
      // Sweep left -> right (-2% -> 102%)
      const base = -2 + 104 * p;
      const foldX = Math.max(-3, Math.min(102, base + cornerSkew + radialBow));
      const flapX = Math.max(-3, Math.min(102, foldX - flapWidth));
      // Incoming-unfurl already tucks flap inside [flapX..foldX]; outgoing backward peel tucks sheet leftward under trailing flap
      const sheetEdgeX =
        curlBehavior === 'incoming-unfurl'
          ? Math.max(flapX, foldX)
          : Math.max(-3, foldX - seamOverlap);
      foldPoints.push(Number(foldX.toFixed(2)));
      sheetFoldPoints.push(Number(sheetEdgeX.toFixed(2)));
      flapEdges.push(Number(flapX.toFixed(2)));
    }
  }

  const [topF, midUpF, midLowF, botF] = foldPoints;
  const [topSF, midUpSF, midLowSF, botSF] = sheetFoldPoints;
  const [topE, midUpE, midLowE, botE] = flapEdges;

  if (curlBehavior === 'incoming-unfurl') {
    // Incoming sheet covers left side [0% -> foldX], flap curls opaque over leading right edge
    return {
      sheetClipPath: `polygon(0% 0%, ${topSF}% 0%, ${midUpSF}% 33%, ${midLowSF}% 67%, ${botSF}% 100%, 0% 100%)`,
      flapClipPath: `polygon(${topE}% 0%, ${topF}% 0%, ${midUpF}% 33%, ${midLowF}% 67%, ${botF}% 100%, ${botE}% 100%, ${midLowE}% 67%, ${midUpE}% 33%)`,
    };
  }

  if (direction === 1) {
    return {
      sheetClipPath: `polygon(0% 0%, ${topSF}% 0%, ${midUpSF}% 33%, ${midLowSF}% 67%, ${botSF}% 100%, 0% 100%)`,
      flapClipPath: `polygon(${topF}% 0%, ${topE}% 0%, ${midUpE}% 33%, ${midLowE}% 67%, ${botE}% 100%, ${botF}% 100%, ${midLowF}% 67%, ${midUpF}% 33%)`,
    };
  }

  // Triggered backward outgoing-peel: old sheet covers right side [foldX -> 100%], revealing new page on left
  return {
    sheetClipPath: `polygon(${topSF}% 0%, 100% 0%, 100% 100%, ${botSF}% 100%, ${midLowSF}% 67%, ${midUpSF}% 33%)`,
    flapClipPath: `polygon(${topE}% 0%, ${topF}% 0%, ${midUpF}% 33%, ${midLowF}% 67%, ${botF}% 100%, ${botE}% 100%, ${midLowE}% 67%, ${midUpE}% 33%)`,
  };
}

export interface ReaderPageCurlOverlayProps {
  direction: 1 | -1;
  theme: ReaderTheme;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  brightness?: number;
  surfaceClassName: string;
  outgoingScrollTop?: number;
  viewportFrameRef?: React.RefObject<HTMLDivElement | null>;
  contentOffsetRef?: React.RefObject<HTMLDivElement | null>;
  articlePaddingClass?: string;
  columnWidthClass?: string;
  variant?: 'reader' | 'specimen';
  curlBehavior?: ReaderCurlBehavior;
  externalProgress?: MotionValue<number>;
  externalAnchorY?: MotionValue<number>;
  underlayContent?: React.ReactNode;
  outgoingBookmarkRow?: number;
  underlayBookmarkRow?: number;
  dataTestId?: string;
  onComplete?: () => void;
  children: React.ReactNode;
}

interface CurlThemePalette {
  reverseBg: string;
  creaseGradientForward: string;
  creaseGradientBackward: string;
  innerFoldShadowForward: string;
  innerFoldShadowBackward: string;
  castShadowFilter: string;
}

const CURL_THEME_PALETTES: Record<ReaderTheme, CurlThemePalette> = {
  light: {
    reverseBg: '#f2ece1',
    creaseGradientForward:
      'linear-gradient(100deg, rgba(112, 89, 62, 0.24) 0%, rgba(255, 255, 255, 0.72) 28%, rgba(255, 255, 255, 0.16) 58%, rgba(92, 72, 48, 0.16) 100%)',
    creaseGradientBackward:
      'linear-gradient(260deg, rgba(112, 89, 62, 0.24) 0%, rgba(255, 255, 255, 0.72) 28%, rgba(255, 255, 255, 0.16) 58%, rgba(92, 72, 48, 0.16) 100%)',
    innerFoldShadowForward:
      'linear-gradient(to left, rgba(28, 20, 12, 0.12) 0%, rgba(28, 20, 12, 0.03) 55%, transparent 100%)',
    innerFoldShadowBackward:
      'linear-gradient(to right, rgba(28, 20, 12, 0.12) 0%, rgba(28, 20, 12, 0.03) 55%, transparent 100%)',
    castShadowFilter: 'drop-shadow(10px 6px 14px rgba(28, 20, 12, 0.22))',
  },
  sepia: {
    reverseBg: '#39261d',
    creaseGradientForward:
      'linear-gradient(100deg, rgba(0, 0, 0, 0.42) 0%, rgba(254, 240, 218, 0.18) 28%, rgba(254, 240, 218, 0.05) 58%, rgba(0, 0, 0, 0.28) 100%)',
    creaseGradientBackward:
      'linear-gradient(260deg, rgba(0, 0, 0, 0.42) 0%, rgba(254, 240, 218, 0.18) 28%, rgba(254, 240, 218, 0.05) 58%, rgba(0, 0, 0, 0.28) 100%)',
    innerFoldShadowForward:
      'linear-gradient(to left, rgba(10, 5, 2, 0.26) 0%, rgba(10, 5, 2, 0.08) 55%, transparent 100%)',
    innerFoldShadowBackward:
      'linear-gradient(to right, rgba(10, 5, 2, 0.26) 0%, rgba(10, 5, 2, 0.08) 55%, transparent 100%)',
    castShadowFilter: 'drop-shadow(10px 6px 14px rgba(10, 5, 2, 0.44))',
  },
  dark: {
    reverseBg: '#19202d',
    creaseGradientForward:
      'linear-gradient(100deg, rgba(0, 0, 0, 0.5) 0%, rgba(226, 232, 240, 0.14) 28%, rgba(226, 232, 240, 0.04) 58%, rgba(0, 0, 0, 0.32) 100%)',
    creaseGradientBackward:
      'linear-gradient(260deg, rgba(0, 0, 0, 0.5) 0%, rgba(226, 232, 240, 0.14) 28%, rgba(226, 232, 240, 0.04) 58%, rgba(0, 0, 0, 0.32) 100%)',
    innerFoldShadowForward:
      'linear-gradient(to left, rgba(0, 0, 0, 0.32) 0%, rgba(0, 0, 0, 0.1) 55%, transparent 100%)',
    innerFoldShadowBackward:
      'linear-gradient(to right, rgba(0, 0, 0, 0.32) 0%, rgba(0, 0, 0, 0.1) 55%, transparent 100%)',
    castShadowFilter: 'drop-shadow(10px 6px 14px rgba(0, 0, 0, 0.54))',
  },
};

export const ReaderPageCurlOverlay: React.FC<ReaderPageCurlOverlayProps> = ({
  direction,
  theme,
  fontFamily,
  fontSize,
  lineHeight,
  brightness = 100,
  surfaceClassName,
  outgoingScrollTop = 0,
  viewportFrameRef,
  contentOffsetRef,
  articlePaddingClass = '',
  columnWidthClass = '',
  variant = 'reader',
  curlBehavior = 'outgoing-peel',
  externalProgress,
  externalAnchorY,
  underlayContent,
  outgoingBookmarkRow = 0,
  underlayBookmarkRow = 0,
  dataTestId,
  onComplete,
  children,
}) => {
  const internalProgress = useMotionValue(0);
  const internalAnchorY = useMotionValue(0.78);
  const activeProgress = externalProgress ?? internalProgress;
  const activeAnchorY = externalAnchorY ?? internalAnchorY;
  const hasExternalDriver = externalProgress !== undefined;
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (hasExternalDriver) {
      return;
    }
    let isCancelled = false;
    let didComplete = false;
    const finishOnce = () => {
      if (isCancelled || didComplete) return;
      didComplete = true;
      onCompleteRef.current?.();
    };
    internalProgress.set(0);
    const controls = animate(internalProgress, 1, {
      duration: READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS / 1000,
      ease: [0.22, 0.82, 0.3, 1],
      onComplete: finishOnce,
    });
    const fallbackTimer = setTimeout(
      finishOnce,
      READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS + 40
    );
    return () => {
      isCancelled = true;
      clearTimeout(fallbackTimer);
      controls.stop();
    };
  }, [hasExternalDriver, internalProgress, direction]);

  const palette = CURL_THEME_PALETTES[theme] || CURL_THEME_PALETTES.light;
  const fontClass = READER_FONT_FAMILY_CLASS[fontFamily] ?? 'font-serif';

  const sheetClipPath = useTransform(
    [activeProgress, activeAnchorY],
    ([latestP, latestY]: number[]) =>
      computeCurlGeometryPaths(latestP, latestY, direction, curlBehavior).sheetClipPath
  );
  const flapClipPath = useTransform(
    [activeProgress, activeAnchorY],
    ([latestP, latestY]: number[]) =>
      computeCurlGeometryPaths(latestP, latestY, direction, curlBehavior).flapClipPath
  );
  const flapOpacity = useTransform(activeProgress, computeCurlFlapOpacity);
  const creaseOpacity = useTransform(activeProgress, [0, 0.25, 0.75, 1], [0.25, 1, 0.9, 0]);

  const innerSurfaceStyle: React.CSSProperties = {
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}`,
    ...(variant === 'specimen' && brightness < 100
      ? { filter: `brightness(${brightness / 100})` }
      : {}),
  };

  const innerLayoutClassName =
    variant === 'reader'
      ? `mx-auto w-full ${columnWidthClass} ${articlePaddingClass}`.trim()
      : 'p-4';

  const isForwardCrease = direction === 1 && curlBehavior === 'outgoing-peel';

  return (
    <div
      ref={viewportFrameRef}
      aria-hidden="true"
      data-testid={
        dataTestId ?? (direction === 1 ? 'reader-3d-flip-leaf' : 'reader-3d-flip-underlay')
      }
      data-flip-direction={direction === 1 ? 'forward' : 'backward'}
      data-curl-mode={hasExternalDriver ? 'diagonal-peel-scrub' : 'diagonal-peel'}
      data-curl-behavior={curlBehavior}
      className={`absolute inset-0 z-20 isolate pointer-events-none select-none overflow-hidden ${
        variant === 'specimen' ? 'rounded-xl' : ''
      }`}
    >
      {/* Optional Uncommitted Next-Page Underlay (forward live scrub previews N+1 beneath peeling N; isolated at z-0 so inner z-10 prose never bleeds above sheet/flap) */}
      {underlayContent && (
        <div
          data-testid="reader-curl-underlay"
          className={`absolute inset-0 z-0 isolate overflow-hidden ${surfaceClassName} ${fontClass}`}
        >
          {variant === 'reader' && underlayBookmarkRow > 0 && (
            <div
              data-testid="reader-curl-underlay-bookmark"
              className="pointer-events-none absolute right-6 sm:right-10 top-4 z-20 flex items-center gap-1 rounded-b-md bg-amber-500/90 px-2 py-1 text-[10px] font-mono font-semibold text-amber-950 shadow-sm"
            >
              <span>Bookmark</span>
            </div>
          )}
          <div style={innerSurfaceStyle} className={innerLayoutClassName}>
            {underlayContent}
          </div>
        </div>
      )}

      {/* Clipped Curl Sheet (outgoing sheet on forward/button turns, or incoming previous sheet on backward scrub) */}
      <motion.div
        data-testid="reader-curl-sheet"
        style={{ clipPath: sheetClipPath, willChange: 'clip-path' }}
        className={`absolute inset-0 z-10 isolate overflow-hidden ${surfaceClassName} ${fontClass}`}
      >
        {variant === 'reader' && outgoingBookmarkRow > 0 && (
          <div
            data-testid="reader-curl-sheet-bookmark"
            className="pointer-events-none absolute right-6 sm:right-10 top-4 z-20 flex items-center gap-1 rounded-b-md bg-amber-500/90 px-2 py-1 text-[10px] font-mono font-semibold text-amber-950 shadow-sm"
          >
            <span>Bookmark</span>
          </div>
        )}
        <div
          ref={contentOffsetRef}
          style={
            variant === 'reader' && outgoingScrollTop > 0
              ? {
                  ...innerSurfaceStyle,
                  transform: `translateY(${-outgoingScrollTop}px)`,
                }
              : innerSurfaceStyle
          }
          className={innerLayoutClassName}
        >
          {children}
        </div>
        {/* Subtle edge-bend ambient shade on curled sheet right beside the fold */}
        <motion.div
          style={{
            opacity: creaseOpacity,
            background: isForwardCrease
              ? palette.innerFoldShadowForward
              : palette.innerFoldShadowBackward,
          }}
          className="absolute inset-0 pointer-events-none"
        />
      </motion.div>

      {/* Curled Reverse-Paper Flap with Contoured Drop-Shadow Silhouette */}
      <motion.div
        style={{
          opacity: flapOpacity,
          filter: palette.castShadowFilter,
          willChange: 'opacity, filter',
        }}
        className="absolute inset-0 z-20 pointer-events-none"
      >
        <motion.div
          data-testid="reader-curl-flap"
          style={{
            clipPath: flapClipPath,
            backgroundColor: palette.reverseBg,
            backgroundImage: isForwardCrease
              ? palette.creaseGradientForward
              : palette.creaseGradientBackward,
            willChange: 'clip-path',
          }}
          className={`absolute inset-0 ${variant === 'specimen' ? 'rounded-xl' : ''}`}
        />
      </motion.div>
    </div>
  );
};
