import { isFormatId, type ShareState } from './types';

/**
 * Share links travel in the URL, so the decoded document is capped. A crafted
 * `#d=` payload can otherwise expand to hundreds of megabytes during inflate.
 */
const MAX_SHARE_BYTES = 1024 * 1024;
const MAX_PAYLOAD_CHARS = 4_000_000;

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

async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_SHARE_BYTES) {
      await reader.cancel();
      throw new Error('The shared diagram is larger than the link limit.');
    }
    chunks.push(value);
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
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

export async function decodeShare(payload: string): Promise<ShareState | null> {
  try {
    if (payload.length < 2 || payload.length > MAX_PAYLOAD_CHARS) return null;
    const kind = payload[0];
    if (kind !== 'd' && kind !== 'u') return null;
    const body = payload.slice(1);
    const bytes = fromBase64Url(body);
    if (bytes.byteLength > MAX_SHARE_BYTES) return null;
    const json = new TextDecoder().decode(kind === 'd' ? await inflate(bytes) : bytes);
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const state = parsed as Partial<ShareState>;
    if (typeof state.c !== 'string' || !isFormatId(state.f)) return null;
    const language = typeof state.l === 'string' ? state.l : undefined;
    return { v: 1, f: state.f, c: state.c, l: language };
  } catch {
    return null;
  }
}

export async function buildShareUrl(state: ShareState): Promise<string> {
  const payload = await encodeShare(state);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#d=${payload}`;
}

export function readSharePayload(): string | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const fromHash = hash.get('d');
  if (fromHash) return fromHash;
  return new URLSearchParams(window.location.search).get('d');
}

export type BootMode = 'studio' | 'share';

/**
 * Decide the entry view before React mounts anything heavier. A share payload
 * boots the read-only view, which never imports the studio shell; without one
 * the studio boots exactly as it always has.
 */
export function readBootMode(): BootMode {
  return readSharePayload() ? 'share' : 'studio';
}

export async function readShareFromLocation(): Promise<ShareState | null> {
  const payload = readSharePayload();
  if (!payload) return null;
  return decodeShare(payload);
}

export function clearShareFromLocation(): void {
  const params = new URLSearchParams(window.location.search);
  params.delete('d');
  const query = params.toString();
  history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
}
