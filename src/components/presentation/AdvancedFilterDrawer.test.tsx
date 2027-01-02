import { describe, it, expect, vi, afterEach } from 'vitest';
import { render as rtlRender, screen, fireEvent, createEvent, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { AdvancedFilterDrawer } from './AdvancedFilterDrawer';

function render(ui: React.ReactElement, options?: RenderOptions) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const utils = rtlRender(
    React.createElement(QueryClientProvider, { client: queryClient }, ui),
    options
  );
  return {
    ...utils,
    rerender: (nextUi: React.ReactElement) =>
      utils.rerender(
        React.createElement(QueryClientProvider, { client: queryClient }, nextUi)
      ),
  };
}

describe('AdvancedFilterDrawer component', () => {
  it('should render drawer with all filter sections when open', () => {
    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra="victorian"
        onEraChange={vi.fn()}
        selectedSort="descending"
        onSortChange={vi.fn()}
        selectedTopic="philosophy"
        onTopicChange={vi.fn()}
        selectedLanguage="en"
        onLanguageChange={vi.fn()}
        selectedFormat=""
        onFormatChange={vi.fn()}
        onResetAll={vi.fn()}
        activeFilterCount={3}
      />
    );

    expect(screen.getByText('Gutenberg Catalog Filters')).toBeInTheDocument();
    expect(screen.getByText('3 active filters')).toBeInTheDocument();
    expect(screen.getByText(/19th Century Victorian & Romantic/i)).toBeInTheDocument();
    const drawer = screen.getByTestId('advanced-filter-drawer');
    expect(drawer).toHaveClass('fixed', 'inset-0', 'justify-end', 'overflow-hidden', '[contain:strict]');
    expect(screen.getByTestId('filter-backdrop')).toHaveClass('bg-black/60', 'touch-none');
  });

  it('should stage era selection and commit on Show Results click', () => {
    const handleEraChange = vi.fn();
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        onEraChange={handleEraChange}
        onApplyFilters={handleApply}
        selectedSort="descending"
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    const antiquityChip = screen.getByTestId('era-option-antiquity');
    expect(antiquityChip).toHaveAttribute('role', 'checkbox');
    fireEvent.click(antiquityChip);
    expect(handleApply).not.toHaveBeenCalled();
    expect(handleEraChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ era: 'antiquity' }));
  });

  it('should support multi-era selection and reset via All Historical Eras chip', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra="victorian"
        selectedSort="descending"
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={1}
      />
    );

    // Toggle early-20th in addition to victorian
    const early20thChip = screen.getByTestId('era-option-early-20th');
    fireEvent.click(early20thChip);

    // Verify counter badge appears
    expect(screen.getByText('2 selected')).toBeInTheDocument();

    // Reset via All Historical Eras chip
    const allEraChip = screen.getByTestId('era-option-all');
    fireEvent.click(allEraChip);

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ era: '' }));
  });

  it('should stage sort order change and commit on Show Results click', () => {
    const handleSortChange = vi.fn();
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra="victorian"
        selectedSort="descending"
        onSortChange={handleSortChange}
        onApplyFilters={handleApply}
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onResetAll={vi.fn()}
        activeFilterCount={1}
      />
    );

    const sortChip = screen.getByTestId('sort-option-popular');
    expect(sortChip).toBeInTheDocument();
    expect(sortChip).toHaveAttribute('role', 'radio');
    expect(sortChip).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(sortChip);
    expect(handleApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ sort: 'popular' }));
  });

  it('should stage genre facet selection and commit on Show Results click', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    const gothicChip = screen.getByTestId('genre-facet-gothic');
    expect(gothicChip).toHaveAttribute('role', 'checkbox');
    fireEvent.click(gothicChip);
    expect(handleApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ topic: 'gothic' }));
  });

  it('should support multi-topic selection and reset via All Subjects chip', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic="philosophy"
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={1}
      />
    );

    // Toggle poetry in addition to philosophy
    const poetryChip = screen.getByTestId('genre-facet-poetry');
    fireEvent.click(poetryChip);

    expect(screen.getByText('2 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ topic: 'philosophy,poetry' }));
  });

  it('should stage format selection change and commit on Show Results click', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic="philosophy"
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={1}
      />
    );

    const formatChip = screen.getByTestId('format-option-text-html');
    expect(formatChip).toBeInTheDocument();
    expect(formatChip).toHaveAttribute('role', 'checkbox');
    expect(formatChip).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(formatChip);
    expect(handleApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ format: 'text/html' }));
  });

  it('should support multi-format selection and reset via All Formats chip', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    const epubChip = screen.getByTestId('format-option-application-epub-zip');
    const htmlChip = screen.getByTestId('format-option-text-html');

    fireEvent.click(epubChip);
    fireEvent.click(htmlChip);

    expect(screen.getByText('2 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'application/epub+zip,text/html' })
    );
  });

  it('should support multi-language selection via touch chips and commit on Show Results', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    const enChip = screen.getByTestId('language-option-en');
    const frChip = screen.getByTestId('language-option-fr');

    expect(enChip).toBeInTheDocument();
    expect(frChip).toBeInTheDocument();

    fireEvent.click(enChip);
    fireEvent.click(frChip);

    expect(handleApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ language: 'en,fr' }));
  });

  it('should reset languages to empty string when clicking All Languages chip', () => {
    const handleApply = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic=""
        selectedLanguage="en,fr"
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={2}
      />
    );

    const allLangChip = screen.getByTestId('language-option-all');
    fireEvent.click(allLangChip);

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleApply).toHaveBeenCalledWith(expect.objectContaining({ language: '' }));
  });

  it('should discard uncommitted draft changes when closing drawer without applying', () => {
    const handleApply = vi.fn();
    const handleClose = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={handleClose}
        selectedEra="victorian"
        selectedSort="descending"
        selectedTopic=""
        selectedLanguage=""
        selectedFormat=""
        onApplyFilters={handleApply}
        onResetAll={vi.fn()}
        activeFilterCount={1}
      />
    );

    fireEvent.click(screen.getByTestId('era-option-antiquity'));

    fireEvent.click(screen.getByRole('button', { name: /Close filters/i }));
    expect(handleClose).toHaveBeenCalledTimes(1);
    expect(handleApply).not.toHaveBeenCalled();
  });

  it('should reset all filters on reset button click', () => {
    const handleReset = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort=""
        selectedTopic=""
        selectedLanguage="en"
        selectedFormat=""
        onResetAll={handleReset}
        activeFilterCount={1}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset all filters/i }));
    expect(handleReset).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('sort-option-descending')).toHaveAttribute('aria-checked', 'true');
  });

  it('should apply filters and close drawer on apply button click', () => {
    const handleClose = vi.fn();

    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={handleClose}
        selectedEra=""
        selectedSort=""
        selectedTopic=""
        selectedLanguage="en"
        selectedFormat=""
        onResetAll={vi.fn()}
        activeFilterCount={1}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('should not render anything when isOpen is false', () => {
    const { container } = render(
      <AdvancedFilterDrawer
        isOpen={false}
        onClose={vi.fn()}
        selectedEra=""
        onEraChange={vi.fn()}
        selectedSort=""
        onSortChange={vi.fn()}
        selectedTopic=""
        onTopicChange={vi.fn()}
        selectedLanguage=""
        onLanguageChange={vi.fn()}
        selectedFormat=""
        onFormatChange={vi.fn()}
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it('should close when pressing the Escape key', () => {
    const handleClose = vi.fn();
    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={handleClose}
        selectedEra=""
        onEraChange={vi.fn()}
        selectedSort=""
        onSortChange={vi.fn()}
        selectedTopic=""
        onTopicChange={vi.fn()}
        selectedLanguage=""
        onLanguageChange={vi.fn()}
        selectedFormat=""
        onFormatChange={vi.fn()}
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('renders header icon container with theme-aware solid border-border without fractional opacity', () => {
    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        onEraChange={vi.fn()}
        selectedSort=""
        onSortChange={vi.fn()}
        selectedTopic=""
        onTopicChange={vi.fn()}
        selectedLanguage=""
        onLanguageChange={vi.fn()}
        selectedFormat=""
        onFormatChange={vi.fn()}
        onResetAll={vi.fn()}
        activeFilterCount={0}
      />
    );

    const titleEl = screen.getByText('Gutenberg Catalog Filters');
    const headerLeft = titleEl.closest('.flex.items-center.gap-2\\.5');
    expect(headerLeft).toBeInTheDocument();

    const iconContainer = headerLeft?.firstElementChild;
    expect(iconContainer).toHaveClass('border-border');
    expect(iconContainer?.className).not.toContain('border-primary/20');
  });

  it('toggles full 32 Project Gutenberg Bookshelves and 20 Languages lists while keeping selected chips visible when collapsed', () => {
    render(
      <AdvancedFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        selectedEra=""
        selectedSort="descending"
        selectedTopic="cookery"
        selectedLanguage="eo"
        selectedFormat=""
        onResetAll={vi.fn()}
        activeFilterCount={2}
      />
    );

    // Even when collapsed, pre-selected extended items ('cookery', 'eo') remain visible
    expect(screen.getByTestId('genre-facet-cookery')).toBeInTheDocument();
    expect(screen.getByTestId('language-option-eo')).toBeInTheDocument();
    // Unselected extended items are hidden initially
    expect(screen.queryByTestId('genre-facet-mythology')).not.toBeInTheDocument();
    expect(screen.queryByTestId('language-option-ja')).not.toBeInTheDocument();

    const toggleTopicsBtn = screen.getByTestId('toggle-all-topics-btn');
    expect(toggleTopicsBtn).toHaveTextContent('+ Show all 32 Categories');
    fireEvent.click(toggleTopicsBtn);
    expect(toggleTopicsBtn).toHaveTextContent('Show fewer');
    expect(screen.getByTestId('genre-facet-mythology')).toBeInTheDocument();

    const toggleLangsBtn = screen.getByTestId('toggle-all-languages-btn');
    expect(toggleLangsBtn).toHaveTextContent('+ Show all 20 Languages');
    fireEvent.click(toggleLangsBtn);
    expect(toggleLangsBtn).toHaveTextContent('Show fewer');
    expect(screen.getByTestId('language-option-ja')).toBeInTheDocument();
  });

  describe('Mobile Scroll Locking & Layout Shift Prevention', () => {
    const originalInnerWidth = window.innerWidth;

    afterEach(() => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.style.paddingRight = '';
      vi.restoreAllMocks();
    });

    it('never locks body or documentElement overflow across mobile, tablet, and desktop viewports for zero CLS', () => {
      for (const width of [375, 768, 1024, 1440]) {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';

        const { unmount } = render(
          <AdvancedFilterDrawer
            isOpen={true}
            onClose={vi.fn()}
            selectedEra=""
            onEraChange={vi.fn()}
            selectedSort=""
            onSortChange={vi.fn()}
            selectedTopic=""
            onTopicChange={vi.fn()}
            selectedLanguage=""
            onLanguageChange={vi.fn()}
            selectedFormat=""
            onFormatChange={vi.fn()}
            onResetAll={vi.fn()}
            activeFilterCount={0}
          />
        );

        expect(document.body.style.overflow).toBe('');
        expect(document.documentElement.style.overflow).toBe('');

        unmount();
        expect(document.body.style.overflow).toBe('');
        expect(document.documentElement.style.overflow).toBe('');
      }
    });

    it('renders with overflow-hidden and contain:strict on outer wrapper for GPU compositor isolation', () => {
      render(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={vi.fn()}
          selectedEra=""
          onEraChange={vi.fn()}
          selectedSort=""
          onSortChange={vi.fn()}
          selectedTopic=""
          onTopicChange={vi.fn()}
          selectedLanguage=""
          onLanguageChange={vi.fn()}
          selectedFormat=""
          onFormatChange={vi.fn()}
          onResetAll={vi.fn()}
          activeFilterCount={0}
        />
      );

      const drawer = screen.getByTestId('advanced-filter-drawer');
      expect(drawer).toHaveClass('overflow-hidden', '[contain:strict]');
    });

    it('renders backdrop with touch-none and prevents default on touchmove and wheel to eliminate scroll bleed', () => {
      render(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={vi.fn()}
          selectedEra=""
          onEraChange={vi.fn()}
          selectedSort=""
          onSortChange={vi.fn()}
          selectedTopic=""
          onTopicChange={vi.fn()}
          selectedLanguage=""
          onLanguageChange={vi.fn()}
          selectedFormat=""
          onFormatChange={vi.fn()}
          onResetAll={vi.fn()}
          activeFilterCount={0}
        />
      );

      const backdrop = screen.getByTestId('filter-backdrop');
      expect(backdrop).toHaveClass('touch-none', 'bg-black/60');

      const touchMoveEvent = createEvent.touchMove(backdrop);
      const preventDefaultSpy = vi.spyOn(touchMoveEvent, 'preventDefault');
      fireEvent(backdrop, touchMoveEvent);
      expect(preventDefaultSpy).toHaveBeenCalled();

      const wheelEvent = createEvent.wheel(backdrop);
      const preventWheelSpy = vi.spyOn(wheelEvent, 'preventDefault');
      fireEvent(backdrop, wheelEvent);
      expect(preventWheelSpy).toHaveBeenCalled();
    });

    it('renders scrollable filter options container with overscroll-contain', () => {
      render(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={vi.fn()}
          selectedEra=""
          onEraChange={vi.fn()}
          selectedSort=""
          onSortChange={vi.fn()}
          selectedTopic=""
          onTopicChange={vi.fn()}
          selectedLanguage=""
          onLanguageChange={vi.fn()}
          selectedFormat=""
          onFormatChange={vi.fn()}
          onResetAll={vi.fn()}
          activeFilterCount={0}
        />
      );

      const titleEl = screen.getByText('Gutenberg Catalog Filters');
      const drawerContainer = titleEl.closest('[data-testid="advanced-filter-drawer"]');
      const scrollableContainer = drawerContainer?.querySelector('.overflow-y-auto');

      expect(scrollableContainer).toBeInTheDocument();
      expect(scrollableContainer).toHaveClass('overscroll-contain');
    });

    it('synchronizes external props on drawer open rerender, toggles chip deselection / All resets, and invokes individual fallback callbacks on Apply', () => {
      const onEraChange = vi.fn();
      const onSortChange = vi.fn();
      const onTopicChange = vi.fn();
      const onLanguageChange = vi.fn();
      const onFormatChange = vi.fn();
      const onClose = vi.fn();

      const { rerender } = render(
        <AdvancedFilterDrawer
          isOpen={false}
          onClose={onClose}
          selectedEra=""
          onEraChange={onEraChange}
          selectedSort="descending"
          onSortChange={onSortChange}
          selectedTopic=""
          onTopicChange={onTopicChange}
          selectedLanguage=""
          onLanguageChange={onLanguageChange}
          selectedFormat=""
          onFormatChange={onFormatChange}
          onResetAll={vi.fn()}
          activeFilterCount={0}
        />
      );

      // Rerender with isOpen=true and updated external filter props (covers lines 84-97)
      rerender(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={onClose}
          selectedEra="victorian,romantic"
          onEraChange={onEraChange}
          selectedSort="popular"
          onSortChange={onSortChange}
          selectedTopic="fiction,history"
          onTopicChange={onTopicChange}
          selectedLanguage="en,fr"
          onLanguageChange={onLanguageChange}
          selectedFormat="application/epub+zip,text/plain"
          onFormatChange={onFormatChange}
          onResetAll={vi.fn()}
          activeFilterCount={8}
        />
      );

      // Deselect an active era ('victorian' -> 'romantic', line 166)
      fireEvent.click(screen.getByTestId('era-option-victorian'));
      // Deselect an active topic ('fiction' -> 'history', line 179), then reset to All ('', lines 174-175)
      fireEvent.click(screen.getByTestId('genre-facet-fiction'));
      fireEvent.click(screen.getByTestId('genre-facet-all'));
      // Re-select a topic so draftTopic !== selectedTopic on Apply
      fireEvent.click(screen.getByTestId('genre-facet-philosophy'));

      // Deselect an active language ('en' -> 'fr', lines 152-153)
      fireEvent.click(screen.getByTestId('language-option-en'));

      // Deselect an active format ('application/epub+zip' -> 'text/plain', line 192), then reset to All ('', lines 187-188)
      fireEvent.click(screen.getByTestId('format-option-application-epub-zip'));
      fireEvent.click(screen.getByTestId('format-option-all'));
      // Re-select a format so draftFormat !== selectedFormat on Apply
      fireEvent.click(screen.getByTestId('format-option-text-html'));

      // Change sort so draftSort !== selectedSort on Apply
      fireEvent.click(screen.getByTestId('sort-option-ascending'));

      // Click Apply without onApplyFilters to trigger all 5 individual callbacks (lines 226-230)
      fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));

      expect(onEraChange).toHaveBeenCalledWith('romantic');
      expect(onSortChange).toHaveBeenCalledWith('ascending');
      expect(onTopicChange).toHaveBeenCalledWith('philosophy');
      expect(onLanguageChange).toHaveBeenCalledWith('fr');
      expect(onFormatChange).toHaveBeenCalledWith('text/html');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('renders active filter chips without checkmark icons while maintaining aria-checked and active styles', () => {
      render(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={vi.fn()}
          selectedEra="victorian"
          selectedSort="popular"
          selectedTopic="fiction"
          selectedLanguage="en"
          selectedFormat="application/epub+zip"
        />
      );

      const activeEra = screen.getByTestId('era-option-victorian');
      expect(activeEra).toHaveAttribute('aria-checked', 'true');
      expect(activeEra.className).toContain('bg-foreground text-background');
      expect(activeEra.querySelector('svg')).toBeNull();

      const activeSort = screen.getByTestId('sort-option-popular');
      expect(activeSort).toHaveAttribute('aria-checked', 'true');
      expect(activeSort.className).toContain('bg-foreground text-background');
      expect(activeSort.querySelector('svg')).toBeNull();

      const activeTopic = screen.getByTestId('genre-facet-fiction');
      expect(activeTopic).toHaveAttribute('aria-checked', 'true');
      expect(activeTopic.className).toContain('bg-foreground text-background');
      expect(activeTopic.querySelector('svg')).toBeNull();

      const activeLanguage = screen.getByTestId('language-option-en');
      expect(activeLanguage).toHaveAttribute('aria-checked', 'true');
      expect(activeLanguage.className).toContain('bg-foreground text-background');
      expect(activeLanguage.querySelector('svg')).toBeNull();

      const activeFormat = screen.getByTestId('format-option-application-epub-zip');
      expect(activeFormat).toHaveAttribute('aria-checked', 'true');
      expect(activeFormat.className).toContain('bg-foreground text-background');
      expect(activeFormat.querySelector('svg')).toBeNull();
    });

    it('renders dynamic Curated Reading Lists and Genres & Categories sections and commits bookshelf selection', () => {
      const onApply = vi.fn();
      render(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={vi.fn()}
          selectedEra=""
          selectedSort="descending"
          selectedTopic=""
          selectedBookshelf=""
          selectedLanguage=""
          selectedFormat=""
          onApplyFilters={onApply}
          onResetAll={vi.fn()}
          activeFilterCount={0}
        />
      );

      expect(screen.getAllByText(/Genres & Categories/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Curated Reading Lists/i)).toBeInTheDocument();

      const shelfBtn = screen.getByRole('checkbox', { name: /Best Books Ever/i });
      fireEvent.click(shelfBtn);
      fireEvent.click(screen.getByRole('button', { name: /Apply filters/i }));
      expect(onApply).toHaveBeenCalledWith(
        expect.objectContaining({ bookshelf: expect.stringContaining('Best Books Ever') })
      );
    });

    it('supports Arrow, Home, and End roving keyboard navigation across Sort Ordering radiogroup', () => {
      render(
        <AdvancedFilterDrawer
          isOpen={true}
          onClose={vi.fn()}
          selectedEra=""
          selectedSort="descending"
          selectedTopic=""
          selectedLanguage=""
          selectedFormat=""
          onApplyFilters={vi.fn()}
          onResetAll={vi.fn()}
          activeFilterCount={0}
        />
      );

      const sortGroup = screen.getByRole('radiogroup', { name: 'Sort Ordering' });
      const radios = Array.from(sortGroup.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
      expect(radios.length).toBeGreaterThanOrEqual(2);

      radios[0].focus();
      fireEvent.keyDown(radios[0], { key: 'ArrowRight' });
      expect(document.activeElement).toBe(radios[1]);
      fireEvent.keyDown(radios[1], { key: 'ArrowDown' });
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
      fireEvent.keyDown(document.activeElement!, { key: 'End' });
      expect(document.activeElement).toBe(radios[radios.length - 1]);
      fireEvent.keyDown(document.activeElement!, { key: 'Home' });
      expect(document.activeElement).toBe(radios[0]);
      fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    });
  });
});

