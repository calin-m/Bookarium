import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import zlib from 'node:zlib';
import {
  getR2Config,
  isR2Configured,
  isAllowedR2EndpointUrl,
  isHtmlPayload,
  signR2GetRequest,
  signR2HeadRequest,
  fetchR2CoverBytes,
  headR2CoverExists,
  fetchR2BookText,
  fetchR2BookTextStream,
  fetchR2BookArchiveStream,
  fetchR2DictionaryShard,
  headR2AvailableArchiveFormat,
  MAX_R2_COVER_BYTES,
  MAX_R2_ARCHIVE_BYTES,
  MAX_R2_DICTIONARY_SHARD_BYTES,
  R2_STREAM_IDLE_TIMEOUT_MS,
  R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS,
} from './r2-client';

describe('r2-client', () => {
  const validEnv = {
    R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    R2_BUCKET_NAME: 'bookarium-assets',
    R2_ACCESS_KEY_ID: 'test-access-key-id',
    R2_SECRET_ACCESS_KEY: 'test-secret-access-key-value',
  };

  function stubValidR2Env() {
    for (const [k, v] of Object.entries(validEnv)) {
      vi.stubEnv(k, v);
    }
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('R2_ACCOUNT_ID', '');
    vi.stubEnv('R2_BUCKET_NAME', '');
    vi.stubEnv('R2_ACCESS_KEY_ID', '');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('validates R2 env configuration and rejects malformed account IDs or bucket names', () => {
    expect(isR2Configured()).toBe(false);
    expect(getR2Config()).toBeNull();

    expect(
      getR2Config({
        ...validEnv,
        R2_ACCOUNT_ID: 'bad/host',
      })
    ).toBeNull();

    expect(
      getR2Config({
        ...validEnv,
        R2_BUCKET_NAME: 'invalid..bucket',
      })
    ).toBeNull();

    stubValidR2Env();
    expect(isR2Configured()).toBe(true);
    expect(getR2Config()).toEqual({
      accountId: validEnv.R2_ACCOUNT_ID,
      bucket: validEnv.R2_BUCKET_NAME,
      accessKeyId: validEnv.R2_ACCESS_KEY_ID,
      secretAccessKey: validEnv.R2_SECRET_ACCESS_KEY,
    });
  });

  it('generates deterministic AWS Signature V4 GET request headers for private R2 paths', () => {
    const config = getR2Config(validEnv)!;
    const fixedDate = new Date('2026-11-18T00:00:00.000Z');
    const signed = signR2GetRequest(config, 'books/1342.txt.gz', fixedDate);

    expect(signed.url).toBe(
      'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/bookarium-assets/books/1342.txt.gz'
    );
    expect(signed.headers['x-amz-date']).toBe('20261118T000000Z');
    expect(signed.headers['x-amz-content-sha256']).toBe('UNSIGNED-PAYLOAD');
    expect(signed.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=test-access-key-id\/20261118\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );
  });

  it('detects HTML error interstitials by content-type or leading markup snippet', () => {
    expect(isHtmlPayload('text/html; charset=utf-8')).toBe(true);
    expect(isHtmlPayload('application/xhtml+xml')).toBe(true);
    expect(isHtmlPayload('image/jpeg', '<!DOCTYPE html><html>error</html>')).toBe(true);
    expect(isHtmlPayload('text/plain', 'Pride and Prejudice by Jane Austen')).toBe(false);
  });

  it('fetches cover bytes cleanly from R2 and fails closed on 404, redirects, HTML, and oversize', async () => {
    expect(await fetchR2CoverBytes(1342)).toEqual({ status: 'unconfigured' });

    stubValidR2Env();
    expect(await fetchR2CoverBytes(0)).toMatchObject({ status: 'error' });

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(jpegBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(jpegBytes.byteLength) },
        })
      )
      .mockResolvedValueOnce(new Response('NoSuchKey', { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 302 }))
      .mockResolvedValueOnce(
        new Response('<!doctype html><html>blocked</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array(MAX_R2_COVER_BYTES + 8), {
          status: 200,
          headers: { 'Content-Length': String(MAX_R2_COVER_BYTES + 8) },
        })
      );

    const okRes = await fetchR2CoverBytes(1342);
    expect(okRes.status).toBe('ok');
    if (okRes.status === 'ok') {
      expect(new Uint8Array(okRes.bytes)).toEqual(jpegBytes);
    }
    expect(fetchSpy.mock.calls[0][0]).toContain('/bookarium-assets/covers/1342.jpg');
    expect(fetchSpy.mock.calls[0][1]).toEqual(expect.objectContaining({ redirect: 'manual' }));

    expect(await fetchR2CoverBytes(99999)).toEqual({ status: 'not_found' });
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
  });

  it('fetches and decompresses .txt.gz book payloads while guarding invalid or corrupt bodies', async () => {
    expect(await fetchR2BookText(1342)).toEqual({ status: 'unconfigured' });

    stubValidR2Env();
    const rawBookText = 'Chapter I\n\nIt is a truth universally acknowledged...';
    const gzippedBytes = zlib.gzipSync(Buffer.from(rawBookText, 'utf8'));

    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(new Uint8Array(gzippedBytes), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      )
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(zlib.gzipSync(Buffer.from('<html>Bad</html>', 'utf8'))), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array([0x01, 0x02, 0x03]), { status: 200 }))
      .mockRejectedValueOnce(new Error('Network down'));

    expect(await fetchR2BookText(1342)).toEqual({ status: 'ok', text: rawBookText });
    expect(await fetchR2BookText(1342)).toEqual({ status: 'not_found' });
    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
  });

  it('guards pre-aborted signals, empty or oversized streams, and null-body arrayBuffer fallbacks', async () => {
    stubValidR2Env();
    const abortedController = new AbortController();
    abortedController.abort();
    expect(await fetchR2CoverBytes(1342, abortedController.signal)).toMatchObject({ status: 'error' });

    const oversizedChunk = new Uint8Array(MAX_R2_COVER_BYTES + 16);
    const oversizedStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(oversizedChunk);
        ctrl.close();
      },
    });
    const emptyStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.close();
      },
    });

    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(oversizedStream, { status: 200 }))
      .mockResolvedValueOnce(new Response(emptyStream, { status: 200 }))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: null,
        headers: new Headers({ 'Content-Type': 'image/jpeg' }),
        arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer,
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: null,
        headers: new Headers({ 'Content-Type': 'image/jpeg' }),
        arrayBuffer: async () => new ArrayBuffer(0),
      } as unknown as Response);

    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
    const bufOk = await fetchR2CoverBytes(1342);
    expect(bufOk.status).toBe('ok');
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });

    // Covers RFC3986 special-character signing, invalid text bookId, and HTML-sniffed image payload guard
    const config = getR2Config(validEnv)!;
    const specialSigned = signR2GetRequest(config, "books/a!(test)'*.txt.gz", new Date('2026-11-18T00:00:00.000Z'));
    expect(specialSigned.url).toContain('%21%28test%29%27%2A.txt.gz');
    expect(await fetchR2BookText(0)).toMatchObject({ status: 'error' });

    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response('<!DOCTYPE html><html>challenge</html>', {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      })
    );
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
  });

  it('signs HEAD requests cleanly and probes cover existence via headR2CoverExists without downloading JPEG bytes', async () => {
    expect(await headR2CoverExists(1342)).toBe('unconfigured');

    stubValidR2Env();
    const config = getR2Config(validEnv)!;
    const headSigned = signR2HeadRequest(config, 'covers/1342.jpg', new Date('2026-11-27T00:00:00.000Z'));
    expect(headSigned.url).toBe(
      'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/bookarium-assets/covers/1342.jpg'
    );
    expect(headSigned.headers.Authorization).toContain('AWS4-HMAC-SHA256');

    const aborted = new AbortController();
    aborted.abort();
    expect(await headR2CoverExists(1342, aborted.signal)).toBe('error');
    expect(await headR2CoverExists(0)).toBe('error');

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 302 }))
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'Content-Type': 'text/html' } }))
      .mockRejectedValueOnce(new Error('Network down'));

    expect(await headR2CoverExists(1342)).toBe('ok');
    expect(fetchSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ method: 'HEAD', redirect: 'manual' })
    );
    expect(await headR2CoverExists(99999)).toBe('not_found');
    expect(await headR2CoverExists(1342)).toBe('error');
    expect(await headR2CoverExists(1342)).toBe('error');
    expect(await headR2CoverExists(1342)).toBe('error');
  });

  it('aborts signed R2 fetches on request timeout, mid-flight AbortSignal, and stream read errors', async () => {
    stubValidR2Env();
    vi.useFakeTimers();
    try {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((_url, init) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        });
      });

      const timeoutPromise = headR2CoverExists(1342);
      await vi.advanceTimersByTimeAsync(4500);
      expect(await timeoutPromise).toBe('error');

      const externalController = new AbortController();
      const abortPromise = headR2CoverExists(1342, externalController.signal);
      externalController.abort();
      expect(await abortPromise).toBe('error');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }

    const failingStream = new ReadableStream<Uint8Array>({
      pull() {
        return Promise.reject(new Error('Stream read failure'));
      },
    });
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(failingStream, { status: 200, headers: { 'Content-Type': 'application/gzip' } })
    );
    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
  });

  it('streams validated .epub and .html.zip archives from R2 and enforces ZIP magic bytes, headers, and byte limits', async () => {
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toEqual({ status: 'unconfigured' });

    stubValidR2Env();
    expect(await fetchR2BookArchiveStream(0, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(10_000_001, 'html_zip')).toMatchObject({ status: 'error' });

    const preAborted = new AbortController();
    preAborted.abort();
    expect(await fetchR2BookArchiveStream(1342, 'epub', preAborted.signal)).toMatchObject({
      status: 'error',
      reason: 'timeout',
    });

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('NoSuchKey', { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 302 }))
      .mockResolvedValueOnce(
        new Response('<html>bad</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: {
            'Content-Type': 'application/epub+zip',
            'Content-Length': String(MAX_R2_ARCHIVE_BYTES + 1),
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip', 'Content-Length': '0' },
        })
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: null,
        headers: new Headers({ 'Content-Type': 'application/epub+zip' }),
      } as unknown as Response)
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x50, 0x4b]), {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        })
      );

    expect(await fetchR2BookArchiveStream(1342, 'epub')).toEqual({ status: 'not_found' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'epub')).toMatchObject({ status: 'error' });
    expect(fetchSpy).toHaveBeenCalledTimes(8);

    // Oversized initial header chunk (> MAX_R2_ARCHIVE_BYTES) & initial read rejection
    const oversizedInitialStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(new Uint8Array(MAX_R2_ARCHIVE_BYTES + 1));
        ctrl.close();
      },
    });
    const rejectingInitialStream = new ReadableStream<Uint8Array>({
      pull() {
        return Promise.reject(new Error('Initial read error'));
      },
    });
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(oversizedInitialStream, { status: 200 }))
      .mockResolvedValueOnce(new Response(rejectingInitialStream, { status: 200 }));

    expect(await fetchR2BookArchiveStream(1342, 'html_zip')).toMatchObject({ status: 'error' });
    expect(await fetchR2BookArchiveStream(1342, 'html_zip')).toMatchObject({ status: 'error' });
  });

  it('stitches split ZIP headers across stream pulls, detects mid-stream limits, and supports stream cancellation', async () => {
    stubValidR2Env();

    // Split PK\x03\x04 header across 2 chunks (2 bytes + 2 bytes) followed by trailing data chunk
    const splitHeaderStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(new Uint8Array([0x50, 0x4b]));
        ctrl.enqueue(new Uint8Array([0x03, 0x04]));
        ctrl.enqueue(new Uint8Array([0x0a, 0x0b]));
        ctrl.close();
      },
    });

    // Stream that passes initial PK\x03\x04 probe and later overflows MAX_R2_ARCHIVE_BYTES
    const overflowingTailStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
        ctrl.enqueue(new Uint8Array(MAX_R2_ARCHIVE_BYTES));
        ctrl.close();
      },
    });

    // Stream that rejects after passing the initial 4-byte header probe
    let pullCount = 0;
    const midErrorStream = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        pullCount++;
        if (pullCount === 1) {
          ctrl.enqueue(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
        } else {
          ctrl.error(new Error('Mid-stream drop'));
        }
      },
    });

    // Stream with throwing reader.cancel() to ensure cancel() aborts safely without unhandled rejection
    const cancelSpy = vi.fn().mockRejectedValue(new Error('Cancel ignored'));
    const cancelableBody = {
      getReader: () => ({
        read: vi
          .fn()
          .mockResolvedValueOnce({ done: false, value: new Uint8Array([0x50, 0x4b, 0x03, 0x04]) })
          .mockResolvedValue({ done: true, value: undefined }),
        cancel: cancelSpy,
      }),
    };

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(splitHeaderStream, {
          status: 200,
          headers: { 'Content-Type': 'application/zip', 'Content-Length': '6' },
        })
      )
      .mockResolvedValueOnce(
        new Response(overflowingTailStream, {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        })
      )
      .mockResolvedValueOnce(
        new Response(midErrorStream, {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        })
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: cancelableBody,
        headers: new Headers({ 'Content-Type': 'application/epub+zip' }),
      } as unknown as Response);

    const htmlZipRes = await fetchR2BookArchiveStream(84, 'html_zip');
    expect(htmlZipRes.status).toBe('ok');
    if (htmlZipRes.status === 'ok') {
      expect(htmlZipRes.contentType).toBe('application/zip');
      expect(htmlZipRes.contentLength).toBe(6);
      const streamedBytes = new Uint8Array(await new Response(htmlZipRes.stream).arrayBuffer());
      expect(streamedBytes).toEqual(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x0a, 0x0b]));
    }
    expect(fetchSpy.mock.calls[0][0]).toContain('/bookarium-assets/books/84.html.zip');

    const overflowRes = await fetchR2BookArchiveStream(84, 'epub');
    expect(overflowRes.status).toBe('ok');
    if (overflowRes.status === 'ok') {
      await expect(new Response(overflowRes.stream).arrayBuffer()).rejects.toThrow(
        /MAX_R2_ARCHIVE_BYTES/
      );
    }

    const midErrRes = await fetchR2BookArchiveStream(84, 'epub');
    expect(midErrRes.status).toBe('ok');
    if (midErrRes.status === 'ok') {
      await expect(new Response(midErrRes.stream).arrayBuffer()).rejects.toThrow(/Mid-stream drop/);
    }

    const cancelRes = await fetchR2BookArchiveStream(84, 'epub');
    expect(cancelRes.status).toBe('ok');
    if (cancelRes.status === 'ok') {
      await cancelRes.stream.cancel();
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    }
  });

  it('probes R2 fallback archive formats in preference order via headR2AvailableArchiveFormat', async () => {
    expect(await headR2AvailableArchiveFormat(1342)).toBeNull();

    stubValidR2Env();
    expect(await headR2AvailableArchiveFormat(0)).toBeNull();

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      // Case 1: .epub exists -> returns 'epub' without checking .html.zip
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'Content-Type': 'application/epub+zip' } }))
      // Case 2: .epub 404, .html.zip exists -> returns 'html_zip'
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'Content-Type': 'application/zip' } }))
      // Case 3: both 404 -> returns null
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));

    expect(await headR2AvailableArchiveFormat(1342)).toBe('epub');
    expect(await headR2AvailableArchiveFormat(1342)).toBe('html_zip');
    expect(await headR2AvailableArchiveFormat(1342)).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(5);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/bookarium-assets/books/1342.epub');
    expect(String(fetchSpy.mock.calls[2][0])).toContain('/bookarium-assets/books/1342.html.zip');
  });

  it('cancels unread error bodies, keeps externalSignal live during archive streaming, and enforces per-chunk idle timeouts', async () => {
    stubValidR2Env();

    // 1. Unconsumed GET error body triggers body.cancel()
    const unreadCancelSpy = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers(),
      body: { cancel: unreadCancelSpy },
    } as unknown as Response);

    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
    expect(unreadCancelSpy).toHaveBeenCalledTimes(1);

    // 2. externalSignal stays attached after headers resolve to abort an active archive pull
    const ac = new AbortController();
    let activeFetchSignal: AbortSignal | undefined;
    const activeStreamBody = {
      getReader: () => ({
        read: vi
          .fn()
          .mockResolvedValueOnce({ done: false, value: new Uint8Array([0x50, 0x4b, 0x03, 0x04]) })
          .mockImplementationOnce(
            () =>
              new Promise((_resolve, reject) => {
                if (activeFetchSignal?.aborted) {
                  reject(new Error('Aborted externally'));
                  return;
                }
                activeFetchSignal?.addEventListener(
                  'abort',
                  () => reject(new Error('Aborted externally')),
                  { once: true }
                );
              })
          ),
        cancel: vi.fn().mockResolvedValue(undefined),
      }),
    };
    vi.spyOn(global, 'fetch').mockImplementationOnce((_url, init) => {
      activeFetchSignal = init?.signal as AbortSignal | undefined;
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'Content-Type': 'application/epub+zip' }),
        body: activeStreamBody,
      } as unknown as Response);
    });

    const extStreamRes = await fetchR2BookArchiveStream(84, 'epub', ac.signal);
    expect(extStreamRes.status).toBe('ok');
    if (extStreamRes.status === 'ok') {
      const reader = extStreamRes.stream.getReader();
      await reader.read(); // flushes initial header chunk
      const stalledPull = reader.read();
      const rejectExpect = expect(stalledPull).rejects.toThrow(/Aborted externally/);
      await Promise.resolve();
      await Promise.resolve();
      ac.abort();
      await rejectExpect;
      expect(activeFetchSignal?.aborted).toBe(true);
    }

    // 3. Per-chunk idle timeout aborts stalled pulls after R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS
    vi.useFakeTimers();
    try {
      let idleFetchSignal: AbortSignal | undefined;
      const idleStreamBody = {
        getReader: () => ({
          read: vi
            .fn()
            .mockResolvedValueOnce({ done: false, value: new Uint8Array([0x50, 0x4b, 0x03, 0x04]) })
            .mockImplementationOnce(
              () =>
                new Promise((_resolve, reject) => {
                  if (idleFetchSignal?.aborted) {
                    reject(new Error('Idle timeout abort'));
                    return;
                  }
                  idleFetchSignal?.addEventListener(
                    'abort',
                    () => reject(new Error('Idle timeout abort')),
                    { once: true }
                  );
                })
            ),
          cancel: vi.fn().mockResolvedValue(undefined),
        }),
      };
      vi.spyOn(global, 'fetch').mockImplementationOnce((_url, init) => {
        idleFetchSignal = init?.signal as AbortSignal | undefined;
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/epub+zip' }),
          body: idleStreamBody,
        } as unknown as Response);
      });

      const idleRes = await fetchR2BookArchiveStream(84, 'epub');
      expect(idleRes.status).toBe('ok');
      if (idleRes.status === 'ok') {
        const reader = idleRes.stream.getReader();
        await reader.read(); // flushes initialChunks
        const secondPull = reader.read();
        const rejectExpect = expect(secondPull).rejects.toThrow(/Idle timeout abort/);
        await vi.advanceTimersByTimeAsync(R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS + 10);
        await rejectExpect;
        expect(idleFetchSignal?.aborted).toBe(true);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('enforces isAllowedR2EndpointUrl SSRF allowlist and rejects non-JPEG cover payloads', async () => {
    expect(
      isAllowedR2EndpointUrl(
        'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/bookarium-assets/covers/1342.jpg'
      )
    ).toBe(true);
    expect(
      isAllowedR2EndpointUrl('http://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/b')
    ).toBe(false);
    expect(isAllowedR2EndpointUrl('https://evil.example.com/covers/1342.jpg')).toBe(false);
    expect(
      isAllowedR2EndpointUrl(
        'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com:8443/b'
      )
    ).toBe(false);

    vi.stubEnv('R2_ACCOUNT_ID', validEnv.R2_ACCOUNT_ID);
    vi.stubEnv('R2_BUCKET_NAME', validEnv.R2_BUCKET_NAME);
    vi.stubEnv('R2_ACCESS_KEY_ID', validEnv.R2_ACCESS_KEY_ID);
    vi.stubEnv('R2_SECRET_ACCESS_KEY', validEnv.R2_SECRET_ACCESS_KEY);
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      })
    );
    expect(await fetchR2CoverBytes(1342)).toMatchObject({ status: 'error' });
  });

  it('fetchR2BookTextStream validates gzip magic and non-HTML text before streaming and respects maxCacheChars', async () => {
    expect(await fetchR2BookTextStream(0)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookTextStream(1342)).toEqual({ status: 'unconfigured' });

    vi.stubEnv('R2_ACCOUNT_ID', validEnv.R2_ACCOUNT_ID);
    vi.stubEnv('R2_BUCKET_NAME', validEnv.R2_BUCKET_NAME);
    vi.stubEnv('R2_ACCESS_KEY_ID', validEnv.R2_ACCESS_KEY_ID);
    vi.stubEnv('R2_SECRET_ACCESS_KEY', validEnv.R2_SECRET_ACCESS_KEY);

    const sampleText = 'It is a truth universally acknowledged, that a single man in possession of a good fortune.';
    const gzipped = zlib.gzipSync(Buffer.from(sampleText, 'utf8'));
    const htmlGzipped = zlib.gzipSync(Buffer.from('<!doctype html><html><body>Outage</body></html>', 'utf8'));
    const onCompleteText = vi.fn();
    const skippedCacheCallback = vi.fn();

    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(htmlGzipped), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(gzipped), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(gzipped), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(gzipped), { status: 200 }));

    expect(await fetchR2BookTextStream(1342)).toEqual({ status: 'not_found' });
    expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error' });

    const okRes = await fetchR2BookTextStream(1342, undefined, {
      maxCacheChars: 500,
      onCompleteText,
    });
    expect(okRes.status).toBe('ok');
    if (okRes.status === 'ok') {
      const streamed = await new Response(okRes.stream).text();
      expect(streamed).toBe(sampleText);
    }
    expect(onCompleteText).toHaveBeenCalledWith(sampleText);

    // Oversized past maxCacheChars still streams completely while skipping cache buffering
    const uncachedRes = await fetchR2BookTextStream(1342, undefined, {
      maxCacheChars: 10,
      onCompleteText: skippedCacheCallback,
    });
    expect(uncachedRes.status).toBe('ok');
    if (uncachedRes.status === 'ok') {
      expect(await new Response(uncachedRes.stream).text()).toBe(sampleText);
    }
    expect(skippedCacheCallback).not.toHaveBeenCalled();

    // Stream cancellation cleans up cleanly without throwing
    const cancelRes = await fetchR2BookTextStream(1342);
    expect(cancelRes.status).toBe('ok');
    if (cancelRes.status === 'ok') {
      await cancelRes.stream.cancel();
    }
  });

  it('rejects non-R2 endpoints during request signing and rejects HTML/empty/whitespace gzip payloads', async () => {
    expect(() =>
      signR2GetRequest(
        {
          accountId: 'evil.example.com#',
          bucket: 'bookarium-assets',
          accessKeyId: 'ak',
          secretAccessKey: 'sk',
        },
        'books/1342.txt.gz'
      )
    ).toThrow(/Invalid R2 endpoint URL/i);

    stubValidR2Env();
    const emptyGzip = zlib.gzipSync(Buffer.alloc(0));
    const wsGzip = zlib.gzipSync(Buffer.from('   \n\t  ', 'utf8'));
    const htmlGzip = zlib.gzipSync(Buffer.from('<!doctype html><html><body>502</body></html>', 'utf8'));

    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array(emptyGzip), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(wsGzip), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(htmlGzip), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(emptyGzip), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(wsGzip), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(htmlGzip), {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      );

    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookText(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error' });
    expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error' });
  });

  it('logs sanitized structured JSON on R2 upstream HTTP errors without leaking signed URLs or secrets', async () => {
    stubValidR2Env();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('Forbidden', { status: 403 }));

    const res = await fetchR2BookText(1342);
    expect(res).toEqual({ status: 'error', reason: 'http_status', upstreamStatus: 403 });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const rawLog = String(errorSpy.mock.calls[0]?.[0]);
    const parsed = JSON.parse(rawLog) as Record<string, unknown>;
    expect(parsed).toEqual({
      level: 'error',
      event: 'r2.upstream_error',
      key: 'books/1342.txt.gz',
      reason: 'http_status',
      upstreamStatus: 403,
      message: 'R2 upstream error (http_status, HTTP 403) for books/1342.txt.gz',
    });
    expect(rawLog).not.toContain(validEnv.R2_SECRET_ACCESS_KEY);
    expect(rawLog).not.toContain('Authorization');
  });

  it('Batch D (SEC-M8): fetchR2BookTextStream enforces idle timeout and externalSignal abort teardown', async () => {
    stubValidR2Env();
    expect(R2_STREAM_IDLE_TIMEOUT_MS).toBe(15_000);
    const largeText = 'Pride and Prejudice. '.repeat(5000); // > 64 KiB so pull() stays open across multiple reads
    const gzipPayload = zlib.gzipSync(Buffer.from(largeText, 'utf8'));

    // 1. Mid-stream externalSignal abort errors the stream
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(gzipPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/gzip' },
      })
    );
    const abortController = new AbortController();
    const abortedStreamRes = await fetchR2BookTextStream(1342, abortController.signal, {
      streamIdleTimeoutMs: 5_000,
    });
    expect(abortedStreamRes.status).toBe('ok');
    if (abortedStreamRes.status === 'ok') {
      const reader = abortedStreamRes.stream.getReader();
      abortController.abort(new Error('client disconnect'));
      await expect(reader.read()).rejects.toThrow(/client disconnect/i);
    }

    // 2. Idle timeout errors slow-read streams automatically
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(gzipPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/gzip' },
      })
    );
    const idleStreamRes = await fetchR2BookTextStream(1342, undefined, {
      streamIdleTimeoutMs: 15,
    });
    expect(idleStreamRes.status).toBe('ok');
    if (idleStreamRes.status === 'ok') {
      await new Promise((resolve) => setTimeout(resolve, 40));
      const reader = idleStreamRes.stream.getReader();
      await expect(reader.read()).rejects.toThrow(/idle timeout/i);
    }
  });

  it('fetchR2DictionaryShard validates prefix, enforces decompression cap & plain-object JSON, and handles not_found/unconfigured', async () => {
    expect(MAX_R2_DICTIONARY_SHARD_BYTES).toBe(512 * 1024);
    expect(await fetchR2DictionaryShard('../bad')).toEqual({ status: 'not_found' });
    expect(await fetchR2DictionaryShard('al', { env: {} })).toEqual({ status: 'unconfigured' });

    const shardGz = zlib.gzipSync(
      Buffer.from(JSON.stringify({ alack: { pos: 'interj.', defs: ['Alas.', 'Woe.'] }, skip: 'bad' }))
    );
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(new Uint8Array(shardGz), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(zlib.gzipSync(Buffer.from('[]'))), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const ok = await fetchR2DictionaryShard('AL', { env: validEnv });
    expect(ok).toEqual({
      status: 'ok',
      entries: { alack: { pos: 'interj.', defs: ['Alas.', 'Woe.'] } },
    });
    expect(await fetchR2DictionaryShard('zx', { env: validEnv })).toEqual({ status: 'not_found' });
    expect(await fetchR2DictionaryShard('ab', { env: validEnv })).toMatchObject({
      status: 'error',
      reason: 'invalid_payload',
    });

    // Additional negative branches: 3xx redirect, 500 http_status, HTML payload, bad gzip magic bytes,
    // oversized buffer, empty/non-string defs filtering, and aborted/rejected fetch error
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } })
      )
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(
        new Response('<html>blocked</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x00, 0x01, 0x02]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array(MAX_R2_DICTIONARY_SHARD_BYTES + 16), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          new Uint8Array(
            zlib.gzipSync(
              Buffer.from(
                JSON.stringify({
                  badArr: { pos: 'n.', defs: 'not-array' },
                  emptyDefs: { pos: 'n.', defs: ['   '] },
                  noPos: { defs: ['Valid def without pos.'] },
                })
              )
            )
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockRejectedValueOnce(new Error('socket hang up'));

    expect(await fetchR2DictionaryShard('ba', { env: validEnv })).toMatchObject({
      status: 'error',
      reason: 'redirect_blocked',
    });
    expect(await fetchR2DictionaryShard('bb', { env: validEnv })).toMatchObject({
      status: 'error',
      reason: 'http_status',
    });
    expect(await fetchR2DictionaryShard('bc', { env: validEnv })).toMatchObject({
      status: 'error',
      reason: 'invalid_payload',
    });
    expect(await fetchR2DictionaryShard('bd', { env: validEnv })).toMatchObject({
      status: 'error',
      reason: 'invalid_payload',
    });
    expect(await fetchR2DictionaryShard('be', { env: validEnv })).toMatchObject({
      status: 'error',
      reason: 'oversized',
    });
    expect(await fetchR2DictionaryShard('bf', { env: validEnv })).toEqual({
      status: 'ok',
      entries: { noPos: { defs: ['Valid def without pos.'] } },
    });
    expect(await fetchR2DictionaryShard('bg', { env: validEnv })).toMatchObject({
      status: 'error',
    });
  });

  it('covers fetchR2BookTextStream payload validations, onCompleteText callback, stream idle timeout/cancel, and dictionary prefix/env guards', async () => {
    const validEnv = {
      R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      R2_BUCKET_NAME: 'bookarium-assets',
      R2_ACCESS_KEY_ID: 'test-key',
      R2_SECRET_ACCESS_KEY: 'test-secret',
    };
    expect(await fetchR2DictionaryShard('123', { env: validEnv })).toEqual({ status: 'not_found' });
    expect(await fetchR2DictionaryShard('ab', { env: {} })).toEqual({ status: 'unconfigured' });

    const { fetchR2BookTextStream } = await import('./r2-client');
    const origEnv = { ...process.env };
    Object.assign(process.env, validEnv);

    try {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(
          new Response('<html>error</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
        )
        .mockResolvedValueOnce(
          new Response(new Uint8Array([0x01, 0x02, 0x03]), {
            status: 200,
            headers: { 'Content-Type': 'application/octet-stream' },
          })
        )
        .mockResolvedValueOnce(
          new Response(new Uint8Array(zlib.gzipSync(Buffer.from(''))), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' },
          })
        )
        .mockResolvedValueOnce(
          new Response(new Uint8Array(zlib.gzipSync(Buffer.from('<!DOCTYPE html><html></html>'))), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' },
          })
        )
        .mockResolvedValueOnce(
          new Response(new Uint8Array(zlib.gzipSync(Buffer.from('Valid book prose content.'))), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' },
          })
        );

      expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error', reason: 'invalid_payload' });
      expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error', reason: 'invalid_payload' });
      expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error', reason: 'invalid_payload' });
      expect(await fetchR2BookTextStream(1342)).toMatchObject({ status: 'error', reason: 'invalid_payload' });

      const onComplete = vi.fn();
      const okRes = await fetchR2BookTextStream(1342, undefined, {
        maxCacheChars: 1000,
        onCompleteText: onComplete,
      });
      expect(okRes.status).toBe('ok');
      expect(onComplete).toHaveBeenCalledWith('Valid book prose content.');
      if (okRes.status === 'ok') {
        await okRes.stream.cancel();
      }
      fetchSpy.mockRestore();
    } finally {
      process.env = origEnv;
    }
  });

  it('hits exact 0-hit endpoint, full-stream close, idle timeout, abort, and dictionary timeout paths', async () => {
    const {
      isAllowedR2EndpointUrl,
      fetchR2BookTextStream,
    } = await import('./r2-client');
    const validEnv = {
      R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      R2_BUCKET_NAME: 'bookarium-assets',
      R2_ACCESS_KEY_ID: 'test-key',
      R2_SECRET_ACCESS_KEY: 'test-secret',
    };

    // L141, L149: empty and malformed endpoint URLs
    expect(isAllowedR2EndpointUrl('')).toBe(false);
    expect(isAllowedR2EndpointUrl('not-a-valid-url')).toBe(false);

    const origEnv = { ...process.env };
    Object.assign(process.env, validEnv);
    try {
      const gzValid = new Uint8Array(zlib.gzipSync(Buffer.from('Hello full stream!')));
      // 1. Read valid stream completely to done: true (hits close path)
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(gzValid, { status: 200, headers: { 'Content-Type': 'application/gzip' } })
      );
      const streamRes = await fetchR2BookTextStream(1342);
      expect(streamRes.status).toBe('ok');
      if (streamRes.status === 'ok') {
        const reader = streamRes.stream.getReader();
        const chunks: Uint8Array[] = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
        }
        expect(Buffer.concat(chunks).toString('utf8')).toBe('Hello full stream!');
      }

      // 2. Idle timeout fires when stream sits unread across chunks past streamIdleTimeoutMs
      const largeValid = new Uint8Array(zlib.gzipSync(Buffer.alloc(300_000, 0x61)));
      spy.mockResolvedValueOnce(
        new Response(largeValid, { status: 200, headers: { 'Content-Type': 'application/gzip' } })
      );
      const idleRes = await fetchR2BookTextStream(1342, undefined, { streamIdleTimeoutMs: 15 });
      expect(idleRes.status).toBe('ok');
      if (idleRes.status === 'ok') {
        const idleReader = idleRes.stream.getReader();
        await idleReader.read();
        await new Promise((r) => setTimeout(r, 35));
        // Second read drains any pre-pulled chunk; third read sees the idle timeout error
        await expect(
          (async () => {
            while (true) {
              const { done } = await idleReader.read();
              if (done) return;
            }
          })()
        ).rejects.toThrow(/idle timeout/i);
      }

      // 3. External AbortController cancels active multi-chunk stream cleanly
      const ac = new AbortController();
      spy.mockResolvedValueOnce(
        new Response(largeValid.slice(), { status: 200, headers: { 'Content-Type': 'application/gzip' } })
      );
      const abortRes = await fetchR2BookTextStream(1342, ac.signal, { streamIdleTimeoutMs: 5000 });
      expect(abortRes.status).toBe('ok');
      ac.abort(new Error('Client left'));
      if (abortRes.status === 'ok') {
        const abortReader = abortRes.stream.getReader();
        await expect(
          (async () => {
            while (true) {
              const { done } = await abortReader.read();
              if (done) return;
            }
          })()
        ).rejects.toThrow(/Client left/);
      }

      // 4. Timeout callback fires on dictionary shard helper (L1031)
      const hangingFetch = (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        });
      spy.mockImplementation(hangingFetch);
      expect(await fetchR2DictionaryShard('ab', { env: validEnv, timeoutMs: 10 })).toMatchObject({
        status: 'error',
      });
      spy.mockRestore();
    } finally {
      process.env = origEnv;
    }
  });
});
