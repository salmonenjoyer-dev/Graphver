/**
 * PlantUML has no browser build, so the source is sent to a PlantUML service and
 * the returned SVG is placed on the sheet. The service is configurable in the UI.
 */

import { isAbortError, RenderError, throwIfAborted } from './errors';

export const DEFAULT_PLANTUML_SERVER = 'https://www.plantuml.com/plantuml';

export interface PlantumlRequestOptions {
  /** Cancels the request when the sheet moves on, is unapproved, or unmounts. */
  signal?: AbortSignal;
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

  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'image/svg+xml' }, signal: options.signal });
  } catch (cause) {
    if (options.signal?.aborted) {
      throw options.signal.reason instanceof Error
        ? options.signal.reason
        : new DOMException('The render was cancelled.', 'AbortError');
    }
    if (isAbortError(cause)) throw cause;
    throw new RenderError(
      `Could not reach the PlantUML service at ${base}. Check the connection, or point Settings at a server you control.`,
      'plantuml',
      null,
      true,
    );
  }

  const diagramError = response.headers.get('x-plantuml-diagram-error');
  const errorLine = reportedLine(response.headers.get('x-plantuml-diagram-error-line'), source);

  if (!response.ok) {
    const detail = (await response.text()).trim().split('\n')[0];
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

  const svg = await response.text();
  if (!svg.includes('<svg')) {
    throw new RenderError('The PlantUML service did not return an SVG drawing.', 'plantuml', null, true);
  }
  return { svg, server: base };
}
