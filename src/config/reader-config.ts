/**
 * Centralized Configuration Constants for Reader Typography, Gestures & Layout
 *
 * @module src/config/reader-config
 * @scope Immutable Focus Reader typography/brightness limits (`READER_FONT_CONFIG`), tactile swipe/pinch/curl/tap thresholds (`READER_GESTURE_CONFIG`), page-turn animation timings/options (`READER_PAGE_TRANSITION_CONFIG`), dual-page spread eligibility config (`READER_PAGE_LAYOUT_CONFIG`, `isSpreadLayoutEligible`), adaptive baseline resolvers (`resolveDefaultReaderFontSize`, `resolveDefaultPageTransition`), and interactive curl math (`resolveInteractiveCurlSpanPx`, `shouldCommitInteractiveCurl`, `resolveCurlSettleDurationSec`).
 * @invariant Keep `READER_FONT_CONFIG`, `READER_GESTURE_CONFIG`, `READER_PAGE_TRANSITION_CONFIG`, and `READER_PAGE_LAYOUT_CONFIG` authoritative across stores, gestures, and surfaces, evaluate tactile curl commit/snap-back thresholds consistently through shared pure helpers, fail closed to `false` in `isSpreadLayoutEligible` during SSR when `viewportWidth` is omitted, and fall back safely to `DEFAULT_SIZE`, `DEFAULT_TRANSITION`, and `DEFAULT_LAYOUT` during SSR or unrecognized hardware tiers.
 * @rationale Concentrating typography bounds, gesture ergonomics, page-turn defaults, spread breakpoint eligibility, and tactile scrub math in one pure config prevents store presets, gesture hooks, and reader surfaces from diverging.
 * @adr ADR-001, ADR-009, ADR-018, ADR-080, ADR-096
 */

export type ReaderPageTransition = '3d' | 'fade' | 'off';
export type ReaderPageLayout = 'single' | 'spread';

export const READER_PAGE_LAYOUT_CONFIG = {
  DEFAULT_LAYOUT: 'single' as ReaderPageLayout,
  SPREAD_MIN_VIEWPORT_WIDTH: 1024,
  OPTIONS: ['single', 'spread'] as const,
} as const;

/**
 * Returns true when `viewportWidth` meets the minimum desktop/landscape threshold (`>= 1024px`)
 * required to render a dual-page open-book spread. Fails closed to `false` during SSR when omitted.
 */
export function isSpreadLayoutEligible(viewportWidth?: number): boolean {
  return (
    typeof viewportWidth === 'number' &&
    !Number.isNaN(viewportWidth) &&
    viewportWidth >= READER_PAGE_LAYOUT_CONFIG.SPREAD_MIN_VIEWPORT_WIDTH
  );
}

export const READER_PAGE_TRANSITION_CONFIG = {
  DEFAULT_TRANSITION: '3d' as ReaderPageTransition,
  LOW_TIER_DEFAULT_TRANSITION: 'fade' as ReaderPageTransition,
  FLIP_DURATION_MS: 400,
  FADE_DURATION_MS: 180,
  OPTIONS: ['3d', 'fade', 'off'] as const,
} as const;

/**
 * Resolves the hardware-appropriate baseline page-turn animation mode when the user
 * has not explicitly customized it (`'3d'` on medium/high tiers, `'fade'` on low-tier hardware).
 */
export function resolveDefaultPageTransition(
  tier?: 'high' | 'medium' | 'low'
): ReaderPageTransition {
  return tier === 'low'
    ? READER_PAGE_TRANSITION_CONFIG.LOW_TIER_DEFAULT_TRANSITION
    : READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION;
}

export const READER_FONT_CONFIG = {
  MIN_SIZE: 12,
  MAX_SIZE: 36,
  MOBILE_DEFAULT_SIZE: 15,
  TABLET_DEFAULT_SIZE: 17,
  DEFAULT_SIZE: 18,
  DEFAULT_LINE_HEIGHT: 1.75,
  PRESET_SIZES: [15, 18, 22] as const,
  MIN_BRIGHTNESS: 30,
  MAX_BRIGHTNESS: 100,
  DEFAULT_BRIGHTNESS: 100,
  PRESET_BRIGHTNESS: [50, 75, 100] as const,
} as const;

/**
 * Resolves the ergonomic default reader font size based on the device viewport width:
 * - Phone (`< 640px`): `15px`
 * - Tablet (`640px – 1023px`): `17px`
 * - Desktop (`>= 1024px` or SSR): `18px`
 */
export function resolveDefaultReaderFontSize(viewportWidth?: number): number {
  const width =
    typeof viewportWidth === 'number' && !Number.isNaN(viewportWidth)
      ? viewportWidth
      : typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0
        ? window.innerWidth
        : 1024;
  if (width < 640) {
    return READER_FONT_CONFIG.MOBILE_DEFAULT_SIZE;
  }
  if (width < 1024) {
    return READER_FONT_CONFIG.TABLET_DEFAULT_SIZE;
  }
  return READER_FONT_CONFIG.DEFAULT_SIZE;
}

export const READER_GESTURE_CONFIG = {
  SWIPE_MIN_DISTANCE_PX: 45,
  SWIPE_MAX_DURATION_MS: 800,
  SWIPE_DOMINANCE_RATIO: 1.3,
  PINCH_DEADZONE_PX: 14,
  PINCH_PIXELS_PER_STEP: 24,
  ZOOM_FEEDBACK_DURATION_MS: 900,
  AUTO_FOCUS_DELAY_MS: 60,
  TAP_MAX_DURATION_MS: 350,
  TAP_MAX_MOVEMENT_PX: 10,
  CURL_LOCK_DISTANCE_PX: 14,
  CURL_MAX_DRAG_SPAN_PX: 320,
  CURL_COMMIT_PROGRESS_THRESHOLD: 0.35,
  CURL_FLICK_MIN_PROGRESS: 0.08,
  CURL_FLICK_VELOCITY_PX_PER_MS: 0.45,
  CURL_MIN_SETTLE_DURATION_MS: 160,
  CURL_VELOCITY_WINDOW_MS: 90,
} as const;

/**
 * Resolves the normalized horizontal drag span (`px`) mapped to a full `0 -> 1`
 * interactive curl across a reader viewport/column width.
 */
export function resolveInteractiveCurlSpanPx(containerWidth?: number): number {
  if (typeof containerWidth !== 'number' || Number.isNaN(containerWidth) || containerWidth <= 0) {
    return READER_GESTURE_CONFIG.CURL_MAX_DRAG_SPAN_PX;
  }
  return Math.min(360, Math.max(180, Math.round(containerWidth * 0.62)));
}

/**
 * Evaluates whether releasing a finger-scrubbed page curl commits the turn or snaps back.
 */
export function shouldCommitInteractiveCurl({
  progress,
  velocityPxPerMs,
  direction,
}: {
  progress: number;
  velocityPxPerMs: number;
  direction: 1 | -1;
}): boolean {
  const directionalVelocity = direction === 1 ? -velocityPxPerMs : velocityPxPerMs;
  if (directionalVelocity <= -READER_GESTURE_CONFIG.CURL_FLICK_VELOCITY_PX_PER_MS) {
    return false;
  }
  if (progress >= READER_GESTURE_CONFIG.CURL_COMMIT_PROGRESS_THRESHOLD) {
    return true;
  }
  return (
    progress >= READER_GESTURE_CONFIG.CURL_FLICK_MIN_PROGRESS &&
    directionalVelocity >= READER_GESTURE_CONFIG.CURL_FLICK_VELOCITY_PX_PER_MS
  );
}

/**
 * Computes velocity-scaled settlement duration (`seconds`) for finishing or snapping back a curl.
 */
export function resolveCurlSettleDurationSec({
  currentProgress,
  targetProgress,
  directionalVelocityPxPerMs,
}: {
  currentProgress: number;
  targetProgress: 0 | 1;
  directionalVelocityPxPerMs: number;
}): number {
  const remaining = Math.min(1, Math.max(0, Math.abs(targetProgress - currentProgress)));
  if (remaining <= 0) {
    return READER_GESTURE_CONFIG.CURL_MIN_SETTLE_DURATION_MS / 1000;
  }
  const maxDurationMs = READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS;
  const minDurationMs = READER_GESTURE_CONFIG.CURL_MIN_SETTLE_DURATION_MS;
  const speed = Math.max(0, directionalVelocityPxPerMs);
  const velocityScale = speed > 0.25 ? Math.max(0.4, 1 - (speed - 0.25) * 0.55) : 1;
  const rawDurationMs = Math.max(80, Math.min(maxDurationMs, remaining * maxDurationMs * velocityScale));
  const clampedMs = remaining >= 0.35 ? Math.max(minDurationMs, rawDurationMs) : rawDurationMs;
  return Math.round(clampedMs) / 1000;
}

