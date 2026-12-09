import type { User } from '@supabase/supabase-js';
import type { CatalogBook } from '@/types/book.types';
import type {
  Database,
  ReaderCircleRow,
  SymposiumSessionRow,
} from '@/types/database.types';
import type { Annotation } from '@/stores/useAnnotationStore';
import type { OfflineBookRecord } from '@/lib/offline-storage';
import { buildR2BookFormats } from '@/lib/utils';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];

/**
 * Shared strictly-typed (zero-`any`) test entity factories for Bookarium suites.
 */
export function createTestBook(overrides: Partial<CatalogBook> = {}): CatalogBook {
  const id = overrides.id ?? 1342;
  const contentFormat = overrides.content_format ?? 'txt';
  return {
    id,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: ['Classic Literature'],
    bookshelves: ['Classic Literature'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats:
      overrides.formats ??
      buildR2BookFormats(id, contentFormat === 'none' ? 'txt' : contentFormat),
    download_count: 50000,
    content_format: contentFormat,
    ...overrides,
  };
}

export function createTestUser(overrides: Partial<User> = {}): User {
  const id = overrides.id ?? 'user-1';
  const email = overrides.email ?? 'scholar@bookarium.test';
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-10-01T00:00:00.000Z',
    email,
    email_confirmed_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createTestProfile(overrides: Partial<ProfileRow> = {}): ProfileRow {
  const id = overrides.id ?? 'user-1';
  return {
    id,
    display_name: 'Jane Austen',
    username: 'jane_austen',
    bio: null,
    bio_book_id: null,
    bio_book_title: null,
    bio_book_author: null,
    is_public: true,
    show_streak: true,
    show_challenge: true,
    show_bookshelves: true,
    show_saved_books: true,
    show_custom_shelves: true,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createTestCircle(
  overrides: Partial<ReaderCircleRow> = {}
): ReaderCircleRow {
  return {
    id: 'circle-1',
    requester_id: 'user-1',
    requester_username: 'jane_austen',
    requester_display_name: 'Jane Austen',
    recipient_id: 'user-2',
    recipient_username: 'shelley',
    recipient_display_name: 'Mary Shelley',
    status: 'accepted',
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createTestSymposium(
  overrides: Partial<SymposiumSessionRow> = {}
): SymposiumSessionRow {
  return {
    id: 'sym-1',
    book_id: 1342,
    book_title: 'Pride and Prejudice',
    host_id: 'user-1',
    host_username: 'jane_austen',
    host_display_name: 'Jane Austen',
    fellow_id: 'user-2',
    fellow_username: 'shelley',
    fellow_display_name: 'Mary Shelley',
    status: 'active',
    host_chapter: 0,
    host_progress: 10,
    fellow_chapter: 0,
    fellow_progress: 0,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createTestAnnotation(
  overrides: Partial<Annotation> = {}
): Annotation {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    bookId: 1342,
    chapterIndex: 0,
    chapterPage: 1,
    selectedText: 'It is a truth universally acknowledged.',
    color: 'yellow',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createTestOfflineBookRecord(
  overrides: Partial<OfflineBookRecord> = {}
): OfflineBookRecord {
  const text = overrides.text ?? 'Unabridged public domain prose.';
  return {
    bookId: 1342,
    title: 'Pride and Prejudice',
    text,
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    downloadedAt: '2026-10-01T00:00:00.000Z',
    byteSize: new TextEncoder().encode(text).length,
    contentFormat: 'txt',
    ...overrides,
  };
}
