import { FORMATS } from './formats';
import type { FormatId } from './types';

/**
 * One sentence per completed or failed render, or null for states that should
 * stay silent. The App feeds this the outcome the moment a render lands; a
 * transitory "drawing" state must never speak, or every keystroke talks.
 */
export type RenderAnnouncementState =
  | { status: 'idle' }
  | { status: 'drawing' }
  | { status: 'blocked' }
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

export function renderAnnouncement(state: RenderAnnouncementState): string | null {
  switch (state.status) {
    case 'drawn':
      return drawnMessage(state);
    case 'failed': {
      const line = state.line === null ? '' : ` Line ${state.line} broke the drawing.`;
      return `${formatLabel(state.format)} not drawn.${line} Details are on the sheet.`;
    }
    default:
      return null;
  }
}
