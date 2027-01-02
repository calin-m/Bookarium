import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ReaderSectionBanner, ReaderAnnotatedProse } from './ReaderAnnotatedProse';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';

const makeOwnAnnotation = (overrides: Partial<Annotation> = {}): Annotation => ({
  id: 'own-1',
  bookId: 2701,
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'Call me Ishmael.',
  color: 'yellow',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeFellowAnnotation = (overrides: Partial<FellowAnnotation> = {}): FellowAnnotation => ({
  id: 'fellow-1',
  bookId: 2701,
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'Some years ago',
  color: 'amber',
  isFellow: true,
  fellowUsername: 'queequeg',
  fellowDisplayName: 'Queequeg',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('ReaderSectionBanner', () => {
  it('renders archival frontispiece header for section 0 when title or author exists', () => {
    render(
      <ReaderSectionBanner
        sectionIndex={0}
        sectionTitle="Loomings"
        totalChapters={12}
        bookTitle="Moby-Dick"
        bookAuthor="Herman Melville"
        borderClassName="border-stone-300"
      />
    );

    expect(screen.getByText('Public Domain Edition • Project Gutenberg Source')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Moby-Dick' })).toBeInTheDocument();
    expect(screen.getByText('by Herman Melville')).toBeInTheDocument();
  });

  it('renders chapter header for inner sections and null when sectionTitle is omitted after section 0', () => {
    const { rerender, container } = render(
      <ReaderSectionBanner
        sectionIndex={2}
        sectionTitle="The Spouter-Inn"
        totalChapters={12}
        bookTitle="Moby-Dick"
        borderClassName="border-stone-300"
      />
    );

    expect(screen.getByText('Section 3 of 12')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'The Spouter-Inn' })).toBeInTheDocument();

    rerender(
      <ReaderSectionBanner
        sectionIndex={2}
        totalChapters={12}
        borderClassName="border-stone-300"
      />
    );
    expect(container.firstChild).toBeNull();
  });
});

describe('ReaderAnnotatedProse', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders raw text with zero wrapper elements when there are no annotations or speech highlights', () => {
    const { container } = render(
      <div data-testid="wrapper">
        <ReaderAnnotatedProse text="Call me Ishmael." annotations={[]} theme="light" />
      </div>
    );

    const wrapper = screen.getByTestId('wrapper');
    expect(wrapper.childNodes).toHaveLength(1);
    expect(wrapper.childNodes[0].nodeType).toBe(Node.TEXT_NODE);
    expect(container).toHaveTextContent('Call me Ishmael.');
  });

  it('highlights the active speech sentence when no annotations match', () => {
    render(
      <ReaderAnnotatedProse
        text="Call me Ishmael. Some years ago."
        annotations={[]}
        highlightedSentence="Call me Ishmael."
        theme="sepia"
      />
    );

    const mark = screen.getByTestId('speech-highlight');
    expect(mark).toHaveTextContent('Call me Ishmael.');
  });

  it('renders personal highlights, fellow badges, overlapping inner spans, and guards active text selection clicks', () => {
    const onSelectAnnotation = vi.fn();
    const own = makeOwnAnnotation({ id: 'own-overlap', selectedText: 'Call me Ishmael.' });
    const fellowOverlap = makeFellowAnnotation({
      id: 'fellow-overlap',
      selectedText: 'Call me Ishmael.',
      fellowUsername: 'starbuck',
      fellowDisplayName: 'Starbuck',
    });
    const fellowOnly = makeFellowAnnotation({
      id: 'fellow-only',
      selectedText: 'Some years ago',
      fellowUsername: 'ahab',
      fellowDisplayName: undefined,
    });

    render(
      <ReaderAnnotatedProse
        text="Call me Ishmael. Some years ago—never mind how long."
        annotations={[own, fellowOverlap, fellowOnly]}
        highlightedSentence="never mind how long."
        theme="dark"
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    expect(screen.getByTestId('overlapping-inner-highlight')).toHaveTextContent('Call me Ishmael.');
    expect(screen.getByText('Starbuck')).toBeInTheDocument();
    expect(screen.getByText('@ahab')).toBeInTheDocument();
    expect(screen.getByTestId('speech-highlight')).toHaveTextContent('never mind how long.');

    // Click on overlap invokes onSelectAnnotation with selfAnnotation + fellowAnnotation
    const userMark = screen.getByTestId('user-annotation-highlight');
    fireEvent.click(userMark);
    expect(onSelectAnnotation).toHaveBeenCalledTimes(1);
    expect(onSelectAnnotation).toHaveBeenLastCalledWith(
      own,
      expect.objectContaining({ top: expect.any(Number), left: expect.any(Number) }),
      fellowOverlap
    );

    // Click suppressed while user holds a non-collapsed selection >= 2 chars
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      toString: () => 'Ishmael',
    } as unknown as Selection);
    fireEvent.click(screen.getByTestId('fellow-annotation-highlight'));
    expect(onSelectAnnotation).toHaveBeenCalledTimes(1);
  });

  it('uses non-interactive curl preview testids and omits annotation click handlers when isOverlayPreview is true', () => {
    const onSelectAnnotation = vi.fn();
    render(
      <ReaderAnnotatedProse
        text="Call me Ishmael. Some years ago."
        annotations={[makeOwnAnnotation(), makeFellowAnnotation()]}
        highlightedSentence="Some years ago."
        theme="light"
        isOverlayPreview
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const curlMark = screen.getByTestId('curl-user-annotation-highlight');
    expect(curlMark).not.toHaveAttribute('data-annotation-id');
    expect(screen.getByTestId('curl-fellow-highlight-badge')).toBeInTheDocument();

    fireEvent.click(curlMark);
    expect(onSelectAnnotation).not.toHaveBeenCalled();
  });

  it('highlights canonical speech sentences across line breaks, overlapping user/fellow annotations, and duplicate offset ratios', () => {
    const prose =
      'Echo line.\nCall me Ishmael across\na hard wrap. Some years\n_ago_--we sailed. Echo line.';
    const overlapOwn = makeOwnAnnotation({
      id: 'own-wrap',
      selectedText: 'Call me Ishmael across\na hard wrap.',
    });
    const overlapFellow = makeFellowAnnotation({
      id: 'fellow-wrap',
      selectedText: 'across\na hard wrap.',
      fellowUsername: 'tashtego',
      fellowDisplayName: 'Tashtego',
    });

    const { rerender } = render(
      <ReaderAnnotatedProse
        text={prose}
        annotations={[overlapOwn, overlapFellow]}
        highlightedSentence="Call me Ishmael across a hard wrap."
        theme="sepia"
      />
    );

    const speechParts = screen.getAllByTestId('speech-highlight');
    expect(speechParts.length).toBeGreaterThanOrEqual(1);
    expect(speechParts.map((el) => el.textContent).join('')).toBe(
      'Call me Ishmael across\na hard wrap.'
    );
    expect(speechParts.some((el) => el.className.includes('ring-1'))).toBe(true);

    // Italic/dash canonical equivalence without overlapping annotations
    rerender(
      <ReaderAnnotatedProse
        text={prose}
        annotations={[]}
        highlightedSentence="Some years ago—we sailed."
        theme="light"
      />
    );
    expect(screen.getByTestId('speech-highlight')).toHaveTextContent(
      'Some years _ago_--we sailed.'
    );

    // Duplicate sentence selection highlights only the matching occurrence indicated by offset ratio
    rerender(
      <ReaderAnnotatedProse
        text={prose}
        annotations={[]}
        highlightedSentence="Echo line."
        highlightedSentenceOffsetRatio={0.85}
        theme="light"
      />
    );
    const marks = screen.getAllByTestId('speech-highlight');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('Echo line.');
  });

  it('activates interactive highlight marks via Enter and Space keys', () => {
    const onSelectAnnotation = vi.fn();
    const own = makeOwnAnnotation({ id: 'own-kbd', selectedText: 'Call me Ishmael.' });

    render(
      <ReaderAnnotatedProse
        text="Call me Ishmael."
        annotations={[own]}
        theme="light"
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const mark = screen.getByTestId('user-annotation-highlight');
    expect(mark).toHaveAttribute('role', 'button');
    expect(mark).toHaveAttribute('tabIndex', '0');
    expect(mark).toHaveAttribute('aria-label', 'Edit highlight');

    fireEvent.keyDown(mark, { key: 'Enter' });
    fireEvent.keyDown(mark, { key: ' ' });
    expect(onSelectAnnotation).toHaveBeenCalledTimes(2);
    expect(onSelectAnnotation.mock.calls[0][0].id).toBe('own-kbd');
  });
});
