'use client';

/**
 * @module src/components/ui/Input
 * @scope Accessible form and search input primitive (`Input`, `InputProps`) supporting optional leading `icon`, `onClear` / `showClear` actions, `rightAdornment`, `containerTestId`, and opt-in `TypewriterInput` animated placeholders (`typewriterPlaceholder`).
 * @invariant Preserve backwards-compatible modal defaults under `variant="default"`, isolate `variant="search"` inputs from modal height/background/ring overrides via `extractSafeOverlayTypography` so opaque backgrounds and borders never bleed into `TypewriterPlaceholder` overlays, forward native refs directly to `<input>`, and keep `src/components/ui/**` free of store, app, or presentation imports.
 * @rationale Centralizing ref-forwarded clearable inputs and sanitized typewriter overlays across auth, profile, shelf-management, collection toolbars, and themed reader drawers eliminates duplicate wrapper state and Sepia/Dark contrast bugs without breaking existing callers.
 * @adr ADR-008, ADR-080, ADR-081
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { TypewriterInput, type TypewriterPlaceholderConfig } from './TypewriterPlaceholder';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  variant?: 'default' | 'search';
  icon?: React.ReactNode;
  onClear?: () => void;
  showClear?: boolean;
  clearAriaLabel?: string;
  clearTitle?: string;
  clearButtonClassName?: string;
  clearIcon?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  rightContainerClassName?: string;
  containerClassName?: string;
  containerTestId?: string;
  iconWrapperClassName?: string;
  overlayClassName?: string;
  inactivePlaceholderClassName?: string;
  typewriterPlaceholder?: TypewriterPlaceholderConfig;
}

const SAFE_OVERLAY_CLASS_PATTERN =
  /^(?:(?:sm|md|lg|xl|2xl):)?(?:text-(?:xs|sm|base|lg|xl)|font-(?:sans|serif|mono|normal|medium|semibold|bold)|leading-|tracking-|pl-|pr-|px-)/;

function extractSafeOverlayTypography(className?: string): string {
  if (!className) return '';
  return className
    .split(/\s+/)
    .filter((token) => SAFE_OVERLAY_CLASS_PATTERN.test(token))
    .join(' ');
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      variant = 'default',
      type = 'text',
      icon,
      onClear,
      showClear,
      clearAriaLabel = 'Clear input',
      clearTitle,
      clearButtonClassName,
      clearIcon,
      rightAdornment,
      rightContainerClassName,
      containerClassName,
      containerTestId,
      iconWrapperClassName,
      overlayClassName,
      inactivePlaceholderClassName = 'placeholder:text-muted-foreground',
      value,
      placeholder,
      typewriterPlaceholder,
      ...props
    },
    ref
  ) => {
    const hasValue = value !== undefined && value !== null && String(value).length > 0;
    const isClearVisible = Boolean(onClear && (showClear ?? hasValue));
    const isSearchVariant = variant === 'search';
    const basePadding = isSearchVariant
      ? ''
      : cn('px-4 text-sm', icon && 'pl-10', isClearVisible && 'pr-10');
    const resolvedOverlayClassName =
      overlayClassName ??
      cn('text-muted-foreground', basePadding, extractSafeOverlayTypography(className));

    const clearButton = isClearVisible ? (
      <button
        type="button"
        onClick={onClear}
        title={clearTitle}
        className={cn(
          rightAdornment ? '' : 'absolute right-3 z-10',
          'p-1 rounded-md text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
          clearButtonClassName
        )}
        aria-label={clearAriaLabel}
      >
        {clearIcon ?? (
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        )}
      </button>
    ) : null;

    return (
      <div
        data-testid={containerTestId}
        className={cn('relative isolate flex items-center w-full', containerClassName)}
      >
        {icon && (
          <div
            className={cn(
              'absolute left-3.5 z-10 text-muted-foreground pointer-events-none flex items-center',
              iconWrapperClassName
            )}
          >
            {icon}
          </div>
        )}
        <TypewriterInput
          type={type}
          value={value}
          placeholder={placeholder}
          ref={ref}
          typewriter={typewriterPlaceholder}
          overlayClassName={resolvedOverlayClassName}
          inactivePlaceholderClassName={inactivePlaceholderClassName}
          className={cn(
            isSearchVariant
              ? 'w-full transition-all'
              : 'flex h-11 w-full rounded-xl border border-border bg-card text-foreground shadow-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary focus-visible:border-transparent disabled:cursor-not-allowed disabled:opacity-50',
            basePadding,
            className
          )}
          {...props}
        />
        {rightAdornment !== undefined &&
        rightAdornment !== null &&
        rightAdornment !== false ? (
          <div
            className={cn(
              'absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex items-center gap-1.5',
              rightContainerClassName
            )}
          >
            {clearButton}
            {rightAdornment}
          </div>
        ) : (
          clearButton
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
