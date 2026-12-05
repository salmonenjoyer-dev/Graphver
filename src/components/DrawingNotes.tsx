import { drawingNotices, syntaxDoc } from '../lib/disclosure';
import type { FormatId } from '../lib/types';

interface Props {
  format: FormatId;
  /** Selected source language, so `code` links to the right reference. */
  codeLanguage?: string;
  /** Host that renders PlantUML, for an honest provenance line. */
  serverHost?: string | null;
  /** Non-fatal notes from the render: truncation, row limits, skipped content. */
  notes: string[];
}

/**
 * The notices that belong with the drawing: where it was rendered, what a
 * derived format actually converted, and any limit the render hit. The text is
 * body copy on the vellum sheet, not footer-sized fine print, because these are
 * the limits a reader has to be able to act on before trusting the drawing.
 */
export function DrawingNotes({ format, codeLanguage, serverHost = null, notes }: Props) {
  const doc = syntaxDoc(format, codeLanguage);
  const notices = drawingNotices(format, { serverHost, notes });

  return (
    <div className="drawing-notes" aria-label="Drawing notes">
      {notices.map((notice, index) => (
        <p key={`${notice.kind}-${index}`} className="drawing-note" data-kind={notice.kind}>
          {notice.kind === 'limit' && <span className="drawing-note-tag">Limit</span>}
          {notice.text}
        </p>
      ))}
      <p className="drawing-note" data-kind="syntax">
        Syntax:{' '}
        <a className="drawing-syntax" href={doc.href} target="_blank" rel="noreferrer noopener">
          {doc.label}
        </a>
        <span className="sr-only"> (opens in a new tab)</span>
        <span className="drawing-syntax-mark" aria-hidden="true">
          {' '}
          ↗
        </span>
      </p>
    </div>
  );
}
