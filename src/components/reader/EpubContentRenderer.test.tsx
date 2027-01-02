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
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('Isaac Newton');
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

  it('renders block and inlineEquation images without leaking data-archive-path, maps SVG/table attrs, and scrolls fragment links strictly inside container', () => {
    const scrollIntoViewMock = vi.fn();
    const externalScrollSpy = vi.fn();
    const externalEl = document.createElement('div');
    externalEl.id = 'epub-external-only';
    externalEl.scrollIntoView = externalScrollSpy;
    document.body.appendChild(externalEl);

    try {
      const richNodes: EpubNode[] = [
        {
          type: 'element',
          tag: 'div',
          attrs: { id: 'sec-target' },
          children: [{ type: 'text', text: 'Internal section destination' }],
        },
        {
          type: 'element',
          tag: 'p',
          attrs: {},
          children: [
            { type: 'text', text: '' },
            {
              type: 'element',
              tag: 'img',
              nonProse: true,
              inlineEquation: true,
              attrs: {
                src: 'blob:https://bookarium.test/eq-1',
                alt: 'E=mc2',
                'data-archive-path': 'OEBPS/images/eq.png',
              },
              children: [],
            },
            { type: 'text', text: ' ' },
            {
              type: 'element',
              tag: 'a',
              attrs: { href: '#sec-target' },
              children: [{ type: 'text', text: 'Jump to target' }],
            },
            {
              type: 'element',
              tag: 'a',
              attrs: { href: '#external-only' },
              children: [{ type: 'text', text: 'Jump outside' }],
            },
            { type: 'element', tag: 'br', attrs: {}, children: [] },
          ],
        },
        {
          type: 'element',
          tag: 'img',
          nonProse: true,
          attrs: {
            src: 'blob:https://bookarium.test/plate-1',
            alt: 'Plate',
            'data-archive-path': 'OEBPS/images/plate.jpg',
          },
          children: [],
        },
        {
          type: 'element',
          tag: 'hr',
          attrs: {},
          children: [],
        },
        {
          type: 'element',
          tag: 'svg',
          nonProse: true,
          attrs: {
            viewbox: '0 0 20 20',
            'stroke-width': '2',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'miter',
            'text-anchor': 'middle',
            'font-size': '10',
          },
          children: [],
        },
        {
          type: 'element',
          tag: 'table',
          attrs: { 'aria-label': 'Summary table' },
          children: [
            {
              type: 'element',
              tag: 'tbody',
              attrs: {},
              children: [
                {
                  type: 'element',
                  tag: 'tr',
                  attrs: { 'aria-hidden': 'false' },
                  children: [
                    {
                      type: 'element',
                      tag: 'td',
                      attrs: { colspan: '2', rowspan: '1' },
                      children: [{ type: 'text', text: 'Cell data' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ];

      render(<EpubContentRenderer nodes={richNodes} theme="dark" annotations={[]} />);

      const eqImg = screen.getByAltText('E=mc2');
      expect(eqImg).toHaveAttribute('data-epub-nonprose', 'true');
      expect(eqImg).not.toHaveAttribute('data-archive-path');
      expect(eqImg.className).toContain('inline-block');
      expect(eqImg.className).toContain('bg-[#fcfbf9]');

      const plateImg = screen.getByAltText('Plate');
      expect(plateImg.className).toContain('max-w-full');
      expect(plateImg.className).toContain('bg-[#fcfbf9]');

      const tableCell = screen.getByText('Cell data').closest('td');
      expect(tableCell).toHaveAttribute('colspan', '2');
      expect(screen.getByRole('table', { name: 'Summary table' })).toBeInTheDocument();

      const internalTarget = document.getElementById('epub-sec-target');
      expect(internalTarget).not.toBeNull();
      internalTarget!.scrollIntoView = scrollIntoViewMock;

      fireEvent.click(screen.getByText('Jump to target'));
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

      fireEvent.click(screen.getByText('Jump outside'));
      expect(externalScrollSpy).not.toHaveBeenCalled();

      // Batch C (SEC-L7): Renderer attribute allowlist drops unsafe/unknown attrs
      const { container: unsafeContainer } = render(
        <EpubContentRenderer
          nodes={[
            {
              type: 'element',
              tag: 'p',
              attrs: {
                style: 'color:red',
                onclick: 'alert(1)',
                srcdoc: '<script>1</script>',
                'data-unknown': 'leak',
              },
              children: [
                {
                  type: 'element',
                  tag: 'a',
                  attrs: { href: 'javascript:alert(1)', 'data-epub-target-doc': 'OEBPS/a.xhtml' },
                  children: [{ type: 'text', text: 'Unsafe link' }],
                },
                {
                  type: 'element',
                  tag: 'img',
                  nonProse: true,
                  attrs: { src: 'javascript:alert(1)', alt: 'Bad img' },
                  children: [],
                },
              ],
            },
          ]}
          theme="light"
          annotations={[]}
        />
      );
      const unsafeP = unsafeContainer.querySelector('p');
      expect(unsafeP).not.toHaveAttribute('style');
      expect(unsafeP).not.toHaveAttribute('onclick');
      expect(unsafeP).not.toHaveAttribute('srcdoc');
      expect(unsafeP).not.toHaveAttribute('data-unknown');
      const unsafeA = unsafeContainer.querySelector('a');
      expect(unsafeA).not.toHaveAttribute('href');
      expect(unsafeA).not.toHaveAttribute('data-epub-target-doc');
      const unsafeImg = unsafeContainer.querySelector('img');
      expect(unsafeImg).not.toHaveAttribute('src');
    } finally {
      document.body.removeChild(externalEl);
    }
  });

  it('renders overlapping personal + fellow highlights with trailing prose and ignores clicks during active text selection', () => {
    const onSelectAnnotation = vi.fn();
    const getSelectionSpy = vi.spyOn(window, 'getSelection');

    try {
      render(
        <EpubContentRenderer
          nodes={[
            {
              type: 'element',
              tag: 'p',
              attrs: {},
              children: [{ type: 'text', text: 'Shared luminous passage followed by trailing prose.' }],
            },
          ]}
          theme="light"
          annotations={[
            {
              id: 'self-1',
              bookId: 100,
              chapterIndex: 0,
              chapterPage: 1,
              selectedText: 'Shared luminous',
              note: 'My note',
              color: 'mint',
              createdAt: '2026-12-04T00:00:00Z',
              updatedAt: '2026-12-04T00:00:00Z',
            },
            {
              id: 'fellow-2',
              bookId: 100,
              chapterIndex: 0,
              chapterPage: 1,
              selectedText: 'Shared luminous',
              note: 'Fellow note',
              color: 'sky',
              createdAt: '2026-12-04T00:00:00Z',
              updatedAt: '2026-12-04T00:00:00Z',
              isFellow: true,
              fellowUsername: 'curie',
              fellowDisplayName: 'Marie Curie',
            },
          ]}
          onSelectAnnotation={onSelectAnnotation}
        />
      );

      expect(screen.getByTestId('overlapping-inner-highlight')).toHaveTextContent('Shared luminous');
      expect(screen.getByText(/followed by trailing prose\./)).toBeInTheDocument();

      // Active text selection (>= 2 chars) suppresses popover trigger
      getSelectionSpy.mockReturnValueOnce({
        isCollapsed: false,
        toString: () => 'Selected phrase',
      } as unknown as Selection);
      fireEvent.click(screen.getByTestId('user-annotation-highlight'));
      expect(onSelectAnnotation).not.toHaveBeenCalled();

      // Normal click delivers both self and fellow annotation arguments
      getSelectionSpy.mockReturnValueOnce({
        isCollapsed: true,
        toString: () => '',
      } as unknown as Selection);
      const userMark = screen.getByTestId('user-annotation-highlight');
      expect(userMark).toHaveAttribute('role', 'button');
      expect(userMark).toHaveAttribute('tabIndex', '0');
      fireEvent.click(userMark);
      fireEvent.keyDown(userMark, { key: 'Enter' });
      fireEvent.keyDown(userMark, { key: ' ' });
      expect(onSelectAnnotation).toHaveBeenCalledTimes(3);
      expect(onSelectAnnotation.mock.calls[0][0].id).toBe('self-1');
      expect(onSelectAnnotation.mock.calls[0][2]?.id).toBe('fellow-2');
    } finally {
      getSelectionSpy.mockRestore();
    }
  });

  it('highlights speech sentences spanning inline elements and overlapping annotations and disambiguates duplicate sentences by ratio', () => {
    const onSelectAnnotation = vi.fn();
    const nodes: EpubNode[] = [
      {
        type: 'element',
        tag: 'p',
        attrs: {},
        children: [
          { type: 'text', text: 'Repeated line. Shared ' },
          {
            type: 'element',
            tag: 'em',
            attrs: {},
            children: [{ type: 'text', text: 'italic' }],
          },
          { type: 'text', text: ' sentence continues. Repeated line.' },
        ],
      },
    ];

    const { rerender } = render(
      <EpubContentRenderer
        nodes={nodes}
        theme="sepia"
        highlightedSentence="Shared italic sentence continues."
        annotations={[
          {
            id: 'own-epub-speech',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Shared italic',
            note: 'Own note',
            color: 'yellow',
            createdAt: '2026-12-06T00:00:00Z',
            updatedAt: '2026-12-06T00:00:00Z',
          },
          {
            id: 'fellow-epub-speech',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'italic',
            note: 'Fellow note',
            color: 'amber',
            createdAt: '2026-12-06T00:00:00Z',
            updatedAt: '2026-12-06T00:00:00Z',
            isFellow: true,
            fellowUsername: 'galileo',
            fellowDisplayName: 'Galileo',
          },
        ]}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const speechMarks = screen.getAllByTestId('speech-highlight');
    expect(speechMarks.map((el) => el.textContent).join('')).toBe(
      'Shared italic sentence continues.'
    );
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('Galileo');

    // Annotation click remains intact when speech highlight overlaps
    fireEvent.click(screen.getAllByTestId('user-annotation-highlight')[0]);
    expect(onSelectAnnotation).toHaveBeenCalledTimes(1);

    // Disambiguate duplicate occurrence cleanly using highlightedSentenceOffsetRatio
    rerender(
      <EpubContentRenderer
        nodes={nodes}
        theme="light"
        highlightedSentence="Repeated line."
        highlightedSentenceOffsetRatio={0.85}
        annotations={[]}
      />
    );
    const singleMarks = screen.getAllByTestId('speech-highlight');
    expect(singleMarks).toHaveLength(1);
    expect(singleMarks[0]).toHaveTextContent('Repeated line.');

    // Sepia theme applies warm parchment light backing to img/svg/math nodes
    rerender(
      <EpubContentRenderer
        nodes={[
          { type: 'element', tag: 'img', attrs: { src: '/covers/test.png', alt: 'Diagram' }, children: [] },
          { type: 'element', tag: 'svg', attrs: { viewBox: '0 0 10 10' }, children: [] },
        ]}
        theme="sepia"
        annotations={[]}
      />
    );
    expect(screen.getByRole('img', { name: 'Diagram' })).toHaveClass('bg-[#f7efe2]');
    expect(document.querySelector('svg')).toHaveClass('bg-[#f7efe2]');
  });

  it('bounds deeply nested EpubNode trees beyond MAX_ARCHIVE_DOM_DEPTH without stack overflow', () => {
    let deepNode: EpubNode = { type: 'text', text: 'Too deep leaf' };
    for (let i = 0; i < 80; i++) {
      deepNode = { type: 'element', tag: 'div', attrs: {}, children: [deepNode] };
    }
    const { container } = render(
      <EpubContentRenderer nodes={[deepNode]} theme="light" annotations={[]} />
    );
    expect(container.textContent).not.toContain('Too deep leaf');
    expect(container.querySelectorAll('div').length).toBeLessThanOrEqual(66);
  });

  it('matches cross-block, <br>, list, and table highlights/TTS, inherits lineHeight, renders overlap ring, and invokes onImageLoad', () => {
    const onImageLoad = vi.fn();
    const nodes: EpubNode[] = [
      {
        type: 'element',
        tag: 'p',
        attrs: {},
        children: [{ type: 'text', text: 'First paragraph ends here.' }],
      },
      {
        type: 'element',
        tag: 'p',
        attrs: {},
        children: [
          { type: 'text', text: 'Line one' },
          { type: 'element', tag: 'br', attrs: {}, children: [] },
          { type: 'text', text: 'Line two starts.' },
        ],
      },
      {
        type: 'element',
        tag: 'ul',
        attrs: {},
        children: [
          {
            type: 'element',
            tag: 'li',
            attrs: {},
            children: [{ type: 'text', text: 'Item alpha' }],
          },
          {
            type: 'element',
            tag: 'li',
            attrs: {},
            children: [{ type: 'text', text: 'Item beta' }],
          },
        ],
      },
      {
        type: 'element',
        tag: 'img',
        nonProse: true,
        attrs: { src: 'blob:diagram-1', alt: 'Figure 1' },
        children: [],
      },
    ];

    const { container } = render(
      <EpubContentRenderer
        nodes={nodes}
        theme="light"
        highlightedSentence="Line one Line two starts."
        annotations={[
          {
            id: 'cross-p',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'ends here.\n\nLine one',
            color: 'mint',
            createdAt: '2026-12-28T00:00:00Z',
            updatedAt: '2026-12-28T00:00:00Z',
          },
          {
            id: 'cross-li',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'alpha Item beta',
            color: 'sky',
            createdAt: '2026-12-28T00:00:00Z',
            updatedAt: '2026-12-28T00:00:00Z',
          },
          {
            id: 'self-ov',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'First paragraph',
            color: 'yellow',
            createdAt: '2026-12-28T00:00:00Z',
            updatedAt: '2026-12-28T00:00:00Z',
          },
          {
            id: 'fellow-ov',
            bookId: 100,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'First paragraph',
            color: 'amber',
            createdAt: '2026-12-28T00:00:00Z',
            updatedAt: '2026-12-28T00:00:00Z',
            isFellow: true,
            fellowUsername: 'ada',
            fellowDisplayName: 'Ada Lovelace',
          },
        ]}
        onImageLoad={onImageLoad}
      />
    );

    // No hardcoded leading-relaxed on <p> or <li>
    for (const el of Array.from(container.querySelectorAll('p, li'))) {
      expect(el.className).not.toContain('leading-relaxed');
    }

    // Cross-<p> and cross-<li> highlights render marks
    const userMarks = screen.getAllByTestId('user-annotation-highlight');
    expect(userMarks.some((el) => el.getAttribute('data-annotation-id') === 'cross-p')).toBe(true);
    expect(userMarks.some((el) => el.getAttribute('data-annotation-id') === 'cross-li')).toBe(true);

    // <br> TTS highlight spans both lines
    const speechText = screen.getAllByTestId('speech-highlight').map((el) => el.textContent).join('');
    expect(speechText).toContain('Line one');
    expect(speechText).toContain('Line two starts.');

    // Overlapping inner highlight includes ring-1 ring-inset and fellow display name
    expect(screen.getByTestId('overlapping-inner-highlight').className).toContain('ring-1');
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('Ada Lovelace');

    // Late-loaded image triggers onImageLoad
    fireEvent.load(screen.getByAltText('Figure 1'));
    expect(onImageLoad).toHaveBeenCalledTimes(1);
  });

  it('delegates cross-page and cross-spine fragment links to onNavigateFragment', () => {
    const onNavigateFragment = vi.fn();
    render(
      <EpubContentRenderer
        nodes={[
          {
            type: 'element',
            tag: 'p',
            attrs: {},
            children: [
              {
                type: 'element',
                tag: 'a',
                attrs: {
                  href: '#epub-fn-9',
                  'data-epub-target-doc': 'OEBPS/notes.xhtml',
                },
                children: [{ type: 'text', text: '[9]' }],
              },
            ],
          },
        ]}
        currentDocPath="OEBPS/ch1.xhtml"
        onNavigateFragment={onNavigateFragment}
        theme="light"
        annotations={[]}
      />
    );

    fireEvent.click(screen.getByRole('link', { name: '[9]' }));
    expect(onNavigateFragment).toHaveBeenCalledWith('epub-fn-9', 'OEBPS/notes.xhtml');
  });
});
