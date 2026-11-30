'use client';

/**
 * @module src/components/reader/ReaderPageCurlOverlay
 * @scope Reusable Framer Motion diagonal corner-peel and cylindrical paper-back curl overlay (`ReaderPageCurlOverlay`) shared by `ReaderSurface` and `AccountTypographySubPanel`.
 * @invariant Isolate all curl clipping and cylindrical paper transforms inside `aria-hidden="true"`, `pointer-events-none` overlay layers so live reader DOM and `<article>` bounding rects remain completely untransformed (`transform: none`), clamp vertical reader flow inside the visible viewport via `outgoingScrollTop`, and cancel `animate()` controls cleanly on unmount.
 * @rationale Driving a single `progress` `MotionValue` across a 6-point curved polygon peel, a tapered conical reverse-paper flap (`drop-shadow` contoured silhouette), and a cast crease shadow produces flexible curving-paper physics without swinging oversized planar slabs or distorting bookmark layout coordinates.
 * @adr ADR-080
 */

import React, { useEffect, useRef } from 'react';
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useTransform,
} from 'framer-motion';
import { READER_PAGE_TRANSITION_CONFIG } from '@/config/reader-config';
import type { ReaderFontFamily, ReaderTheme } from '@/stores/useReaderStore';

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
  dataTestId,
  onComplete,
  children,
}) => {
  const progress = useMotionValue(0);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let isCancelled = false;
    let didComplete = false;
    const finishOnce = () => {
      if (isCancelled || didComplete) return;
      didComplete = true;
      onCompleteRef.current?.();
    };
    progress.set(0);
    const controls = animate(progress, 1, {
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
  }, [progress, direction]);

  const palette = CURL_THEME_PALETTES[theme] || CURL_THEME_PALETTES.light;
  const fontClass =
    fontFamily === 'sans'
      ? 'font-sans'
      : fontFamily === 'mono'
        ? 'font-mono'
        : 'font-serif';

  // Curve keyframes across t ∈ [0, 0.16, 0.5, 0.84, 1] for organic conical peel
  // Forward (+1): peels bottom-right -> top-left across [100% -> 0%]
  // Backward (-1): sweeps left -> right across [0% -> 100%]
  const inputRange = [0, 0.16, 0.5, 0.84, 1];
  const topFold = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 94, 48, 13, -2] : [-2, 18, 58, 90, 102]
  );
  const midUpperFold = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 89, 43, 10, -3] : [-2, 22, 63, 93, 102]
  );
  const midLowerFold = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 83, 36, 7, -4] : [-2, 20, 59, 91, 102]
  );
  const bottomFold = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 76, 27, 4, -5] : [-2, 12, 46, 82, 102]
  );

  // Tapered conical reverse-paper flap trailing right of the fold on forward (+1),
  // and leading left of the fold on backward (-1)
  const topFlapEdge = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 99, 59, 20, -1] : [-2, 9, 46, 82, 102]
  );
  const midUpperFlapEdge = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 97, 56, 18, -1] : [-2, 11, 48, 84, 102]
  );
  const midLowerFlapEdge = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 95, 52, 15, -1] : [-2, 8, 42, 80, 102]
  );
  const bottomFlapEdge = useTransform(
    progress,
    inputRange,
    direction === 1 ? [100, 92, 47, 13, -1] : [-2, 1, 29, 70, 102]
  );

  const forwardSheetClip = useMotionTemplate`polygon(0% 0%, ${topFold}% 0%, ${midUpperFold}% 33%, ${midLowerFold}% 67%, ${bottomFold}% 100%, 0% 100%)`;
  const backwardSheetClip = useMotionTemplate`polygon(${topFold}% 0%, 100% 0%, 100% 100%, ${bottomFold}% 100%, ${midLowerFold}% 67%, ${midUpperFold}% 33%)`;

  const forwardFlapClip = useMotionTemplate`polygon(${topFold}% 0%, ${topFlapEdge}% 0%, ${midUpperFlapEdge}% 33%, ${midLowerFlapEdge}% 67%, ${bottomFlapEdge}% 100%, ${bottomFold}% 100%, ${midLowerFold}% 67%, ${midUpperFold}% 33%)`;
  const backwardFlapClip = useMotionTemplate`polygon(${topFlapEdge}% 0%, ${topFold}% 0%, ${midUpperFold}% 33%, ${midLowerFold}% 67%, ${bottomFold}% 100%, ${bottomFlapEdge}% 100%, ${midLowerFlapEdge}% 67%, ${midUpperFlapEdge}% 33%)`;

  const sheetClipPath = direction === 1 ? forwardSheetClip : backwardSheetClip;
  const flapClipPath = direction === 1 ? forwardFlapClip : backwardFlapClip;
  const flapOpacity = useTransform(progress, [0, 0.06, 0.88, 1], [0, 1, 0.94, 0]);
  const creaseOpacity = useTransform(progress, [0, 0.25, 0.75, 1], [0.25, 1, 0.9, 0]);

  const innerSurfaceStyle: React.CSSProperties = {
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}`,
    ...(variant === 'specimen' && brightness < 100
      ? { filter: `brightness(${brightness / 100})` }
      : {}),
  };

  return (
    <div
      ref={viewportFrameRef}
      aria-hidden="true"
      data-testid={
        dataTestId ?? (direction === 1 ? 'reader-3d-flip-leaf' : 'reader-3d-flip-underlay')
      }
      data-flip-direction={direction === 1 ? 'forward' : 'backward'}
      data-curl-mode="diagonal-peel"
      className={`absolute inset-0 z-20 pointer-events-none select-none overflow-hidden ${
        variant === 'specimen' ? 'rounded-xl' : ''
      }`}
    >
      {/* Clipped Outgoing Sheet */}
      <motion.div
        style={{ clipPath: sheetClipPath, willChange: 'clip-path' }}
        className={`absolute inset-0 overflow-hidden ${surfaceClassName} ${fontClass}`}
      >
        <div
          ref={contentOffsetRef}
          style={
            variant === 'reader'
              ? {
                  ...innerSurfaceStyle,
                  transform: `translateY(${-outgoingScrollTop}px)`,
                }
              : innerSurfaceStyle
          }
          className={
            variant === 'reader'
              ? `mx-auto w-full ${columnWidthClass} ${articlePaddingClass}`.trim()
              : 'p-4'
          }
        >
          {children}
        </div>
        {/* Subtle edge-bend ambient shade on outgoing sheet right beside the fold */}
        <motion.div
          style={{
            opacity: creaseOpacity,
            background:
              direction === 1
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
        className="absolute inset-0 pointer-events-none"
      >
        <motion.div
          data-testid="reader-curl-flap"
          style={{
            clipPath: flapClipPath,
            backgroundColor: palette.reverseBg,
            backgroundImage:
              direction === 1 ? palette.creaseGradientForward : palette.creaseGradientBackward,
            willChange: 'clip-path',
          }}
          className={`absolute inset-0 ${variant === 'specimen' ? 'rounded-xl' : ''}`}
        />
      </motion.div>
    </div>
  );
};
