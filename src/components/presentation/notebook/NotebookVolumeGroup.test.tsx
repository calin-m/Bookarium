import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NotebookVolumeGroup } from './NotebookVolumeGroup';

describe('NotebookVolumeGroup', () => {
  const sampleGroup = {
    bookId: 1342,
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    isRestricted: false,
    country: 'US',
    items: [{ id: 'q1', text: 'First quote' }],
  };

  it('links volume header to Compendium online and invokes onOpenVolume when offline and accessible', () => {
    const onOpenVolume = vi.fn();
    const { rerender } = render(
      <NotebookVolumeGroup
        group={sampleGroup}
        isUnavailableOffline={false}
        onOpenVolume={onOpenVolume}
        renderQuoteCard={(item) => <div key={item.id}>{item.text}</div>}
      />
    );

    const titleLink = screen.getByRole('link', { name: 'Pride and Prejudice' });
    expect(titleLink).toHaveAttribute('href', '/compendium?book=1342');
    expect(titleLink).toHaveAttribute(
      'title',
      'View Pride and Prejudice in Literary Compendium'
    );
    const authorLink = screen.getByRole('link', { name: 'Jane Austen' });
    expect(authorLink).toHaveAttribute('href', '/compendium?author=Jane%20Austen');
    expect(screen.getByText('1 highlight')).toBeInTheDocument();
    expect(screen.getByText('First quote')).toBeInTheDocument();

    rerender(
      <NotebookVolumeGroup
        group={sampleGroup}
        isUnavailableOffline={false}
        isNetworkOffline={true}
        onOpenVolume={onOpenVolume}
        renderQuoteCard={(item) => <div key={item.id}>{item.text}</div>}
      />
    );

    const titleBtn = screen.getByRole('button', { name: 'Pride and Prejudice' });
    expect(titleBtn).toHaveAttribute(
      'title',
      'Open Pride and Prejudice in Focus Reader'
    );
    fireEvent.click(titleBtn);
    expect(onOpenVolume).toHaveBeenCalledWith(1342);
  });

  it('renders Not Downloaded or Protected badges and blocks onOpenVolume when restricted or offline', () => {
    const onOpenVolume = vi.fn();
    const { rerender } = render(
      <NotebookVolumeGroup
        group={sampleGroup}
        isUnavailableOffline={true}
        isNetworkOffline={true}
        onOpenVolume={onOpenVolume}
        renderQuoteCard={(item) => <div key={item.id}>{item.text}</div>}
      />
    );

    expect(screen.getByTestId('notebook-volume-offline-badge-1342')).toHaveTextContent(
      'Not Downloaded'
    );
    fireEvent.click(screen.getByText('Pride and Prejudice'));
    expect(onOpenVolume).not.toHaveBeenCalled();

    rerender(
      <NotebookVolumeGroup
        group={{ ...sampleGroup, isRestricted: true, country: 'DE' }}
        isUnavailableOffline={false}
        isNetworkOffline={true}
        onOpenVolume={onOpenVolume}
        renderQuoteCard={(item) => <div key={item.id}>{item.text}</div>}
      />
    );
    expect(screen.getByText('Protected (DE)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Pride and Prejudice'));
    expect(onOpenVolume).not.toHaveBeenCalled();
  });
});

