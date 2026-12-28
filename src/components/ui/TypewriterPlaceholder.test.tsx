import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import * as perfTier from '@/hooks/usePerformanceTier';
import {
  TypewriterPlaceholder,
  TypewriterInput,
  getTypewriterNextStep,
} from './TypewriterPlaceholder';
import type { TypewriterPlaceholderConfig } from '@/config/views.config';

const TEST_CONFIG: TypewriterPlaceholderConfig = {
  prefix: 'Search 78,000+ books by ',
  compactPrefix: 'Search by ',
  terms: ['title', 'author', '#ID'],
};

describe('TypewriterPlaceholder & TypewriterInput', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers();
    vi.spyOn(perfTier, 'usePrefersReducedMotion').mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('advances state machine cleanly across paused, deleting, paused_empty, and typing phases', () => {
    expect(getTypewriterNextStep('paused', 5, 0, ['title', 'author'])).toEqual({
      nextPhase: 'deleting',
      nextCharCount: 5,
      nextTermIndex: 0,
      delayMs: 1800,
    });
    expect(getTypewriterNextStep('deleting', 2, 0, ['title', 'author'])).toEqual({
      nextPhase: 'deleting',
      nextCharCount: 1,
      nextTermIndex: 0,
      delayMs: 35,
    });
    expect(getTypewriterNextStep('deleting', 1, 0, ['title', 'author'])).toEqual({
      nextPhase: 'paused_empty',
      nextCharCount: 0,
      nextTermIndex: 0,
      delayMs: 35,
    });
    expect(getTypewriterNextStep('paused_empty', 0, 0, ['title', 'author'])).toEqual({
      nextPhase: 'typing',
      nextCharCount: 0,
      nextTermIndex: 1,
      delayMs: 220,
    });
    expect(getTypewriterNextStep('typing', 0, 1, ['title', 'author'])).toEqual({
      nextPhase: 'typing',
      nextCharCount: 1,
      nextTermIndex: 1,
      delayMs: 65,
    });
    expect(getTypewriterNextStep('typing', 6, 1, ['title', 'author'])).toEqual({
      nextPhase: 'paused',
      nextCharCount: 6,
      nextTermIndex: 1,
      delayMs: 65,
    });
  });

  it('cycles through title -> author -> #ID via timer steps and resets cleanly when value clears', () => {
    const onActiveChange = vi.fn();
    const { rerender } = render(
      <TypewriterPlaceholder
        config={TEST_CONFIG}
        hasValue={false}
        onActiveChange={onActiveChange}
      />
    );

    const textEl = screen.getByTestId('typewriter-placeholder-text');
    expect(textEl).toHaveClass('block', 'truncate', 'whitespace-pre');
    expect(textEl.textContent).toContain('Search 78,000+ books by title');
    expect(textEl.textContent).toContain('Search by ');
    expect(onActiveChange).toHaveBeenLastCalledWith(true);

    // Pause -> delete all 5 characters of "title"
    act(() => {
      vi.advanceTimersByTime(1800);
    });
    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(35);
      });
    }
    expect(screen.getByTestId('typewriter-placeholder-text').textContent).not.toContain('title');

    // Empty pause -> advance to "author" and type full word
    act(() => {
      vi.advanceTimersByTime(220);
    });
    for (let i = 0; i < 6; i++) {
      act(() => {
        vi.advanceTimersByTime(65);
      });
    }
    expect(screen.getByTestId('typewriter-placeholder-text').textContent).toContain('author');

    // Advance through author -> "#ID"
    act(() => {
      vi.advanceTimersByTime(65); // transition typing -> paused
    });
    act(() => {
      vi.advanceTimersByTime(1800); // transition paused -> deleting
    });
    for (let i = 0; i < 6; i++) {
      act(() => {
        vi.advanceTimersByTime(35);
      });
    }
    act(() => {
      vi.advanceTimersByTime(220);
    });
    for (let i = 0; i < 3; i++) {
      act(() => {
        vi.advanceTimersByTime(65);
      });
    }
    expect(screen.getByTestId('typewriter-placeholder-text').textContent).toContain('#ID');

    // Typing disables overlay immediately; clearing resets back to first term
    rerender(
      <TypewriterPlaceholder
        config={TEST_CONFIG}
        hasValue={true}
        onActiveChange={onActiveChange}
      />
    );
    expect(screen.queryByTestId('typewriter-placeholder-text')).not.toBeInTheDocument();
    expect(onActiveChange).toHaveBeenLastCalledWith(false);

    rerender(
      <TypewriterPlaceholder
        config={TEST_CONFIG}
        hasValue={false}
        onActiveChange={onActiveChange}
      />
    );
    expect(screen.getByTestId('typewriter-placeholder-text').textContent).toContain('title');
  });

  it('renders plain passthrough <input> without wrapper DOM when typewriter is omitted', () => {
    const ref = React.createRef<HTMLInputElement>();
    const { container } = render(
      <TypewriterInput
        ref={ref}
        placeholder="Plain input"
        value=""
        onChange={() => {}}
      />
    );

    const input = screen.getByPlaceholderText('Plain input');
    expect(container.firstChild).toBe(input);
    expect(ref.current).toBe(input);
    expect(input).toHaveClass('placeholder:text-muted-foreground');
    expect(screen.queryByTestId('typewriter-placeholder-text')).not.toBeInTheDocument();
  });

  it('TypewriterInput toggles placeholder transparency cleanly when animating and stops when user types', () => {
    const handleChange = vi.fn();
    const { rerender } = render(
      <TypewriterInput
        placeholder="Search books..."
        typewriter={TEST_CONFIG}
        value=""
        onChange={handleChange}
        className="w-full"
      />
    );

    const input = screen.getByPlaceholderText('Search books...');
    expect(input).toHaveClass('placeholder:text-transparent');
    expect(screen.getByTestId('typewriter-placeholder-text')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '#1342' } });
    expect(handleChange).toHaveBeenCalled();

    rerender(
      <TypewriterInput
        placeholder="Search books..."
        typewriter={TEST_CONFIG}
        value="#1342"
        onChange={handleChange}
        className="w-full"
      />
    );
    expect(input).not.toHaveClass('placeholder:text-transparent');
    expect(screen.queryByTestId('typewriter-placeholder-text')).not.toBeInTheDocument();
  });

  it('stays inactive under prefers-reduced-motion', () => {
    vi.spyOn(perfTier, 'usePrefersReducedMotion').mockReturnValue(true);

    render(
      <TypewriterInput
        placeholder="Search books..."
        typewriter={TEST_CONFIG}
        value=""
        onChange={() => {}}
      />
    );

    const input = screen.getByPlaceholderText('Search books...');
    expect(input).toHaveClass('placeholder:text-muted-foreground');
    expect(screen.queryByTestId('typewriter-placeholder-text')).not.toBeInTheDocument();
  });

  it('pauses cycling timers while document.visibilityState is hidden', () => {
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });

    try {
      render(<TypewriterPlaceholder config={TEST_CONFIG} hasValue={false} />);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByTestId('typewriter-placeholder-text').textContent).toContain('title');
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete (document as unknown as Record<string, unknown>).visibilityState;
      }
    }
  });
});
