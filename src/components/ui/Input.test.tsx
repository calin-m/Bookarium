import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import * as perfTier from '@/hooks/usePerformanceTier';
import { Input } from './Input';
import { HIGHLIGHT_BIO_SEARCH_TYPEWRITER } from '@/config/views.config';

describe('Input component', () => {
  it('should render input and handle text changes', () => {
    const handleChange = vi.fn();
    render(<Input placeholder="Search books..." onChange={handleChange} />);

    const input = screen.getByPlaceholderText('Search books...');
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Frankenstein' } });
    expect(handleChange).toHaveBeenCalled();
  });

  it('should render clear button when onClear is provided and value is not empty', () => {
    const handleClear = vi.fn();
    render(<Input value="Plato" onChange={() => {}} onClear={handleClear} />);

    const clearButton = screen.getByLabelText('Clear input');
    expect(clearButton).toBeInTheDocument();

    fireEvent.click(clearButton);
    expect(handleClear).toHaveBeenCalledTimes(1);
  });

  it('supports opt-in typewriterPlaceholder alongside empty and filled states', () => {
    const { rerender } = render(
      <Input
        value=""
        onChange={() => {}}
        placeholder="Search highlights by quote, title, author, note, or #ID..."
        typewriterPlaceholder={HIGHLIGHT_BIO_SEARCH_TYPEWRITER}
      />
    );

    const input = screen.getByPlaceholderText(
      'Search highlights by quote, title, author, note, or #ID...'
    );
    expect(input).toBeInTheDocument();

    rerender(
      <Input
        value="#1342"
        onChange={() => {}}
        onClear={() => {}}
        placeholder="Search highlights by quote, title, author, note, or #ID..."
        typewriterPlaceholder={HIGHLIGHT_BIO_SEARCH_TYPEWRITER}
      />
    );
    expect(screen.getByLabelText('Clear input')).toBeInTheDocument();
  });

  it('isolates typewriter overlay classes from background/border bleed and supports compact search props', () => {
    const spy = vi.spyOn(perfTier, 'usePrefersReducedMotion').mockReturnValue(false);
    try {
      const { rerender } = render(
        <Input
          variant="search"
          value=""
          showClear={false}
          onChange={() => {}}
          onClear={vi.fn()}
          clearAriaLabel="Clear search query"
          containerTestId="search-bar-container"
          containerClassName="mb-3"
          className="h-9 pl-9 pr-8 text-xs font-mono bg-background/50 border-stone-200 rounded-lg"
          overlayClassName="pl-9 pr-8 text-xs font-mono text-muted-foreground"
          rightAdornment={<span data-testid="search-count-pill">3 / 10</span>}
          placeholder="Search phrase..."
          typewriterPlaceholder={HIGHLIGHT_BIO_SEARCH_TYPEWRITER}
        />
      );

      const container = screen.getByTestId('search-bar-container');
      expect(container).toHaveClass('isolate', 'mb-3');
      expect(screen.getByTestId('search-count-pill')).toHaveTextContent('3 / 10');
      expect(screen.queryByLabelText('Clear search query')).not.toBeInTheDocument();

      const input = screen.getByPlaceholderText('Search phrase...');
      expect(input).toHaveClass('h-9', 'bg-background/50');
      expect(input).not.toHaveClass('h-11', 'bg-card');

      const overlayWrapper = screen.getByTestId('typewriter-placeholder-text').parentElement;
      expect(overlayWrapper).toHaveClass('pl-9', 'text-xs', 'font-mono');
      expect(overlayWrapper).not.toHaveClass('bg-background/50', 'border-stone-200', 'h-9');

      // Whitespace value honors explicit showClear={false} while hiding typewriter overlay
      rerender(
        <Input
          variant="search"
          value="   "
          showClear={false}
          onChange={() => {}}
          onClear={vi.fn()}
          clearAriaLabel="Clear search query"
          placeholder="Search phrase..."
          typewriterPlaceholder={HIGHLIGHT_BIO_SEARCH_TYPEWRITER}
        />
      );
      expect(screen.queryByLabelText('Clear search query')).not.toBeInTheDocument();
      expect(screen.queryByTestId('typewriter-placeholder-text')).not.toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  it('strips opaque background classes from implicit typewriter overlays when overlayClassName is omitted', () => {
    const spy = vi.spyOn(perfTier, 'usePrefersReducedMotion').mockReturnValue(false);
    try {
      render(
        <Input
          value=""
          onChange={() => {}}
          className="text-sm font-mono bg-muted border-primary"
          placeholder="Search highlights..."
          typewriterPlaceholder={HIGHLIGHT_BIO_SEARCH_TYPEWRITER}
        />
      );

      const overlayWrapper = screen.getByTestId('typewriter-placeholder-text').parentElement;
      expect(overlayWrapper).toHaveClass('text-sm', 'font-mono');
      expect(overlayWrapper).not.toHaveClass('bg-muted', 'border-primary');
    } finally {
      spy.mockRestore();
    }
  });
});

