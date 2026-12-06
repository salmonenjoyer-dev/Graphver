import { isFormatId, type ShareState } from './types';

/**
 * Share links travel in the URL, so the decoded document is capped. A crafted
 * `#d=` payload can otherwise expand to hundreds of megabytes during inflate.
 */
const MAX_SHARE_BYTES = 1024 * 1024;
const MAX_PAYLOAD_CHARS = 4_000_000;
/** Base64url without padding, the only body shape `encodeShare` produces. */
const BASE64URL = /^[A-Za-z0-9_-]*$/;
const SHARE_FORMAT_VERSION = 1;

/**
 * Why a share payload cannot be opened. Each reason has its own copy so the
 * reader learns whether the link was cut short, damaged, too new, compressed
 * with something this browser cannot read, or simply too big.
 */
export type ShareFailureReason =
  | 'no-payload'
  | 'truncated'
  | 'corrupt'
  | 'unsupported-version'
  | 'unsupported-compression'
  | 'too-large';

export type ShareDecodeResult =
  | { ok: true; share: ShareState }
  | { ok: false; reason: ShareFailureReason };

export interface ShareFailureCopy {
  /** One sentence naming what is wrong with this link. */
  title: string;
  /** What the reader can do about it, without implying the drawing opened. */
  detail: string;
}

const SHARE_FAILURE_COPY: Record<ShareFailureReason, ShareFailureCopy> = {
  'no-payload': {
    title: 'This link has no drawing in it.',
    detail:
      'The address reached Graphver without a share payload, so there is nothing to unpack. The app that sent it may have cut the link short: ask the sender to copy the whole link again.',
  },
  truncated: {
    title: 'This link looks cut short.',
    detail:
      'The drawing inside the link stops partway, so Graphver cannot rebuild it. Chat apps and form fields often truncate long URLs: ask the sender to send the whole link, or an SVG or PNG instead.',
  },
  corrupt: {
    title: 'This share link is damaged.',
    detail:
      'The drawing inside the link is scrambled, so Graphver cannot rebuild it. Ask the sender to copy the whole link again, or to send an SVG or PNG instead.',
  },
  'unsupported-version': {
    title: 'This link was made by a different version of Graphver.',
    detail:
      'The link carries a share format this copy of Graphver does not know, so nothing was opened. Update Graphver and try again, or ask the sender for a fresh link.',
  },
  'unsupported-compression': {
    title: 'This link uses a compression this copy of Graphver cannot open.',
    detail:
      'The drawing was packed with a method this browser does not support. Open the link in an up-to-date browser, or ask the sender for a fresh link.',
  },
  'too-large': {
    title: 'This share link is too large to open.',
    detail:
      "The drawing inside the link is bigger than Graphver's 1 MB share limit, so it was not unpacked. Ask the sender for a smaller diagram, or for an SVG or PNG export.",
  },
};

export function shareFailureCopy(reason: ShareFailureReason): ShareFailureCopy {
  return SHARE_FAILURE_COPY[reason];
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

/** A one-chunk byte stream; not every runtime gives `Blob` a `.stream()`. */
function byteStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/**
 * The stream types say the codec's writable side takes BufferSource, which a
 * byte stream cannot satisfy structurally; every chunk here is bytes.
 */
type ByteTransform = ReadableWritablePair<Uint8Array, Uint8Array>;

function byteCodec(stream: CompressionStream | DecompressionStream): ByteTransform {
  return stream as unknown as ByteTransform;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = byteStream(bytes).pipeThrough(byteCodec(new CompressionStream('deflate-raw')));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

/** Carries a failure reason out of the inflate loop without losing it in a catch. */
class ShareDecodeError extends Error {
  readonly reason: ShareFailureReason;

  constructor(reason: ShareFailureReason) {
    super(reason);
    this.reason = reason;
  }
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new ShareDecodeError('unsupported-compression');

  let stream: ReadableStream<Uint8Array>;
  try {
    stream = byteStream(bytes).pipeThrough(byteCodec(new DecompressionStream('deflate-raw')));
  } catch {
    // The browser has a decompressor but not this format.
    throw new ShareDecodeError('unsupported-compression');
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_SHARE_BYTES) {
        await reader.cancel();
        throw new ShareDecodeError('too-large');
      }
      chunks.push(value);
    }
  } catch (cause) {
    if (cause instanceof ShareDecodeError) throw cause;
    // A stream that yielded drawing bytes then stopped ran out partway; one
    // that refused everything was never a deflate stream to begin with.
    throw new ShareDecodeError(total > 0 ? 'truncated' : 'corrupt');
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/** A Graphver share JSON opens a brace; a link cut short cannot close it. */
function looksCutShort(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith('{') && !trimmed.endsWith('}');
}

function readShareJson(json: string): ShareDecodeResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, reason: looksCutShort(json) ? 'truncated' : 'corrupt' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, reason: 'corrupt' };

  const state = parsed as Partial<ShareState>;
  if (state.v !== SHARE_FORMAT_VERSION) {
    // No version at all is not a link any Graphver wrote; a foreign number is.
    return { ok: false, reason: state.v === undefined ? 'corrupt' : 'unsupported-version' };
  }
  if (typeof state.c !== 'string' || !isFormatId(state.f)) return { ok: false, reason: 'corrupt' };

  const language = typeof state.l === 'string' && state.l ? state.l : undefined;
  const name = typeof state.n === 'string' && state.n.trim() ? state.n.trim() : undefined;
  return {
    ok: true,
    share: { v: 1, f: state.f, c: state.c, ...(name ? { n: name } : {}), ...(language ? { l: language } : {}) },
  };
}

/** Compress the diagram into a URL-safe payload (deflate when the browser has it). */
export async function encodeShare(state: ShareState): Promise<string> {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  if (bytes.byteLength > MAX_SHARE_BYTES) {
    throw new Error(`This diagram is larger than the ${Math.round(MAX_SHARE_BYTES / 1024)} KB share-link limit.`);
  }
  const compressed = await deflate(bytes);
  if (compressed) return `d${toBase64Url(compressed)}`;
  return `u${toBase64Url(bytes)}`;
}

/**
 * Unpack a share payload, naming the reason when it cannot be opened. The old
 * `d…`/`u…` link shapes keep working: the payload form has not changed, only
 * what happens when it is broken.
 */
export async function decodeShare(payload: string): Promise<ShareDecodeResult> {
  if (!payload) return { ok: false, reason: 'no-payload' };
  if (payload.length > MAX_PAYLOAD_CHARS) return { ok: false, reason: 'too-large' };

  const kind = payload[0];
  const body = payload.slice(1);
  // The body is checked first so trailing prose is called damaged, not a codec.
  if (!BASE64URL.test(body)) return { ok: false, reason: 'corrupt' };
  if (kind !== 'd' && kind !== 'u') return { ok: false, reason: 'unsupported-compression' };

  try {
    const bytes = fromBase64Url(body);
    if (bytes.byteLength > MAX_SHARE_BYTES) return { ok: false, reason: 'too-large' };
    const json = new TextDecoder().decode(kind === 'd' ? await inflate(bytes) : bytes);
    return readShareJson(json);
  } catch (cause) {
    return { ok: false, reason: cause instanceof ShareDecodeError ? cause.reason : 'corrupt' };
  }
}

export async function buildShareUrl(state: ShareState): Promise<string> {
  const payload = await encodeShare(state);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#d=${payload}`;
}

/**
 * The payload in the address, or null when the address has no share slot. An
 * empty slot ("#d=") returns an empty string: the link exists but lost its
 * drawing, which must not be mistaken for "no link at all".
 */
export function readSharePayload(): string | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (hash.has('d')) return hash.get('d') ?? '';
  const query = new URLSearchParams(window.location.search);
  if (query.has('d')) return query.get('d') ?? '';
  return null;
}

export type BootMode = 'studio' | 'share';

/**
 * Decide the entry view before React mounts anything heavier. A share payload
 * boots the read-only view, which never imports the studio shell; without one
 * the studio boots exactly as it always has.
 */
export function readBootMode(): BootMode {
  return readSharePayload() === null ? 'studio' : 'share';
}

export async function readShareFromLocation(): Promise<ShareDecodeResult> {
  const payload = readSharePayload();
  if (payload === null) return { ok: false, reason: 'no-payload' };
  return decodeShare(payload);
}

export function clearShareFromLocation(): void {
  const params = new URLSearchParams(window.location.search);
  params.delete('d');
  const query = params.toString();
  history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
}

/**
 * Leave a broken share link and boot the studio without its payload. Clearing
 * the address first is what stops the error view from coming back on reload;
 * the reload itself drops the read-only share chunk.
 */
export function openBlankStudio(navigate: () => void = () => window.location.reload()): void {
  clearShareFromLocation();
  navigate();
}
