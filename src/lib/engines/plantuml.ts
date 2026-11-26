/**
 * PlantUML has no browser build, so the source is sent to a PlantUML service and
 * the returned SVG is placed on the sheet. The service is configurable in the UI.
 */

export const DEFAULT_PLANTUML_SERVER = 'https://www.plantuml.com/plantuml';
export const LOCAL_PLANTUML_SERVER = 'local';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/**
 * A small skin the diagram is drawn with so server output matches the sheet.
 * It is inserted after the first @start line; any skinparam in the user's own
 * source comes later and therefore wins.
 */
const SHEET_SKIN = [
  'skinparam shadowing false',
  'skinparam backgroundColor #FAF7EF',
  'skinparam defaultFontName "Instrument Sans"',
  'skinparam defaultFontSize 12',
  'skinparam roundcorner 3',
  'skinparam ArrowColor #6F6754',
  'skinparam ArrowFontColor #2A2620',
  'skinparam ArrowFontSize 11',
  'skinparam ParticipantBackgroundColor #F3ECDC',
  'skinparam ParticipantBorderColor #2A2620',
  'skinparam ParticipantFontColor #2A2620',
  'skinparam ActorBackgroundColor #F3ECDC',
  'skinparam ActorBorderColor #2A2620',
  'skinparam ActorFontColor #2A2620',
  'skinparam SequenceLifeLineBorderColor #B9AE95',
  'skinparam SequenceGroupBackgroundColor #F7F2E6',
  'skinparam SequenceGroupBorderColor #B9AE95',
  'skinparam ClassBackgroundColor #F6F1E4',
  'skinparam ClassBorderColor #2A2620',
  'skinparam ClassFontColor #2A2620',
  'skinparam NoteBackgroundColor #EFE4C8',
  'skinparam NoteBorderColor #B9AE95',
  'skinparam NoteFontColor #2A2620',
  'skinparam ComponentBackgroundColor #F6F1E4',
  'skinparam ComponentBorderColor #2A2620',
  'skinparam DatabaseBackgroundColor #F6F1E4',
  'skinparam DatabaseBorderColor #2A2620',
].join('\n');

export function withSheetSkin(source: string): string {
  const lines = source.split('\n');
  const startIndex = lines.findIndex((line) => /^\s*@start/.test(line));
  if (startIndex === -1) return `${SHEET_SKIN}\n${source}`;
  const head = lines.slice(0, startIndex + 1);
  const tail = lines.slice(startIndex + 1);
  return [...head, SHEET_SKIN, ...tail].join('\n');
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

export async function renderPlantuml(source: string, server: string): Promise<{ svg: string; server: string }> {
  const encoded = await encodePlantUml(withSheetSkin(source));
  const base = server.replace(/\/+$/, '');
  const url = `${base}/svg/${encoded}`;

  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'image/svg+xml' } });
  } catch {
    throw new Error(
      `Could not reach the PlantUML service at ${base}. Check the connection, or point Settings at a server you control.`,
    );
  }

  if (!response.ok) {
    const detail = (await response.text()).trim().split('\n')[0];
    throw new Error(`The PlantUML service returned ${response.status}${detail ? `: ${detail}` : ''}.`);
  }

  const svg = await response.text();
  if (!svg.includes('<svg')) {
    throw new Error('The PlantUML service did not return an SVG drawing.');
  }
  if (/Syntax Error/i.test(svg.slice(0, 4000))) {
    throw new Error('PlantUML could not parse this diagram. Check the syntax around the reported line.');
  }
  return { svg, server: base };
}
