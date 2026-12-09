import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SymposiumSessionRow } from '@/types/database.types';
import { PublicProfileSymposiumsSection } from './PublicProfileSymposiumsSection';

const baseSym: SymposiumSessionRow = {
  id: 'sym-1',
  book_id: 1342,
  book_title: 'Pride and Prejudice',
  host_id: 'scholar-1',
  fellow_id: 'viewer-1',
  host_chapter: 1,
  fellow_chapter: 1,
  host_progress: 60,
  fellow_progress: 35,
  status: 'active',
  created_at: '2026-01-01',
  updated_at: '2026-01-02',
  host_username: 'scholar_1',
  host_display_name: 'Scholar One',
  fellow_username: 'viewer_1',
  fellow_display_name: 'Viewer One',
};

describe('PublicProfileSymposiumsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when sharedSymposiums is empty', () => {
    const { container } = render(
      <PublicProfileSymposiumsSection
        profileId="scholar-1"
        viewerUserId="viewer-1"
        sharedSymposiums={[]}
        isOffline={false}
        isBookOffline={() => false}
        onAcceptSymposium={vi.fn()}
        onRequestConfirmAction={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders active, incoming pending, and outgoing pending symposiums with action handlers', () => {
    const onAcceptSymposium = vi.fn();
    const onRequestConfirmAction = vi.fn();
    const incomingPending: SymposiumSessionRow = {
      ...baseSym,
      id: 'sym-in',
      book_id: 84,
      book_title: 'Frankenstein',
      status: 'pending',
    };
    const outgoingPending: SymposiumSessionRow = {
      ...baseSym,
      id: 'sym-out',
      book_id: 2701,
      book_title: 'Moby Dick',
      host_id: 'viewer-1',
      fellow_id: 'scholar-1',
      status: 'pending',
    };

    render(
      <PublicProfileSymposiumsSection
        profileId="scholar-1"
        viewerUserId="viewer-1"
        sharedSymposiums={[baseSym, incomingPending, outgoingPending]}
        isOffline={false}
        isBookOffline={() => true}
        onAcceptSymposium={onAcceptSymposium}
        onRequestConfirmAction={onRequestConfirmAction}
      />
    );

    expect(screen.getByText('3 Pacts')).toBeInTheDocument();
    expect(screen.getByText('You 35% · Fellow 60%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Continue/i })).toHaveAttribute('href', '/read/1342');

    fireEvent.click(screen.getByTestId('shared-symposium-accept-btn-84'));
    expect(onAcceptSymposium).toHaveBeenCalledWith('sym-in');

    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onRequestConfirmAction).toHaveBeenCalledWith({
      type: 'decline-symposium',
      sessionId: 'sym-in',
      bookTitle: 'Frankenstein',
    });

    fireEvent.click(screen.getByTestId('shared-symposium-cancel-btn-2701'));
    expect(onRequestConfirmAction).toHaveBeenCalledWith({
      type: 'cancel-symposium',
      sessionId: 'sym-out',
      bookTitle: 'Moby Dick',
    });
  });
});
