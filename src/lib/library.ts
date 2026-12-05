import type { FormatId, SavedDoc } from './types';

/** How long a deleted drawing can be brought back before its copy is let go. */
export const UNDO_DELETE_WINDOW_MS = 8000;

/**
 * The saved/render identity of a document. The source language only matters
 * for the code format; every other format draws the same text either way.
 */
export function snapshotFor(format: FormatId, code: string, codeLanguage: string): string {
  return format === 'code' ? `${format}\n${codeLanguage}\n${code}` : `${format}\n${code}`;
}

/** What the bench is showing, as far as a restored drawing can tell. */
export interface BenchIdentity {
  /** The saved drawing currently open, or null after a delete or a fresh start. */
  activeDocId: string | null;
  /** Identity of the source on the bench. */
  snapshot: string;
}

/**
 * Whether Undo should put the restored drawing back on the bench rather than
 * only into the Library. It only happens when the deleted drawing was the one
 * open, nothing else has claimed the bench since, and the text is untouched;
 * restoring must never replace work opened after the delete.
 */
export function undoReattaches(doc: SavedDoc, wasActive: boolean, bench: BenchIdentity): boolean {
  return (
    wasActive &&
    bench.activeDocId === null &&
    bench.snapshot === snapshotFor(doc.format, doc.code, doc.codeLanguage ?? 'java')
  );
}

/** A short, human age for a saved drawing. */
export function relativeTime(ts: number, now = Date.now()): string {
  const minutes = Math.round((now - ts) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString();
}
