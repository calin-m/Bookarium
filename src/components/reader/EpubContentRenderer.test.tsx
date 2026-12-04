import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EpubContentRenderer } from './EpubContentRenderer';
import type { EpubNode } from '@/lib/epub/epub-reader';

describe('EpubContentRenderer', () => {
  const sampleNodes: EpubNode[] = [
    {
      type: 'element',
      tag: 'p',
      attrs: {},
      children: [
        { type: 'text', text: 'Bodies remain at ' },
        {
          type: 'element',
          tag: 'em',
          attrs: {},
          children: [{ type: 'text', text: 'constant velocity' }],
        },
        { type: 'text', text: ' unless acted upon.' },
      ],
    },
    {
      type: 'element',
      tag: 'svg',
      nonProse: true,
      attrs: { viewBox: '0 0 10 10' },
      children: [
        {
          type: 'element',
          tag: 'text',
          nonProse: true,
          attrs: {},
          children: [{ type: 'text', text: 'Diagram Label', nonProse: true }],
        },
      ],
    },
  ];

  it('renders pure React JSX prose, highlights across nested inline tags with fellow badge, and marks SVG nonProse', () => {
    const onSelectAnnotation = vi.fn();
    render(
      <EpubContentRenderer
        nodes={sampleNodes}
        theme="dark"
        annotations={[
          {
            id: 'fellow-1',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'at constant velocity',
            note: 'Key law',
            color: 'amber',
            createdAt: '2026-12-04T00:00:00Z',
            updatedAt: '2026-12-04T00:00:00Z',
            isFellow: true,
            fellowUsername: 'newton',
            fellowDisplayName: 'Isaac Newton',
          },
        ]}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const renderer = screen.getByTestId('epub-content-renderer');
    expect(renderer).toBeInTheDocument();

    const marks = screen.getAllByTestId('fellow-annotation-highlight');
    expect(marks.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('@newton');
    fireEvent.click(marks[0]);
    expect(onSelectAnnotation).toHaveBeenCalledTimes(1);

    const svgEl = renderer.querySelector('svg');
    expect(svgEl).toHaveAttribute('data-epub-nonprose', 'true');
    expect(svgEl?.className.baseVal || svgEl?.getAttribute('class')).toContain('bg-[#fcfbf9]');
  });

  it('renders TTS speech sentence highlights across prose text', () => {
    render(
      <EpubContentRenderer
        nodes={[
          {
            type: 'element',
            tag: 'p',
            attrs: {},
            children: [{ type: 'text', text: 'First sentence. Second sentence.' }],
          },
        ]}
        theme="light"
        annotations={[]}
        highlightedSentence="Second sentence."
      />
    );

    expect(screen.getByTestId('speech-highlight')).toHaveTextContent('Second sentence.');
  });
});
