import { FORMATS } from './formats';
import type { FormatId } from './types';

/**
 * One sentence per completed or failed render. The App only calls this when an
 * outcome lands, so a transitory "drawing" state can never reach it and talk
 * over the sheet.
 */
export type RenderAnnouncementState =
  | DrawnAnnouncement
  | { status: 'failed'; format: FormatId; line: number | null };

export interface DrawnAnnouncement {
  status: 'drawn';
  format: FormatId;
  engine: 'local' | 'server';
  ms: number;
  serverHost: string | null;
  notes: readonly string[];
}

function formatLabel(format: FormatId): string {
  return `${FORMATS[format].label} diagram`;
}

function drawnMessage(state: DrawnAnnouncement): string {
  const provenance = state.engine === 'server' ? `on ${state.serverHost ?? 'a server'}` : 'locally';
  const notes = state.notes.filter((note) => note.trim() !== '');
  return [`${formatLabel(state.format)} drawn ${provenance} in ${state.ms} ms.`, ...notes].join(' ');
}

export function renderAnnouncement(state: RenderAnnouncementState): string {
  if (state.status === 'drawn') return drawnMessage(state);
  const line = state.line === null ? '' : ` Line ${state.line} broke the drawing.`;
  return `${formatLabel(state.format)} not drawn.${line} Details are on the sheet.`;
}
