/**
 * @module src/lib/r2-client
 * @scope Server-only Cloudflare R2 S3-compatible AWS SigV4 fetch, HEAD existence check, bounded archive stream (`books/<id>.epub`, `books/<id>.html.zip`), and gzip decompression client for private book texts (`books/<id>.txt.gz`) and cover artwork (`covers/<id>.jpg`).
 * @invariant Never expose `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, or `R2_SECRET_ACCESS_KEY` to client bundles, validate `accountId` and `bucket` identifiers before URL construction, enforce `isAllowedR2EndpointUrl()` and `redirect: 'manual'` on all outbound R2 requests, cancel unconsumed `GET` response bodies (`cancelUnreadBody`) on rejected status/HTML/size exits to prevent Undici socket leaks, keep `externalSignal` active alongside per-chunk `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS` (`20s`) / `R2_STREAM_IDLE_TIMEOUT_MS` (`15s`) guards inside `fetchR2BookArchiveStream` and `fetchR2BookTextStream` (releasing `payloadRef`, timers, and abort listeners on close, error, or cancel), and bound streamed cover payloads (`MAX_R2_COVER_BYTES` with `0xFF 0xD8 0xFF` JPEG magic-byte verification), gzip decompression output (`MAX_R2_BOOK_BYTES` via `gunzipBounded` pre-header validation before chunked `64 KiB` `ReadableStream` output in `fetchR2BookTextStream`), dictionary prefix shards (`MAX_R2_DICTIONARY_SHARD_BYTES` with strict `/^[a-z]{1,2}$/` prefix validation and plain-object JSON checking in `fetchR2DictionaryShard`), and streamed EPUB/HTML-ZIP archives (`MAX_R2_ARCHIVE_BYTES` with `PK\x03\x04` magic-byte pre-validation).
 * @invariant Return explicit `'unconfigured'` status when `R2_*` credentials are absent so local unconfigured environments fail closed predictably (`404`/`503`) without unhandled configuration errors or Project Gutenberg fallbacks, and emit sanitized structured JSON error diagnostics (`reason`, `upstreamStatus`) without logging signed URLs or credentials.
 * @rationale Using built-in `node:crypto` AWS Signature V4 signing and bounded `node:zlib` `gunzip` keeps R2 reads completely dependency-free, fast on serverless Node runtimes, and resilient against decompression bombs or open redirects.
 * @adr ADR-016, ADR-082, ADR-084, ADR-089
 */

import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { reportServerError } from '@/lib/server-error-reporter';
import type { DictionaryShardEntry, DictionaryShardMap } from '@/lib/dictionary-lookup';

export const MAX_R2_BOOK_BYTES = 15 * 1024 * 1024;
const MAX_R2_BOOK_GZIP_BYTES = MAX_R2_BOOK_BYTES;
export const MAX_R2_ARCHIVE_BYTES = 25 * 1024 * 1024;
export const MAX_R2_COVER_BYTES = 2 * 1024 * 1024;
export const MAX_R2_DICTIONARY_SHARD_BYTES = 512 * 1024;
export const R2_DEFAULT_TIMEOUT_MS = 10_000;
export const R2_STREAM_IDLE_TIMEOUT_MS = 15_000;
export const R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS = 20_000;
const MAX_R2_BOOK_ID = 10_000_000;

function isValidR2BookId(bookId: number): boolean {
  return Number.isInteger(bookId) && bookId > 0 && bookId <= MAX_R2_BOOK_ID;
}

const R2_ACCOUNT_ID_REGEX = /^[a-z0-9]{16,64}$/i;
const R2_BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const EMPTY_PAYLOAD_SHA256 = 'UNSIGNED-PAYLOAD';

export interface R2ClientConfig {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export type R2ErrorReason =
  | 'timeout'
  | 'http_status'
  | 'oversized'
  | 'invalid_payload'
  | 'redirect_blocked'
  | 'network';

export interface R2ErrorResult {
  status: 'error';
  reason?: R2ErrorReason;
  upstreamStatus?: number;
}

function logR2UpstreamError(
  objectKey: string,
  reason: R2ErrorReason,
  upstreamStatus?: number
): void {
  reportServerError({
    event: 'r2.upstream_error',
    key: objectKey,
    reason,
    ...(typeof upstreamStatus === 'number' ? { upstreamStatus } : {}),
    message:
      typeof upstreamStatus === 'number'
        ? `R2 upstream error (${reason}, HTTP ${upstreamStatus}) for ${objectKey}`
        : `R2 upstream error (${reason}) for ${objectKey}`,
  });
}

export type R2CoverFetchResult =
  | { status: 'ok'; bytes: ArrayBuffer; contentType: string }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult;

export type R2BookTextFetchResult =
  | { status: 'ok'; text: string }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult;

export type R2BookTextStreamFetchResult =
  | { status: 'ok'; stream: ReadableStream<Uint8Array>; contentLength: null }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult;

export interface R2BookTextStreamOptions {
  maxCacheChars?: number;
  onCompleteText?: (fullText: string) => void;
  streamIdleTimeoutMs?: number;
}

export function isHtmlPayload(contentType: string | null | undefined, bodySnippet?: string): boolean {
  const normalizedType = (contentType || '').trim().toLowerCase();
  if (normalizedType.includes('text/html') || normalizedType.includes('application/xhtml+xml')) {
    return true;
  }
  if (!bodySnippet) return false;
  const trimmed = bodySnippet.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<p>the document has moved') ||
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head')
  );
}

export function getR2Config(env: Record<string, string | undefined> = process.env): R2ClientConfig | null {
  const accountId = (env.R2_ACCOUNT_ID || '').trim();
  const bucket = (env.R2_BUCKET_NAME || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || '').trim();

  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  if (
    !R2_ACCOUNT_ID_REGEX.test(accountId) ||
    !R2_BUCKET_NAME_REGEX.test(bucket) ||
    bucket.includes('..')
  ) {
    return null;
  }

  return {
    accountId: accountId.toLowerCase(),
    bucket,
    accessKeyId,
    secretAccessKey,
  };
}

export function isR2Configured(env: Record<string, string | undefined> = process.env): boolean {
  return getR2Config(env) !== null;
}

export function isAllowedR2EndpointUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
      return false;
    }
    return /^[a-z0-9]{16,64}\.r2\.cloudflarestorage\.com$/.test(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function encodeRfc3986Segment(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function signR2MethodRequest(
  method: 'GET' | 'HEAD',
  config: R2ClientConfig,
  objectKey: string,
  now: Date = new Date()
): { url: string; headers: Record<string, string> } {
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const normalizedKey = objectKey.replace(/^\/+/, '');
  const encodedKey = normalizedKey.split('/').map(encodeRfc3986Segment).join('/');
  const canonicalUri = `/${encodeRfc3986Segment(config.bucket)}/${encodedKey}`;

  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${EMPTY_PAYLOAD_SHA256}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    EMPTY_PAYLOAD_SHA256,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, 'auto');
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const targetUrl = new URL(canonicalUri, `https://${host}`).toString();
  if (!isAllowedR2EndpointUrl(targetUrl)) {
    throw new Error('Invalid R2 endpoint URL.');
  }

  return {
    url: targetUrl,
    headers: {
      'x-amz-date': amzDate,
      'x-amz-content-sha256': EMPTY_PAYLOAD_SHA256,
      Authorization: authorization,
    },
  };
}

export function signR2GetRequest(
  config: R2ClientConfig,
  objectKey: string,
  now: Date = new Date()
): { url: string; headers: Record<string, string> } {
  return signR2MethodRequest('GET', config, objectKey, now);
}

export function signR2HeadRequest(
  config: R2ClientConfig,
  objectKey: string,
  now: Date = new Date()
): { url: string; headers: Record<string, string> } {
  return signR2MethodRequest('HEAD', config, objectKey, now);
}

function cancelUnreadBody(response: Response | null | undefined): void {
  try {
    if (response?.body && typeof response.body.cancel === 'function') {
      void response.body.cancel().catch(() => {});
    }
  } catch {
    // Ignore stream cancellation cleanup failures on already closed responses
  }
}

async function readBoundedArrayBuffer(
  response: Response,
  maxBytes: number,
  controller: AbortController
): Promise<ArrayBuffer | null> {
  const contentLengthHeader = response.headers?.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      cancelUnreadBody(response);
      return null;
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          controller.abort();
          try {
            void reader.cancel().catch(() => {});
          } catch {
            // Ignore reader cancel cleanup failures
          }
          return null;
        }
        chunks.push(value);
      }
    }

    if (totalBytes === 0) return null;

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged.buffer;
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > maxBytes) {
    return null;
  }
  return buffer;
}

function gunzipBounded(compressed: Buffer, maxOutputLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zlib.gunzip(compressed, { maxOutputLength }, (err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(result);
    });
  });
}

type SignedR2ExecuteResult =
  | {
      status: 'ok';
      response: Response;
      contentType: string;
      controller: AbortController;
      clearHeaderTimeout: () => void;
      detachExternalSignal: () => void;
      cleanup: () => void;
    }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult;

async function executeSignedR2Request(options: {
  method: 'GET' | 'HEAD';
  objectKey: string;
  timeoutMs: number;
  externalSignal?: AbortSignal;
}): Promise<SignedR2ExecuteResult> {
  const { method, objectKey, timeoutMs, externalSignal } = options;
  const config = getR2Config();
  if (!config) {
    return { status: 'unconfigured' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  const clearHeaderTimeout = () => {
    clearTimeout(timeoutId);
  };
  const detachExternalSignal = () => {
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };
  const cleanup = () => {
    clearHeaderTimeout();
    detachExternalSignal();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      cleanup();
      logR2UpstreamError(objectKey, 'timeout');
      return { status: 'error', reason: 'timeout' };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const { url, headers } =
      method === 'HEAD'
        ? signR2HeadRequest(config, objectKey)
        : signR2GetRequest(config, objectKey);
    if (!isAllowedR2EndpointUrl(url)) {
      cleanup();
      logR2UpstreamError(objectKey, 'invalid_payload');
      return { status: 'error', reason: 'invalid_payload' };
    }
    const response = await fetch(url, {
      method,
      headers,
      redirect: 'manual',
      signal: controller.signal,
    });

    if (response.status === 404) {
      cancelUnreadBody(response);
      cleanup();
      return { status: 'not_found' };
    }

    if (response.status >= 300 && response.status < 400) {
      cancelUnreadBody(response);
      cleanup();
      logR2UpstreamError(objectKey, 'redirect_blocked', response.status);
      return { status: 'error', reason: 'redirect_blocked', upstreamStatus: response.status };
    }

    if (!response.ok) {
      cancelUnreadBody(response);
      cleanup();
      logR2UpstreamError(objectKey, 'http_status', response.status);
      return { status: 'error', reason: 'http_status', upstreamStatus: response.status };
    }

    const contentType = (response.headers?.get('content-type') || '').trim();
    if (isHtmlPayload(contentType)) {
      cancelUnreadBody(response);
      cleanup();
      logR2UpstreamError(objectKey, 'invalid_payload', response.status);
      return { status: 'error', reason: 'invalid_payload', upstreamStatus: response.status };
    }

    return {
      status: 'ok',
      response,
      contentType,
      controller,
      clearHeaderTimeout,
      detachExternalSignal,
      cleanup,
    };
  } catch (err) {
    cleanup();
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'));
    const reason: R2ErrorReason = isTimeout ? 'timeout' : 'network';
    logR2UpstreamError(objectKey, reason);
    return { status: 'error', reason };
  }
}

async function fetchSignedR2Object(
  objectKey: string,
  maxBytes: number,
  externalSignal?: AbortSignal
): Promise<
  | { status: 'ok'; bytes: ArrayBuffer; contentType: string }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult
> {
  const reqResult = await executeSignedR2Request({
    method: 'GET',
    objectKey,
    timeoutMs: R2_DEFAULT_TIMEOUT_MS,
    externalSignal,
  });
  if (reqResult.status !== 'ok') {
    return reqResult;
  }

  try {
    const bytes = await readBoundedArrayBuffer(
      reqResult.response,
      maxBytes,
      reqResult.controller
    );
    if (!bytes) {
      const reason: R2ErrorReason = reqResult.controller.signal.aborted
        ? 'oversized'
        : 'invalid_payload';
      logR2UpstreamError(objectKey, reason);
      return { status: 'error', reason };
    }

    return { status: 'ok', bytes, contentType: reqResult.contentType };
  } catch (err) {
    const isTimeout =
      reqResult.controller.signal.aborted ||
      (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'));
    const reason: R2ErrorReason = isTimeout ? 'timeout' : 'network';
    logR2UpstreamError(objectKey, reason);
    return { status: 'error', reason };
  } finally {
    reqResult.cleanup();
  }
}

/**
 * Checks via signed AWS SigV4 `HEAD` request whether a volume's JPEG cover exists in R2.
 */
export async function headR2CoverExists(
  bookId: number,
  externalSignal?: AbortSignal
): Promise<'ok' | 'not_found' | 'unconfigured' | 'error'> {
  if (!isValidR2BookId(bookId)) {
    return 'error';
  }

  const reqResult = await executeSignedR2Request({
    method: 'HEAD',
    objectKey: `covers/${Math.trunc(bookId)}.jpg`,
    timeoutMs: Math.min(R2_DEFAULT_TIMEOUT_MS, 4000),
    externalSignal,
  });
  if (reqResult.status === 'ok') {
    reqResult.cleanup();
    return 'ok';
  }
  return reqResult.status;
}

export async function fetchR2CoverBytes(
  bookId: number,
  signal?: AbortSignal
): Promise<R2CoverFetchResult> {
  if (!isValidR2BookId(bookId)) {
    return { status: 'error' };
  }

  const result = await fetchSignedR2Object(`covers/${Math.trunc(bookId)}.jpg`, MAX_R2_COVER_BYTES, signal);
  if (result.status !== 'ok') {
    return result;
  }

  const snippet = new TextDecoder('utf-8').decode(new Uint8Array(result.bytes, 0, Math.min(256, result.bytes.byteLength)));
  if (isHtmlPayload(result.contentType, snippet)) {
    logR2UpstreamError(`covers/${Math.trunc(bookId)}.jpg`, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  const view = new Uint8Array(result.bytes);
  if (view.byteLength < 3 || view[0] !== 0xff || view[1] !== 0xd8 || view[2] !== 0xff) {
    logR2UpstreamError(`covers/${Math.trunc(bookId)}.jpg`, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  return result;
}

export type R2BookArchiveStreamResult =
  | {
      status: 'ok';
      stream: ReadableStream<Uint8Array>;
      contentType: 'application/epub+zip' | 'application/zip';
      contentLength: number | null;
    }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult;

function isValidZipLeadingBytes(chunk: Uint8Array): boolean {
  return (
    chunk.byteLength >= 4 &&
    chunk[0] === 0x50 &&
    chunk[1] === 0x4b &&
    chunk[2] === 0x03 &&
    chunk[3] === 0x04
  );
}

/**
 * Streams a validated `.epub` or `.html.zip` archive directly from private Cloudflare R2
 * with ZIP magic-byte pre-validation and a strict `MAX_R2_ARCHIVE_BYTES` ceiling.
 */
export async function fetchR2BookArchiveStream(
  bookId: number,
  archiveType: 'epub' | 'html_zip',
  externalSignal?: AbortSignal
): Promise<R2BookArchiveStreamResult> {
  if (!isValidR2BookId(bookId)) {
    return { status: 'error' };
  }

  const normalizedId = Math.trunc(bookId);
  const objectKey =
    archiveType === 'epub'
      ? `books/${normalizedId}.epub`
      : `books/${normalizedId}.html.zip`;
  const responseMime: 'application/epub+zip' | 'application/zip' =
    archiveType === 'epub' ? 'application/epub+zip' : 'application/zip';

  const reqResult = await executeSignedR2Request({
    method: 'GET',
    objectKey,
    timeoutMs: R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS,
    externalSignal,
  });

  if (reqResult.status !== 'ok') {
    return reqResult;
  }

  const rawLengthHeader = reqResult.response.headers?.get('content-length');
  let contentLength: number | null = null;
  if (rawLengthHeader) {
    const parsedLength = Number(rawLengthHeader);
    if (!Number.isFinite(parsedLength) || parsedLength <= 0 || parsedLength > MAX_R2_ARCHIVE_BYTES) {
      cancelUnreadBody(reqResult.response);
      reqResult.cleanup();
      logR2UpstreamError(objectKey, parsedLength > MAX_R2_ARCHIVE_BYTES ? 'oversized' : 'invalid_payload');
      return {
        status: 'error',
        reason: parsedLength > MAX_R2_ARCHIVE_BYTES ? 'oversized' : 'invalid_payload',
      };
    }
    contentLength = Math.trunc(parsedLength);
  }

  if (!reqResult.response.body) {
    reqResult.cleanup();
    logR2UpstreamError(objectKey, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  const reader = reqResult.response.body.getReader();
  const initialChunks: Uint8Array[] = [];
  let initialBytes = 0;

  try {
    while (initialBytes < 4) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        initialChunks.push(value);
        initialBytes += value.byteLength;
        if (initialBytes > MAX_R2_ARCHIVE_BYTES) {
          reqResult.controller.abort();
          try {
            void reader.cancel().catch(() => {});
          } catch {
            // Ignore reader cancel cleanup failures
          }
          reqResult.cleanup();
          logR2UpstreamError(objectKey, 'oversized');
          return { status: 'error', reason: 'oversized' };
        }
      }
    }

    if (initialBytes < 4) {
      try {
        void reader.cancel().catch(() => {});
      } catch {
        // Ignore reader cancel cleanup failures
      }
      reqResult.cleanup();
      logR2UpstreamError(objectKey, 'invalid_payload');
      return { status: 'error', reason: 'invalid_payload' };
    }

    const headerProbe = new Uint8Array(4);
    let copied = 0;
    for (const c of initialChunks) {
      const take = Math.min(4 - copied, c.byteLength);
      headerProbe.set(c.subarray(0, take), copied);
      copied += take;
      if (copied >= 4) break;
    }

    if (!isValidZipLeadingBytes(headerProbe)) {
      reqResult.controller.abort();
      try {
        void reader.cancel().catch(() => {});
      } catch {
        // Ignore reader cancel cleanup failures
      }
      reqResult.cleanup();
      logR2UpstreamError(objectKey, 'invalid_payload');
      return { status: 'error', reason: 'invalid_payload' };
    }
  } catch (err) {
    reqResult.controller.abort();
    try {
      void reader.cancel().catch(() => {});
    } catch {
      // Ignore reader cancel cleanup failures
    }
    reqResult.cleanup();
    const isAbort = err instanceof Error && err.name === 'AbortError';
    logR2UpstreamError(objectKey, isAbort ? 'timeout' : 'network');
    return { status: 'error', reason: isAbort ? 'timeout' : 'network' };
  }

  // Clear initial header timeout while preserving externalSignal abort propagation during active streaming
  reqResult.clearHeaderTimeout();
  let totalStreamedBytes = initialBytes;
  let headFlushed = false;

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!headFlushed) {
        headFlushed = true;
        for (const chunk of initialChunks) {
          controller.enqueue(chunk);
        }
        return;
      }

      const idleTimeoutId = setTimeout(() => {
        reqResult.controller.abort();
      }, R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS);

      try {
        const { done, value } = await reader.read();
        if (done) {
          reqResult.detachExternalSignal();
          controller.close();
          return;
        }
        if (value && value.byteLength > 0) {
          totalStreamedBytes += value.byteLength;
          if (totalStreamedBytes > MAX_R2_ARCHIVE_BYTES) {
            reqResult.controller.abort();
            reqResult.detachExternalSignal();
            try {
              void reader.cancel().catch(() => {});
            } catch {
              // Ignore reader cancel cleanup failures
            }
            logR2UpstreamError(objectKey, 'oversized');
            controller.error(new Error('Archive exceeded MAX_R2_ARCHIVE_BYTES'));
            return;
          }
          controller.enqueue(value);
        }
      } catch (err) {
        reqResult.controller.abort();
        reqResult.detachExternalSignal();
        const isAbort = err instanceof Error && err.name === 'AbortError';
        logR2UpstreamError(objectKey, isAbort ? 'timeout' : 'network');
        controller.error(err instanceof Error ? err : new Error('R2 archive stream error'));
      } finally {
        clearTimeout(idleTimeoutId);
      }
    },
    async cancel() {
      reqResult.controller.abort();
      reqResult.detachExternalSignal();
      try {
        await reader.cancel();
      } catch {
        // Ignore reader cancel cleanup failures
      }
    },
  });

  return {
    status: 'ok',
    stream,
    contentType: responseMime,
    contentLength,
  };
}

/**
 * Probes Cloudflare R2 via signed `HEAD` requests to discover whether an `.epub` or `.html.zip`
 * fallback archive exists when `books/<id>.txt.gz` is absent.
 */
export async function headR2AvailableArchiveFormat(
  bookId: number,
  externalSignal?: AbortSignal
): Promise<'epub' | 'html_zip' | null> {
  if (!isValidR2BookId(bookId)) {
    return null;
  }

  const normalizedId = Math.trunc(bookId);
  const candidates: Array<{ format: 'epub' | 'html_zip'; key: string }> = [
    { format: 'epub', key: `books/${normalizedId}.epub` },
    { format: 'html_zip', key: `books/${normalizedId}.html.zip` },
  ];

  for (const candidate of candidates) {
    const reqResult = await executeSignedR2Request({
      method: 'HEAD',
      objectKey: candidate.key,
      timeoutMs: Math.min(R2_DEFAULT_TIMEOUT_MS, 4000),
      externalSignal,
    });
    if (reqResult.status === 'ok') {
      reqResult.cleanup();
      return candidate.format;
    }
    if (reqResult.status === 'unconfigured') {
      return null;
    }
  }

  return null;
}

export async function fetchR2BookText(
  bookId: number,
  signal?: AbortSignal
): Promise<R2BookTextFetchResult> {
  if (!isValidR2BookId(bookId)) {
    return { status: 'error' };
  }

  const result = await fetchSignedR2Object(
    `books/${Math.trunc(bookId)}.txt.gz`,
    MAX_R2_BOOK_BYTES,
    signal
  );
  if (result.status !== 'ok') {
    return result;
  }

  try {
    const decompressed = await gunzipBounded(Buffer.from(result.bytes), MAX_R2_BOOK_BYTES);
    const text = new TextDecoder('utf-8').decode(decompressed);
    if (!text.trim() || isHtmlPayload('text/plain', text.slice(0, 512))) {
      logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, 'invalid_payload');
      return { status: 'error', reason: 'invalid_payload' };
    }
    return { status: 'ok', text };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const reason: R2ErrorReason = code === 'ERR_BUFFER_TOO_LARGE' ? 'oversized' : 'invalid_payload';
    logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, reason);
    return { status: 'error', reason };
  }
}

function isValidGzipLeadingBytes(chunk: Uint8Array): boolean {
  return chunk.byteLength >= 2 && chunk[0] === 0x1f && chunk[1] === 0x8b;
}

const R2_TEXT_STREAM_CHUNK_BYTES = 64 * 1024;

/**
 * Validates and gunzips `books/<id>.txt.gz` with a strict `MAX_R2_BOOK_BYTES` decompression-bomb
 * ceiling *before* emitting HTTP `200` headers (so oversized/corrupt payloads fail closed with `502`),
 * then streams the verified UTF-8 bytes in `64 KiB` `ReadableStream` chunks to bypass Vercel's
 * `4.5 MB` buffered response limit without manual `Content-Encoding: gzip` passthrough.
 */
export async function fetchR2BookTextStream(
  bookId: number,
  externalSignal?: AbortSignal,
  options?: R2BookTextStreamOptions
): Promise<R2BookTextStreamFetchResult> {
  if (!isValidR2BookId(bookId)) {
    return { status: 'error' };
  }

  const result = await fetchSignedR2Object(
    `books/${Math.trunc(bookId)}.txt.gz`,
    MAX_R2_BOOK_GZIP_BYTES,
    externalSignal
  );
  if (result.status !== 'ok') {
    return result;
  }

  if (isHtmlPayload(result.contentType)) {
    logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  const compressedView = new Uint8Array(result.bytes);
  if (!isValidGzipLeadingBytes(compressedView)) {
    logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  let decompressed: Buffer;
  try {
    decompressed = await gunzipBounded(Buffer.from(result.bytes), MAX_R2_BOOK_BYTES);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const reason: R2ErrorReason = code === 'ERR_BUFFER_TOO_LARGE' ? 'oversized' : 'invalid_payload';
    logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, reason);
    return { status: 'error', reason };
  }

  if (decompressed.byteLength === 0) {
    logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  const probeSlice = new TextDecoder('utf-8').decode(
    decompressed.subarray(0, Math.min(512, decompressed.byteLength))
  );
  if (!probeSlice.trim() || isHtmlPayload('text/plain', probeSlice)) {
    logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, 'invalid_payload');
    return { status: 'error', reason: 'invalid_payload' };
  }

  const maxCacheChars =
    typeof options?.maxCacheChars === 'number' && options.maxCacheChars > 0
      ? options.maxCacheChars
      : 0;
  if (
    options?.onCompleteText &&
    maxCacheChars > 0 &&
    decompressed.byteLength <= maxCacheChars * 4
  ) {
    const fullText = new TextDecoder('utf-8').decode(decompressed);
    if (!fullText.trim()) {
      return { status: 'error' };
    }
    if (fullText.length <= maxCacheChars) {
      options.onCompleteText(fullText);
    }
  }

  const idleTimeoutMs =
    typeof options?.streamIdleTimeoutMs === 'number' && options.streamIdleTimeoutMs > 0
      ? options.streamIdleTimeoutMs
      : R2_STREAM_IDLE_TIMEOUT_MS;
  let payloadRef: Uint8Array | null = new Uint8Array(
    decompressed.buffer,
    decompressed.byteOffset,
    decompressed.byteLength
  );
  let offset = 0;
  let streamClosed = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const cleanup = () => {
    clearIdleTimer();
    payloadRef = null;
    if (onAbort && externalSignal) {
      externalSignal.removeEventListener('abort', onAbort);
      onAbort = null;
    }
  };

  const armIdleTimer = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      if (streamClosed) return;
      streamClosed = true;
      cleanup();
      logR2UpstreamError(`books/${Math.trunc(bookId)}.txt.gz`, 'timeout');
      controller.error(new Error('R2 text stream idle timeout exceeded.'));
    }, idleTimeoutMs);
    if (typeof idleTimer === 'object' && idleTimer !== null && 'unref' in idleTimer) {
      (idleTimer as { unref?: () => void }).unref?.();
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (externalSignal?.aborted) {
        streamClosed = true;
        cleanup();
        controller.error(externalSignal.reason ?? new Error('R2 text stream aborted.'));
        return;
      }
      if (externalSignal) {
        onAbort = () => {
          if (streamClosed) return;
          streamClosed = true;
          cleanup();
          controller.error(externalSignal.reason ?? new Error('R2 text stream aborted.'));
        };
        externalSignal.addEventListener('abort', onAbort, { once: true });
      }
      armIdleTimer(controller);
    },
    pull(controller) {
      if (streamClosed || !payloadRef) {
        return;
      }
      armIdleTimer(controller);
      if (offset >= payloadRef.byteLength) {
        streamClosed = true;
        cleanup();
        controller.close();
        return;
      }
      const end = Math.min(offset + R2_TEXT_STREAM_CHUNK_BYTES, payloadRef.byteLength);
      const chunk = payloadRef.subarray(offset, end);
      offset = end;
      controller.enqueue(chunk);
      if (offset >= payloadRef.byteLength) {
        streamClosed = true;
        cleanup();
        controller.close();
      }
    },
    cancel() {
      streamClosed = true;
      cleanup();
    },
  });

  return {
    status: 'ok',
    stream,
    contentLength: null,
  };
}

export type R2DictionaryShardFetchResult =
  | { status: 'ok'; entries: DictionaryShardMap }
  | { status: 'not_found' }
  | { status: 'unconfigured' }
  | R2ErrorResult;

const R2_DICTIONARY_PREFIX_REGEX = /^[a-z]{1,2}$/;

/**
 * Fetches and validates a bounded gzipped 2-letter English dictionary shard
 * (`dict/en/<prefix>.json.gz`) from private Cloudflare R2.
 */
export async function fetchR2DictionaryShard(
  prefix: string,
  options: { timeoutMs?: number; env?: Record<string, string | undefined> } = {}
): Promise<R2DictionaryShardFetchResult> {
  const normalizedPrefix = typeof prefix === 'string' ? prefix.trim().toLowerCase() : '';
  if (!R2_DICTIONARY_PREFIX_REGEX.test(normalizedPrefix)) {
    return { status: 'not_found' };
  }

  const config = getR2Config(options.env ?? process.env);
  if (!config) {
    return { status: 'unconfigured' };
  }

  const objectKey = `dict/en/${normalizedPrefix}.json.gz`;
  const timeoutMs = options.timeoutMs ?? R2_DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const signed = signR2GetRequest(config, objectKey);
    const response = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      redirect: 'manual',
      signal: controller.signal,
    });

    if (response.status >= 300 && response.status < 400) {
      cancelUnreadBody(response);
      logR2UpstreamError(objectKey, 'redirect_blocked', response.status);
      return { status: 'error', reason: 'redirect_blocked', upstreamStatus: response.status };
    }
    if (response.status === 404) {
      cancelUnreadBody(response);
      return { status: 'not_found' };
    }
    if (!response.ok) {
      cancelUnreadBody(response);
      logR2UpstreamError(objectKey, 'http_status', response.status);
      return { status: 'error', reason: 'http_status', upstreamStatus: response.status };
    }

    const contentType = response.headers?.get('content-type');
    if (isHtmlPayload(contentType)) {
      cancelUnreadBody(response);
      logR2UpstreamError(objectKey, 'invalid_payload', response.status);
      return { status: 'error', reason: 'invalid_payload', upstreamStatus: response.status };
    }

    const rawBuffer = await readBoundedArrayBuffer(response, MAX_R2_DICTIONARY_SHARD_BYTES, controller);
    if (!rawBuffer) {
      logR2UpstreamError(objectKey, 'oversized', response.status);
      return { status: 'error', reason: 'oversized', upstreamStatus: response.status };
    }

    const gzBytes = Buffer.from(rawBuffer);
    if (gzBytes.byteLength < 2 || gzBytes[0] !== 0x1f || gzBytes[1] !== 0x8b) {
      logR2UpstreamError(objectKey, 'invalid_payload', response.status);
      return { status: 'error', reason: 'invalid_payload', upstreamStatus: response.status };
    }

    const decompressed = await gunzipBounded(gzBytes, MAX_R2_DICTIONARY_SHARD_BYTES);
    const parsed: unknown = JSON.parse(decompressed.toString('utf-8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      logR2UpstreamError(objectKey, 'invalid_payload', response.status);
      return { status: 'error', reason: 'invalid_payload', upstreamStatus: response.status };
    }

    const entries: DictionaryShardMap = Object.create(null) as DictionaryShardMap;
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const candidate = val as { pos?: unknown; defs?: unknown };
      if (!Array.isArray(candidate.defs)) continue;
      const defs = candidate.defs
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .slice(0, 3);
      if (defs.length === 0) continue;
      const entry: DictionaryShardEntry = { defs };
      if (typeof candidate.pos === 'string' && candidate.pos.trim()) {
        entry.pos = candidate.pos.trim().slice(0, 24);
      }
      entries[key] = entry;
    }

    return { status: 'ok', entries };
  } catch (err) {
    const isTimeout =
      controller.signal.aborted || (err instanceof Error && err.name === 'AbortError');
    logR2UpstreamError(objectKey, isTimeout ? 'timeout' : 'network');
    return { status: 'error', reason: isTimeout ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timeoutId);
  }
}
