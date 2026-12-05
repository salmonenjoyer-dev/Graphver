/**
 * PlantUML has no browser build, so the source is sent to a PlantUML service and
 * the returned SVG is placed on the sheet. The service is configurable in the UI.
 */

import { abortReason, isAbortError, RenderError, throwIfAborted } from './errors';

export const DEFAULT_PLANTUML_SERVER = 'https://www.plantuml.com/plantuml';

/**
 * A remote drawing must arrive within fifteen seconds. This is the controller
 * form of AbortSignal.timeout/any, used directly because the native timeout
 * signal cannot be cleared when a render settles early, and the sheet must
 * remove its listeners and timers when a request is superseded or unmounts.
 */
export const PLANTUML_TIMEOUT_MS = 15_000;

export interface PlantumlRequestOptions {
  /** Cancels the request when the sheet moves on, is unapproved, or unmounts. */
  signal?: AbortSignal;
  /** Overrides PLANTUML_TIMEOUT_MS; tests use a short bound. */
  timeoutMs?: number;
}

interface RequestScope {
  signal: AbortSignal;
  timedOut(): boolean;
  cleanup(): void;
}

/** Tie one request to the caller signal plus a cleared-on-settle timeout. */
function requestScope(parent: AbortSignal | undefined, timeoutMs: number): RequestScope {
  const controller = new AbortController();
  let timedOut = false;

  const forwardAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) forwardAbort();
  else parent?.addEventListener('abort', forwardAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('The PlantUML request timed out.', 'TimeoutError'));
  }, timeoutMs);

  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', forwardAbort);
    },
  };
}

function timeoutFailure(base: string, timeoutMs: number): RenderError {
  const seconds = Math.max(1, Math.round(timeoutMs / 1000));
  return new RenderError(
    `The PlantUML service at ${base} did not answer within ${seconds === 1 ? '1 second' : `${seconds} seconds`}. Try again, or point Settings at a server you control.`,
    'plantuml',
    null,
    true,
  );
}

/**
 * A drawing larger than 2 MiB is refused. Typed diagrams are far smaller, so
 * a response over this bound is a runaway render or an error page; refusing it
 * keeps the sheet and the tab responsive, and reading stops at the bound rather
 * than buffering the whole body.
 */
export const MAX_PLANTUML_SVG_BYTES = 2 * 1024 * 1024;

/** Error bodies are only quoted as one line; never read an unbounded page. */
const ERROR_DETAIL_BYTES = 2048;

function tooLargeFailure(): RenderError {
  const megabytes = Math.round(MAX_PLANTUML_SVG_BYTES / (1024 * 1024));
  return new RenderError(
    `The PlantUML service returned a drawing larger than ${megabytes} MB, so reading stopped before the end.`,
    'plantuml',
    null,
    true,
  );
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // The body is already gone; the request is finished either way.
  }
}

/** Read one stream chunk, stopping immediately if the request is cancelled. */
function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortReason(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    reader.read().then(
      (result) => {
        signal.removeEventListener('abort', onAbort);
        resolve(result);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/** Stream the body and stop at MAX_PLANTUML_SVG_BYTES. */
async function readBoundedSvg(response: Response, signal: AbortSignal): Promise<string> {
  const body = response.body;
  if (!body) {
    // A response object without a stream (some test doubles, very old browsers).
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_PLANTUML_SVG_BYTES) throw tooLargeFailure();
    return text;
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await readChunk(reader, signal);
      if (done) {
        finished = true;
        break;
      }
      received += value.byteLength;
      if (received > MAX_PLANTUML_SVG_BYTES) throw tooLargeFailure();
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    if (!finished) {
      try {
        await reader.cancel();
      } catch {
        // Already cancelled or errored; nothing left to stop.
      }
    }
    try {
      reader.releaseLock();
    } catch {
      // A pending read owns the lock; it settles with the cancelled stream.
    }
  }
}

/** Read at most `limit` bytes of a response, for quoting an error body. */
async function readSnippet(response: Response, limit: number, signal: AbortSignal): Promise<string> {
  const body = response.body;
  if (!body) return (await response.text()).slice(0, limit);

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  let finished = false;
  try {
    while (received < limit) {
      const { done, value } = await readChunk(reader, signal);
      if (done) {
        finished = true;
        break;
      }
      received += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    if (!finished) {
      try {
        await reader.cancel();
      } catch {
        // Already cancelled or errored; nothing left to stop.
      }
    }
    try {
      reader.releaseLock();
    } catch {
      // A pending read owns the lock; it settles with the cancelled stream.
    }
  }
}

/** Only HTTPS servers are accepted; diagram source may be confidential. */
export function normalizePlantumlServer(server: string): string | null {
  try {
    const url = new URL(server.trim());
    if (url.protocol !== 'https:' || !url.hostname) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/**
 * A small skin the diagram is drawn with so server output matches the sheet.
 * It is inserted after the first @start line; any skinparam in the user's own
 * source comes later and therefore wins.
 */
const SHEET_SKIN = [
  'skinparam shadowing false',
  'skinparam backgroundColor #FAFAF4',
  'skinparam defaultFontName "Archivo"',
  'skinparam defaultFontSize 12',
  'skinparam roundcorner 3',
  'skinparam ArrowColor #5B6761',
  'skinparam ArrowFontColor #131917',
  'skinparam ArrowFontSize 11',
  'skinparam ParticipantBackgroundColor #FFFFFF',
  'skinparam ParticipantBorderColor #2B3733',
  'skinparam ParticipantFontColor #131917',
  'skinparam ActorBackgroundColor #FFFFFF',
  'skinparam ActorBorderColor #2B3733',
  'skinparam ActorFontColor #131917',
  'skinparam SequenceLifeLineBorderColor #D7D9CB',
  'skinparam SequenceGroupBackgroundColor #F1F1E8',
  'skinparam SequenceGroupBorderColor #D7D9CB',
  'skinparam ClassBackgroundColor #FFFFFF',
  'skinparam ClassBorderColor #2B3733',
  'skinparam ClassFontColor #131917',
  'skinparam NoteBackgroundColor #F1F1E8',
  'skinparam NoteBorderColor #D7D9CB',
  'skinparam NoteFontColor #131917',
  'skinparam ComponentBackgroundColor #FFFFFF',
  'skinparam ComponentBorderColor #2B3733',
  'skinparam DatabaseBackgroundColor #FFFFFF',
  'skinparam DatabaseBorderColor #2B3733',
].join('\n');

export function withSheetSkin(source: string): string {
  const lines = source.split('\n');
  const startIndex = lines.findIndex((line) => /^\s*@start/.test(line));
  if (startIndex === -1) return `${SHEET_SKIN}\n${source}`;
  const head = lines.slice(0, startIndex + 1);
  const tail = lines.slice(startIndex + 1);
  return [...head, SHEET_SKIN, ...tail].join('\n');
}

const SHEET_SKIN_LINES = SHEET_SKIN.split('\n').length;

/**
 * The service reports lines against the source we sent, which has the sheet skin
 * inserted. Map them back to the user's source (1-based, like the service).
 */
export function mapServiceLine(source: string, serviceLine: number): number {
  const lines = source.split('\n');
  const startIndex = lines.findIndex((line) => /^\s*@start/.test(line));
  let mapped: number;

  if (startIndex === -1) {
    mapped = serviceLine - SHEET_SKIN_LINES;
  } else if (serviceLine <= startIndex + 1) {
    mapped = serviceLine;
  } else if (serviceLine <= startIndex + 1 + SHEET_SKIN_LINES) {
    // The skin itself has no user-visible line; point at the opening @start.
    mapped = startIndex + 1;
  } else {
    mapped = serviceLine - SHEET_SKIN_LINES;
  }

  return Math.max(1, Math.min(mapped, lines.length));
}

function reportedLine(header: string | null, source: string): number | null {
  if (!header) return null;
  const parsed = Number.parseInt(header, 10);
  return Number.isFinite(parsed) ? mapServiceLine(source, parsed) : null;
}

function encode6bit(value: number): string {
  return ALPHABET[value & 0x3f];
}

function append3bytes(b1: number, b2: number, b3: number): string {
  const c1 = b1 >> 2;
  const c2 = ((b1 & 0x3) << 4) | (b2 >> 4);
  const c3 = ((b2 & 0xf) << 2) | (b3 >> 6);
  const c4 = b3 & 0x3f;
  return encode6bit(c1) + encode6bit(c2) + encode6bit(c3) + encode6bit(c4);
}

function encode64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    out += append3bytes(bytes[i], bytes[i + 1] ?? 0, bytes[i + 2] ?? 0);
  }
  return out;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export async function encodePlantUml(source: string): Promise<string> {
  const bytes = new TextEncoder().encode(source);
  const deflated = await deflateRaw(bytes);
  if (!deflated) {
    // PlantUML also accepts an uncompressed hex payload with the ~h prefix.
    return `~h${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  return encode64(deflated);
}

export async function renderPlantuml(
  source: string,
  server: string,
  options: PlantumlRequestOptions = {},
): Promise<{ svg: string; server: string }> {
  const base = normalizePlantumlServer(server);
  if (!base) {
    throw new RenderError('The PlantUML server must be a plain https:// URL.', 'plantuml');
  }

  throwIfAborted(options.signal);
  const encoded = await encodePlantUml(withSheetSkin(source));
  throwIfAborted(options.signal);
  const url = `${base}/svg/${encoded}`;
  const timeoutMs = options.timeoutMs ?? PLANTUML_TIMEOUT_MS;
  const scope = requestScope(options.signal, timeoutMs);

  try {
    const response = await fetch(url, { headers: { Accept: 'image/svg+xml' }, signal: scope.signal });

    const diagramError = response.headers.get('x-plantuml-diagram-error');
    const errorLine = reportedLine(response.headers.get('x-plantuml-diagram-error-line'), source);

    if (!response.ok) {
      const detail = (await readSnippet(response, ERROR_DETAIL_BYTES, scope.signal)).trim().split('\n')[0];
      const line = errorLine ? ` at line ${errorLine}` : '';
      throw new RenderError(
        `The PlantUML service returned ${response.status}${line}${detail ? `: ${detail}` : ''}.`,
        'plantuml',
        null,
        true,
      );
    }
    if (diagramError) {
      const line = errorLine ? ` at line ${errorLine}` : '';
      throw new RenderError(`PlantUML could not parse this diagram${line}: ${diagramError}`, 'plantuml');
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.startsWith('text/html')) {
      await discardBody(response);
      throw new RenderError(
        'The PlantUML service returned an HTML page instead of an SVG drawing.',
        'plantuml',
        null,
        true,
      );
    }

    const svg = await readBoundedSvg(response, scope.signal);
    if (!svg.includes('<svg')) {
      throw new RenderError('The PlantUML service did not return an SVG drawing.', 'plantuml', null, true);
    }
    return { svg, server: base };
  } catch (cause) {
    if (scope.timedOut()) throw timeoutFailure(base, timeoutMs);
    if (options.signal?.aborted) throw abortReason(options.signal);
    if (isAbortError(cause)) throw cause;
    if (cause instanceof RenderError) throw cause;
    throw new RenderError(
      `Could not reach the PlantUML service at ${base}. Check the connection, or point Settings at a server you control.`,
      'plantuml',
      null,
      true,
    );
  } finally {
    scope.cleanup();
  }
}
