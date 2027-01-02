import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { NotebookExportModal } from './NotebookExportModal';
import * as notebookExport from '@/lib/notebook-export';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';

const personalAnnotations: Annotation[] = [
  {
    id: 'a1',
    bookId: 1342,
    bookTitle: 'Pride and Prejudice',
    bookAuthor: 'Jane Austen',
    chapterIndex: 0,
    chapterPage: 1,
    selectedText: 'First quote',
    color: 'yellow',
    note: 'A note',
    createdAt: '2027-01-01T10:00:00.000Z',
    updatedAt: '2027-01-01T10:00:00.000Z',
  },
];

const fellowAnnotations: FellowAnnotation[] = [
  {
    id: 'f1',
    isFellow: true,
    fellowDisplayName: 'Alice',
    fellowUsername: 'alice',
    bookId: 1342,
    bookTitle: 'Pride and Prejudice',
    bookAuthor: 'Jane Austen',
    chapterIndex: 1,
    chapterPage: 2,
    selectedText: 'Fellow quote',
    color: 'sky',
    createdAt: '2027-01-01T11:00:00.000Z',
    updatedAt: '2027-01-01T11:00:00.000Z',
  },
];

const resolveBookDetails = (ann: Annotation | FellowAnnotation) => ({
  title: ann.bookTitle || 'Untitled',
  author: ann.bookAuthor || 'Unknown',
  authors: [ann.bookAuthor || 'Unknown'],
  isRestricted: false,
  country: 'US',
});

describe('NotebookExportModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to Markdown and personal-only scope, lets user opt into fellow marginalia, and triggers download', () => {
    const spy = vi.spyOn(notebookExport, 'exportNotebookFile').mockReturnValue({
      content: '# Bookarium Commonplace Notebook\n',
      filename: 'bookarium-notebook-2027-01-01.html',
      mimeType: 'text/html;charset=utf-8',
      highlightCount: 2,
      volumeCount: 1,
      downloaded: true,
    });

    render(
      <NotebookExportModal
        isOpen={true}
        onClose={vi.fn()}
        annotations={personalAnnotations}
        fellowAnnotations={fellowAnnotations}
        filteredAnnotations={personalAnnotations}
        hasActiveFilters={true}
        resolveBookDetails={resolveBookDetails}
      />
    );

    expect(screen.getByTestId('notebook-export-summary')).toHaveTextContent('1 highlight · 1 volume');
    const fellowToggle = screen.getByTestId('notebook-export-include-fellows') as HTMLInputElement;
    expect(fellowToggle.checked).toBe(false);

    fireEvent.click(fellowToggle);
    expect(fellowToggle.checked).toBe(true);
    expect(screen.getByTestId('notebook-export-summary')).toHaveTextContent('2 highlights · 1 volume');

    fireEvent.click(screen.getByTestId('notebook-export-format-html'));
    fireEvent.click(screen.getByRole('button', { name: 'Current Filtered View' }));
    fireEvent.click(screen.getByRole('button', { name: 'All Personal Highlights' }));
    fireEvent.click(screen.getByTestId('notebook-export-download-btn'));

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][1]).toMatchObject({ format: 'html', includeFellows: true });
    expect(screen.getByTestId('notebook-export-status')).toHaveTextContent(
      'Exported 2 highlights to bookarium-notebook-2027-01-01.html.'
    );

    // Closing modal resets transient status banner and invokes onClose
    const onClose = vi.fn();
    render(
      <NotebookExportModal
        isOpen={true}
        onClose={onClose}
        annotations={personalAnnotations}
        fellowAnnotations={[]}
        filteredAnnotations={personalAnnotations}
        hasActiveFilters={false}
        resolveBookDetails={resolveBookDetails}
      />
    );
    const closeBtns = screen.getAllByRole('button', { name: /close/i });
    fireEvent.click(closeBtns[closeBtns.length - 1]);
    expect(onClose).toHaveBeenCalled();
  });

  it('hides the fellow toggle when there are no fellow annotations', () => {
    render(
      <NotebookExportModal
        isOpen={true}
        onClose={vi.fn()}
        annotations={personalAnnotations}
        fellowAnnotations={[]}
        filteredAnnotations={personalAnnotations}
        hasActiveFilters={false}
        resolveBookDetails={resolveBookDetails}
      />
    );

    expect(screen.queryByTestId('notebook-export-include-fellows')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Current Filtered View' })).not.toBeInTheDocument();
  });

  it('shows a helpful hint when filtered view contains only Fellow highlights and includeFellows is off', () => {
    render(
      <NotebookExportModal
        isOpen={true}
        onClose={vi.fn()}
        annotations={personalAnnotations}
        fellowAnnotations={fellowAnnotations}
        filteredAnnotations={fellowAnnotations}
        hasActiveFilters={true}
        resolveBookDetails={resolveBookDetails}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Current Filtered View' }));
    expect(screen.getByTestId('notebook-export-fellows-hint')).toBeInTheDocument();
    expect(screen.getByTestId('notebook-export-download-btn')).toBeDisabled();

    fireEvent.click(screen.getByTestId('notebook-export-include-fellows'));
    expect(screen.queryByTestId('notebook-export-fellows-hint')).not.toBeInTheDocument();
    expect(screen.getByTestId('notebook-export-download-btn')).not.toBeDisabled();
  });
});
