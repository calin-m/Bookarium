import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ReaderControls } from './ReaderControls';

describe('ReaderControls', () => {
  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    fontSize: 18,
    onFontSizeChange: vi.fn(),
    lineHeight: 1.75,
    onLineHeightChange: vi.fn(),
    fontFamily: 'serif' as const,
    onFontFamilyChange: vi.fn(),
    theme: 'light' as const,
    onThemeChange: vi.fn(),
    readingMode: 'paginated' as const,
    onReadingModeChange: vi.fn(),
    columnWidth: 'normal' as const,
    onColumnWidthChange: vi.fn(),
  };

  it('renders theme and font selection buttons', () => {
    render(<ReaderControls {...defaultProps} />);

    expect(screen.getByText('Typography & Reading Mode')).toBeInTheDocument();
    expect(screen.getByText('Light')).toBeInTheDocument();
    expect(screen.getByText('Sepia')).toBeInTheDocument();
    expect(screen.getByText('Dark')).toBeInTheDocument();
    expect(screen.getByLabelText('Font family serif')).toBeInTheDocument();
    expect(screen.getByLabelText('Font family sans')).toBeInTheDocument();
    expect(screen.getByLabelText('Font family mono')).toBeInTheDocument();
  });

  it('renders correctly under sepia and dark themes', () => {
    const { rerender } = render(<ReaderControls {...defaultProps} theme="sepia" />);
    expect(screen.getByRole('dialog', { name: 'Reading Controls' })).toHaveClass('bg-[#332219]');

    rerender(<ReaderControls {...defaultProps} theme="dark" />);
    expect(screen.getByRole('dialog', { name: 'Reading Controls' })).toHaveClass('bg-[#161b26]');
  });

  it('triggers onThemeChange and onFontFamilyChange', () => {
    const onThemeChange = vi.fn();
    const onFontFamilyChange = vi.fn();

    render(
      <ReaderControls
        {...defaultProps}
        onThemeChange={onThemeChange}
        onFontFamilyChange={onFontFamilyChange}
      />
    );

    fireEvent.click(screen.getByText('Sepia'));
    expect(onThemeChange).toHaveBeenCalledWith('sepia');

    fireEvent.click(screen.getByText('Light'));
    expect(onThemeChange).toHaveBeenCalledWith('light');

    fireEvent.click(screen.getByText('Dark'));
    expect(onThemeChange).toHaveBeenCalledWith('dark');

    fireEvent.click(screen.getByText('Mono'));
    expect(onFontFamilyChange).toHaveBeenCalledWith('mono');
  });

  it('triggers onReadingModeChange and onColumnWidthChange', () => {
    const onReadingModeChange = vi.fn();
    const onColumnWidthChange = vi.fn();

    render(
      <ReaderControls
        {...defaultProps}
        onReadingModeChange={onReadingModeChange}
        onColumnWidthChange={onColumnWidthChange}
      />
    );

    fireEvent.click(screen.getByText('Scroll'));
    expect(onReadingModeChange).toHaveBeenCalledWith('scroll');

    fireEvent.click(screen.getByText('Page'));
    expect(onReadingModeChange).toHaveBeenCalledWith('paginated');

    fireEvent.click(screen.getByText('Narrow'));
    expect(onColumnWidthChange).toHaveBeenCalledWith('narrow');
  });

  it('handles font size and line height slider changes with proper aria attributes', () => {
    const onFontSizeChange = vi.fn();
    const onLineHeightChange = vi.fn();

    render(
      <ReaderControls
        {...defaultProps}
        onFontSizeChange={onFontSizeChange}
        onLineHeightChange={onLineHeightChange}
      />
    );

    const fontSlider = screen.getByLabelText('Font size in pixels');
    fireEvent.change(fontSlider, { target: { value: '22' } });
    expect(onFontSizeChange).toHaveBeenCalledWith(22);

    const lineSlider = screen.getByLabelText('Line height spacing');
    fireEvent.change(lineSlider, { target: { value: '2.0' } });
    expect(onLineHeightChange).toHaveBeenCalledWith(2.0);

    // Test quick preset buttons
    fireEvent.click(screen.getByText('22px'));
    expect(onFontSizeChange).toHaveBeenCalledWith(22);

    fireEvent.click(screen.getByText('1.4'));
    expect(onLineHeightChange).toHaveBeenCalledWith(1.4);
  });

  it('handles page brightness slider and preset buttons (50%, 75%, 100%)', () => {
    const onBrightnessChange = vi.fn();
    render(
      <ReaderControls
        {...defaultProps}
        brightness={85}
        onBrightnessChange={onBrightnessChange}
      />
    );

    expect(screen.getByTestId('reader-brightness-value')).toHaveTextContent('85%');

    const brightnessSlider = screen.getByLabelText('Page brightness percentage');
    fireEvent.change(brightnessSlider, { target: { value: '60' } });
    expect(onBrightnessChange).toHaveBeenCalledWith(60);

    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    expect(onBrightnessChange).toHaveBeenCalledWith(50);

    fireEvent.click(screen.getByRole('button', { name: '75%' }));
    expect(onBrightnessChange).toHaveBeenCalledWith(75);

    fireEvent.click(screen.getByRole('button', { name: '100%' }));
    expect(onBrightnessChange).toHaveBeenCalledWith(100);
  });

  it('renders default 100% brightness and handles slider changes when onBrightnessChange is omitted', () => {
    render(<ReaderControls {...defaultProps} />);
    expect(screen.getByTestId('reader-brightness-value')).toHaveTextContent('100%');

    const brightnessSlider = screen.getByLabelText('Page brightness percentage');
    expect(() => {
      fireEvent.change(brightnessSlider, { target: { value: '70' } });
    }).not.toThrow();
  });

  it('closes controls on Escape key press', () => {
    const onClose = vi.fn();
    render(<ReaderControls {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(<ReaderControls {...defaultProps} isOpen={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders My Default and Factory Reset footer buttons and triggers callbacks', () => {
    const onRevertToCustomDefaults = vi.fn();
    const onResetToFactoryDefaults = vi.fn();

    render(
      <ReaderControls
        {...defaultProps}
        hasCustomDefaults={true}
        isAtCustomDefaults={false}
        isAtFactoryDefaults={false}
        onRevertToCustomDefaults={onRevertToCustomDefaults}
        onResetToFactoryDefaults={onResetToFactoryDefaults}
      />
    );

    const revertBtn = screen.getByTestId('reader-revert-custom-defaults-btn');
    const factoryBtn = screen.getByTestId('reader-reset-factory-defaults-btn');

    fireEvent.click(revertBtn);
    expect(onRevertToCustomDefaults).toHaveBeenCalledTimes(1);

    fireEvent.click(factoryBtn);
    expect(onResetToFactoryDefaults).toHaveBeenCalledTimes(1);
  });

  it('renders Exit Bookmark Prompt toggle and calls onExitBookmarkReminderChange', () => {
    const onExitBookmarkReminderChange = vi.fn();

    render(
      <ReaderControls
        {...defaultProps}
        exitBookmarkReminderEnabled={true}
        onExitBookmarkReminderChange={onExitBookmarkReminderChange}
      />
    );

    expect(screen.getByText('Exit Bookmark Prompt')).toBeInTheDocument();
    const toggle = screen.getByTestId('reader-toggle-exit-bookmark-prompt');
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(toggle);
    expect(onExitBookmarkReminderChange).toHaveBeenCalledWith(false);
  });

  it('renders Page Turn options (3D Flip, Fade, Off), invokes onPageTransitionChange, and shows scroll hint', () => {
    const onPageTransitionChange = vi.fn();

    render(
      <ReaderControls
        {...defaultProps}
        readingMode="scroll"
        pageTransition="3d"
        onPageTransitionChange={onPageTransitionChange}
      />
    );

    expect(screen.getByText('Page Turn')).toBeInTheDocument();
    expect(screen.getByText('Paged mode')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Fade' }));
    expect(onPageTransitionChange).toHaveBeenCalledWith('fade');

    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(onPageTransitionChange).toHaveBeenCalledWith('off');

    fireEvent.click(screen.getByRole('button', { name: '3D Flip' }));
    expect(onPageTransitionChange).toHaveBeenCalledWith('3d');

    // Keeps ReaderDrawerShell root non-scrollable so title + close button remain pinned above scrollable settings body
    const controlsRegion = screen.getByRole('dialog', { name: 'Reading Controls' });
    expect(controlsRegion).not.toHaveClass('overflow-y-auto');
  });

  it('shows Fade on illustrated editions hint when isRichMode and pageTransition is 3d in paginated mode', () => {
    render(
      <ReaderControls
        {...defaultProps}
        readingMode="paginated"
        isRichMode={true}
        pageTransition="3d"
        onPageTransitionChange={vi.fn()}
      />
    );
    expect(screen.getByText('Fade on illustrated editions')).toBeInTheDocument();
  });

  it('renders Page Layout control (Single | 2-Page), viewport/scroll hints, and Fade in 2-page spread caption', () => {
    const onPageLayoutChange = vi.fn();
    const { rerender } = render(
      <ReaderControls
        {...defaultProps}
        readingMode="paginated"
        pageLayout="single"
        isSpreadViewport={false}
        isSpreadActive={false}
        pageTransition="3d"
        onPageLayoutChange={onPageLayoutChange}
        onPageTransitionChange={vi.fn()}
      />
    );

    expect(screen.getByText('Page Layout')).toBeInTheDocument();
    expect(screen.getByText(/Active on screens >= 1024px/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2-Page' }));
    expect(onPageLayoutChange).toHaveBeenCalledWith('spread');

    rerender(
      <ReaderControls
        {...defaultProps}
        readingMode="paginated"
        pageLayout="spread"
        isSpreadViewport={true}
        isSpreadActive={true}
        pageTransition="3d"
        onPageLayoutChange={onPageLayoutChange}
        onPageTransitionChange={vi.fn()}
      />
    );
    expect(screen.getByText('Fade in 2-page spread')).toBeInTheDocument();
  });
});
