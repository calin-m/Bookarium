import { describe, it, expect } from 'vitest';
import { ROUTES } from './routes';

describe('ROUTES Configuration', () => {
  it('provides static canonical routes', () => {
    expect(ROUTES.HOME).toBe('/');
    expect(ROUTES.CATALOG).toBe('/');
    expect(ROUTES.ACCOUNT).toBe('/account');
    expect(ROUTES.PROFILE).toBe('/account');
    expect(ROUTES.CONFIRM_DELETION).toBe('/auth/confirm-deletion');
    expect(ROUTES.AUTH_CALLBACK).toBe('/auth/callback');
    expect(ROUTES.AUTH_VERIFY).toBe('/auth/verify');
    expect(ROUTES.BOOKSHELF).toBe('/bookshelf');
    expect(ROUTES.FAVORITES).toBe('/favorites');
    expect(ROUTES.NOTEBOOK).toBe('/notebook');
    expect(ROUTES.BOOKMARKS).toBe('/bookmarks');
    expect(ROUTES.ABOUT).toBe('/about');
    expect(ROUTES.CONTACT).toBe('/contact');
    expect(ROUTES.PRIVACY).toBe('/privacy');
    expect(ROUTES.TERMS).toBe('/terms');
    expect(ROUTES.COPYRIGHT).toBe('/copyright');
    expect(ROUTES.API_BOOKS).toBe('/api/books');
    expect(ROUTES.API_CONTENT).toBe('/api/books/content');
    expect(ROUTES.API_TAXONOMIES).toBe('/api/books/taxonomies');
    expect(ROUTES.API_DICTIONARY).toBe('/api/dictionary');
    expect(ROUTES.API_PROFILE_CARD).toBe('/api/profiles/card');
    expect(ROUTES.API_PROFILE_REVALIDATE).toBe('/api/profiles/revalidate');
    expect(ROUTES.API_CLIENT_ERRORS).toBe('/api/client-errors');
    expect(ROUTES.GENRES).toBe('/genres');
    expect(ROUTES.COLLECTIONS).toBe('/collections');
    expect(ROUTES.AUTHORS).toBe('/authors');
    expect(ROUTES.ERAS).toBe('/eras');
    expect(ROUTES.POPULAR).toBe('/popular');
    expect(ROUTES.GENRE_PAGE('gothic', 2)).toBe('/genres/gothic/page/2');
    expect(ROUTES.COLLECTION('best-books')).toBe('/collections/best-books');
    expect(ROUTES.COLLECTION_PAGE('best-books', 2)).toBe('/collections/best-books/page/2');
    expect(ROUTES.AUTHOR('jane-austen')).toBe('/authors/jane-austen');
    expect(ROUTES.COMPENDIUM_COLLECTION('Harvard-Classics')).toBe(
      '/compendium?collection=harvard-classics'
    );
    expect(ROUTES.ERA('19th-century')).toBe('/eras/19th-century');
    expect(ROUTES.POPULAR_PAGE(2)).toBe('/popular/page/2');
  });

  it('builds dynamic reader route with id', () => {
    expect(ROUTES.READ(1342)).toBe('/read/1342');
    expect(ROUTES.READ('84')).toBe('/read/84');
  });

  it('builds dynamic public profile route with sanitized username', () => {
    expect(ROUTES.PUBLIC_PROFILE('Jane_Austen')).toBe('/u/jane_austen');
    expect(ROUTES.PUBLIC_PROFILE('  BookWorm99  ')).toBe('/u/bookworm99');
  });

  it('builds clean crawler cover and OpenGraph reading card asset routes', () => {
    expect(ROUTES.COVER_ASSET(1342)).toBe('/covers/1342.jpg');
    expect(ROUTES.OG_BOOK_CARD(1342)).toBe('/og/books/1342.png');
    expect(ROUTES.OG_BOOK_CARD(84, 'signedToken_1')).toBe('/og/books/84.png?s=signedToken_1');
  });

  it('builds clean view path route correctly', () => {
    expect(ROUTES.VIEW('catalog')).toBe('/');
    expect(ROUTES.VIEW('bookshelf')).toBe('/bookshelf');
    expect(ROUTES.VIEW('notebook')).toBe('/notebook');
    expect(ROUTES.VIEW('bookmarks')).toBe('/bookmarks');
  });
});

