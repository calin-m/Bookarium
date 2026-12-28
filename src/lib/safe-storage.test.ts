import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  safeLocalStorage,
  resolveClientCookieSecureAttribute,
  getCookieValue,
  isQuotaExceededStorageError,
  resetStorageQuotaNoticeThrottleForTests,
  STORAGE_QUOTA_EXCEEDED_EVENT,
} from './safe-storage';

describe('safeLocalStorage adapter', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.restoreAllMocks();
    resetStorageQuotaNoticeThrottleForTests();
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  describe('Browser Environment (window defined)', () => {
    it('delegates getItem, setItem, and removeItem to window.localStorage', () => {
      expect(safeLocalStorage.getItem('test-key')).toBeNull();

      safeLocalStorage.setItem('test-key', 'test-value');
      expect(safeLocalStorage.getItem('test-key')).toBe('test-value');
      expect(window.localStorage.getItem('test-key')).toBe('test-value');

      safeLocalStorage.removeItem('test-key');
      expect(safeLocalStorage.getItem('test-key')).toBeNull();
      expect(window.localStorage.getItem('test-key')).toBeNull();
    });

    it('gracefully handles exceptions in window.localStorage.getItem', () => {
      vi.spyOn(window.localStorage, 'getItem').mockImplementationOnce(() => {
        throw new Error('Storage disabled');
      });

      expect(safeLocalStorage.getItem('restricted-key')).toBeNull();
    });

    it('gracefully handles QuotaExceededError in window.localStorage.setItem', () => {
      vi.spyOn(window.localStorage, 'setItem').mockImplementationOnce(() => {
        throw new Error('QuotaExceededError');
      });

      expect(() => {
        safeLocalStorage.setItem('large-key', 'oversized-value');
      }).not.toThrow();
    });

    it('gracefully handles exceptions in window.localStorage.removeItem', () => {
      vi.spyOn(window.localStorage, 'removeItem').mockImplementationOnce(() => {
        throw new Error('Storage error');
      });

      expect(() => {
        safeLocalStorage.removeItem('broken-key');
      }).not.toThrow();
    });
  });

  describe('Server-Side Rendering Environment (window undefined)', () => {
    it('returns null on getItem without throwing or referencing window', () => {
      // @ts-expect-error simulating SSR
      delete globalThis.window;

      expect(safeLocalStorage.getItem('any-key')).toBeNull();
    });

    it('acts as a safe no-op on setItem without throwing', () => {
      // @ts-expect-error simulating SSR
      delete globalThis.window;

      expect(() => {
        safeLocalStorage.setItem('any-key', 'any-value');
      }).not.toThrow();
    });

    it('acts as a safe no-op on removeItem without throwing', () => {
      // @ts-expect-error simulating SSR
      delete globalThis.window;

      expect(() => {
        safeLocalStorage.removeItem('any-key');
      }).not.toThrow();
    });

    it('returns ; Secure only on active https origins', () => {
      const locationSpy = vi.spyOn(window, 'location', 'get');
      locationSpy.mockReturnValue({ ...window.location, protocol: 'http:' } as Location);
      expect(resolveClientCookieSecureAttribute()).toBe('');

      locationSpy.mockReturnValue({ ...window.location, protocol: 'https:' } as Location);
      expect(resolveClientCookieSecureAttribute()).toBe('; Secure');

      locationSpy.mockRestore();
      // @ts-expect-error simulating SSR
      delete globalThis.window;
      expect(resolveClientCookieSecureAttribute()).toBe('');
    });
  });

  describe('getCookieValue', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      document.cookie = 'bookarium-theme=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'theme=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'bad_pct=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    });

    it('extracts decoded cookie values using exact prefix boundaries and handles malformed encoding or SSR safely', () => {
      document.cookie = 'bookarium-theme=sepia%20mode; path=/';
      expect(getCookieValue('theme')).toBeNull();
      expect(getCookieValue('bookarium-theme')).toBe('sepia mode');
      expect(getCookieValue('')).toBeNull();

      document.cookie = 'bad_pct=%E0%A4%A; path=/';
      expect(getCookieValue('bad_pct')).toBeNull();

      vi.stubGlobal('document', undefined);
      expect(getCookieValue('bookarium-theme')).toBeNull();
    });
  });

  describe('Batch B (F-06): QuotaExceededError compaction and throttled warning event', () => {
    it('detects QuotaExceededError variants, compacts transient caches on retry, and dispatches throttled warning on persistent failure', () => {
      const quotaErr = new DOMException('Quota exceeded', 'QuotaExceededError');
      expect(isQuotaExceededStorageError(quotaErr)).toBe(true);
      expect(isQuotaExceededStorageError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
      expect(isQuotaExceededStorageError({ code: 22 })).toBe(true);
      expect(isQuotaExceededStorageError(new Error('Other'))).toBe(false);

      // 1. Emergency compaction clears transient quote/passage caches & legacy fellowAnnotations then retries once
      window.localStorage.setItem('bookarium-extracted-passages-v1', '{"cached":true}');
      window.localStorage.setItem(
        'bookarium-annotations-storage',
        JSON.stringify({ state: { annotations: [{ id: 'a1' }], fellowAnnotations: [{ id: 'f1' }] } })
      );
      const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
      setItemSpy.mockImplementationOnce(() => {
        throw quotaErr;
      });
      const eventSpy = vi.fn();
      window.addEventListener(STORAGE_QUOTA_EXCEEDED_EVENT, eventSpy);

      try {
        safeLocalStorage.setItem('bookarium-reader-preferences', '{"ok":true}');
        expect(setItemSpy).toHaveBeenCalled();
        expect(window.localStorage.getItem('bookarium-extracted-passages-v1')).toBeNull();
        expect(window.localStorage.getItem('bookarium-reader-preferences')).toBe('{"ok":true}');
        const compactedAnnot = JSON.parse(window.localStorage.getItem('bookarium-annotations-storage')!);
        expect(compactedAnnot.state.fellowAnnotations).toBeUndefined();
        expect(compactedAnnot.state.annotations).toEqual([{ id: 'a1' }]);
        expect(eventSpy).not.toHaveBeenCalled();

        // 2. Persistent quota failure dispatches throttled event without throwing
        setItemSpy.mockImplementation(() => {
          throw quotaErr;
        });
        expect(() => safeLocalStorage.setItem('k1', 'v1')).not.toThrow();
        expect(() => safeLocalStorage.setItem('k2', 'v2')).not.toThrow();
        expect(eventSpy).toHaveBeenCalledTimes(1);
      } finally {
        setItemSpy.mockRestore();
        window.removeEventListener(STORAGE_QUOTA_EXCEEDED_EVENT, eventSpy);
      }
    });
  });
});
