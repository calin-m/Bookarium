'use client';

import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '@/hooks/usePerformanceTier';
import { cn } from '@/lib/utils';
import type { TypewriterPlaceholderConfig } from '@/config/views.config';

export type { TypewriterPlaceholderConfig };

export type TypewriterPhase = 'paused' | 'deleting' | 'paused_empty' | 'typing';

export interface TypewriterStepResult {
  nextPhase: TypewriterPhase;
  nextCharCount: number;
  nextTermIndex: number;
  delayMs: number;
}

const PAUSE_DISPLAY_MS = 1800;
const DELETE_CHAR_MS = 35;
const PAUSE_EMPTY_MS = 220;
const TYPE_CHAR_MS = 65;

/**
 * Pure state-machine step solver for the cycling typewriter placeholder effect.
 */
export function getTypewriterNextStep(
  phase: TypewriterPhase,
  charCount: number,
  termIndex: number,
  terms: readonly string[]
): TypewriterStepResult {
  const safeTermsLength = Math.max(1, terms.length);
  const safeIndex = termIndex % safeTermsLength;
  const activeTerm = terms[safeIndex] ?? '';

  if (phase === 'paused') {
    return {
      nextPhase: 'deleting',
      nextCharCount: charCount,
      nextTermIndex: safeIndex,
      delayMs: PAUSE_DISPLAY_MS,
    };
  }

  if (phase === 'deleting') {
    if (charCount > 1) {
      return {
        nextPhase: 'deleting',
        nextCharCount: charCount - 1,
        nextTermIndex: safeIndex,
        delayMs: DELETE_CHAR_MS,
      };
    }
    return {
      nextPhase: 'paused_empty',
      nextCharCount: 0,
      nextTermIndex: safeIndex,
      delayMs: DELETE_CHAR_MS,
    };
  }

  if (phase === 'paused_empty') {
    return {
      nextPhase: 'typing',
      nextCharCount: 0,
      nextTermIndex: (safeIndex + 1) % safeTermsLength,
      delayMs: PAUSE_EMPTY_MS,
    };
  }

  if (charCount < activeTerm.length) {
    return {
      nextPhase: 'typing',
      nextCharCount: charCount + 1,
      nextTermIndex: safeIndex,
      delayMs: TYPE_CHAR_MS,
    };
  }

  return {
    nextPhase: 'paused',
    nextCharCount: activeTerm.length,
    nextTermIndex: safeIndex,
    delayMs: TYPE_CHAR_MS,
  };
}

export interface TypewriterPlaceholderProps {
  config: TypewriterPlaceholderConfig;
  hasValue: boolean;
  className?: string;
  onActiveChange?: (isActive: boolean) => void;
  testId?: string;
}

/**
 * Overlay rendering a fixed search prefix followed by cycling typewriter suffixes
 * (type -> pause -> backspace -> next keyword) when the input is empty and reduced motion is off.
 */
export const TypewriterPlaceholder: React.FC<TypewriterPlaceholderProps> = ({
  config,
  hasValue,
  className,
  onActiveChange,
  testId,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [isDocumentVisible, setIsDocumentVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const terms = config.terms;
  const isActive = terms.length > 0 && !hasValue && !prefersReducedMotion;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      setIsDocumentVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const termsKey = `${config.prefix}|${config.compactPrefix ?? ''}|${config.suffix ?? ''}|${terms.join('\u0000')}`;
  const [prevTermsKey, setPrevTermsKey] = useState(termsKey);
  const [prevHasValue, setPrevHasValue] = useState(hasValue);
  const [termIndex, setTermIndex] = useState(0);
  const [charCount, setCharCount] = useState(() => terms[0]?.length ?? 0);
  const [phase, setPhase] = useState<TypewriterPhase>('paused');

  if (termsKey !== prevTermsKey || (prevHasValue !== hasValue && !hasValue)) {
    setPrevTermsKey(termsKey);
    setPrevHasValue(hasValue);
    setTermIndex(0);
    setCharCount(terms[0]?.length ?? 0);
    setPhase('paused');
  } else if (prevHasValue !== hasValue) {
    setPrevHasValue(hasValue);
  }

  useEffect(() => {
    onActiveChange?.(isActive);
  }, [isActive, onActiveChange]);

  useEffect(() => {
    if (!isActive || !isDocumentVisible) return;
    const step = getTypewriterNextStep(phase, charCount, termIndex, terms);
    const timer = setTimeout(() => {
      setPhase(step.nextPhase);
      setCharCount(step.nextCharCount);
      setTermIndex(step.nextTermIndex);
    }, step.delayMs);
    return () => clearTimeout(timer);
  }, [isActive, isDocumentVisible, phase, charCount, termIndex, terms]);

  if (!isActive) {
    return null;
  }

  const activeTerm = terms[termIndex % terms.length] ?? '';
  const typedWord = activeTerm.slice(0, charCount);
  const suffix = config.suffix ?? '';

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none select-none absolute inset-[1px] flex items-center overflow-hidden',
        className
      )}
    >
      <span
        data-testid={testId || 'typewriter-placeholder-text'}
        className="block min-w-0 max-w-full truncate whitespace-pre"
      >
        {config.compactPrefix ? (
          <>
            <span className="sm:hidden whitespace-pre">{config.compactPrefix}</span>
            <span className="hidden sm:inline whitespace-pre">{config.prefix}</span>
          </>
        ) : (
          config.prefix
        )}
        <span>{typedWord}</span>
        <span
          aria-hidden="true"
          className="inline-block w-[1.5px] h-[1.05em] align-[-0.12em] bg-primary/70 ml-[1px] animate-pulse motion-reduce:animate-none"
        />
        {suffix ? <span>{suffix}</span> : null}
      </span>
    </div>
  );
};

export interface TypewriterInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  typewriter?: TypewriterPlaceholderConfig;
  overlayClassName?: string;
  inactivePlaceholderClassName?: string;
  containerClassName?: string;
}

/**
 * Reusable text/search `<input>` with integrated `TypewriterPlaceholder` support.
 * Returns a plain `<input>` without extra wrapper DOM when `typewriter` is omitted.
 */
export const TypewriterInput = React.forwardRef<HTMLInputElement, TypewriterInputProps>(
  (
    {
      typewriter,
      overlayClassName,
      inactivePlaceholderClassName = 'placeholder:text-muted-foreground',
      containerClassName,
      className,
      value,
      placeholder,
      ...props
    },
    ref
  ) => {
    const [isTypewriterActive, setIsTypewriterActive] = useState(false);

    if (!typewriter || !placeholder || typewriter.terms.length === 0) {
      return (
        <input
          ref={ref}
          value={value}
          placeholder={placeholder}
          className={cn(className, inactivePlaceholderClassName)}
          {...props}
        />
      );
    }

    const hasValue = value !== undefined && value !== null && String(value).length > 0;

    return (
      <div className={cn('relative flex items-center w-full min-w-0', containerClassName)}>
        <input
          ref={ref}
          value={value}
          placeholder={placeholder}
          className={cn(
            className,
            isTypewriterActive ? 'placeholder:text-transparent' : inactivePlaceholderClassName
          )}
          {...props}
        />
        <TypewriterPlaceholder
          config={typewriter}
          hasValue={hasValue}
          onActiveChange={setIsTypewriterActive}
          className={overlayClassName}
        />
      </div>
    );
  }
);

TypewriterInput.displayName = 'TypewriterInput';
