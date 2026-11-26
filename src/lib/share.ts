import type { FormatId, ShareState } from './types';

const FORMAT_IDS: FormatId[] = [
  'plantuml',
  'mermaid',
  'graphviz',
  'json',
  'yaml',
  'toml',
  'xml',
  'csv',
  'sql',
  'dbml',
  'markdown',
  'code',
];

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
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Compress the diagram into a URL-safe payload (deflate when the browser has it). */
export async function encodeShare(state: ShareState): Promise<string> {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  const compressed = await deflate(bytes);
  if (compressed) return `d${toBase64Url(compressed)}`;
  return `u${toBase64Url(bytes)}`;
}

export async function decodeShare(payload: string): Promise<ShareState | null> {
  try {
    const kind = payload[0];
    const body = payload.slice(1);
    const bytes = fromBase64Url(body);
    const json = new TextDecoder().decode(kind === 'd' ? await inflate(bytes) : bytes);
    const parsed = JSON.parse(json) as Partial<ShareState>;
    if (typeof parsed.c !== 'string' || !parsed.f || !FORMAT_IDS.includes(parsed.f)) return null;
    return { v: 1, f: parsed.f, c: parsed.c };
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

export async function readShareFromLocation(): Promise<ShareState | null> {
  const payload = readSharePayload();
  if (!payload) return null;
  return decodeShare(payload);
}

export function clearShareFromLocation(): void {
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
}
