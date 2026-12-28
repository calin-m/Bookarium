'use client';

/**
 * @module src/hooks/useBookshelfCapacity
 * @scope Hydration-safe physical shelf spine capacity hook (`useSyncExternalStore`) dynamically coupling Bookshelf page size (2 shelves x capacity) and row limits across mobile (6), tablet (10), laptop (14), and desktop (18).
 */

import { useSyncExternalStore } from 'react';
import { calculateShelfCapacity } from '@/components/presentation/BookshelfRack';

function subscribeWindowResize(callback: () => void): () => void {
  window.addEventListener('resize', callback, { passive: true });
  return () => window.removeEventListener('resize', callback);
}

function getShelfCapacitySnapshot(): number {
  return calculateShelfCapacity(window.innerWidth);
}

function getServerShelfCapacitySnapshot(): number {
  // Desktop standard container capacity default (1280px container bounds -> 18 books)
  return 18;
}

/**
 * Hydration-safe hook that tracks physical bookshelf spine capacity based on viewport width.
 * Used to dynamically couple Bookshelf page sizes (2 shelves x capacity) and shelf row limits.
 */
export function useBookshelfCapacity(): number {
  return useSyncExternalStore(
    subscribeWindowResize,
    getShelfCapacitySnapshot,
    getServerShelfCapacitySnapshot
  );
}
