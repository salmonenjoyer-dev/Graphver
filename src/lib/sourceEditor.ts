/** Which editor renders the source. Monaco is unsupported on mobile browsers. */
export type EditorMode = 'plain' | 'monaco';

/** A one-based line and column, the way both Monaco and the status plate count. */
export interface EditorCursor {
  line: number;
  column: number;
}

/** What the rest of the studio may ask of whichever source editor is mounted. */
export interface EditorApi {
  revealLine: (line: number) => void;
  focus: () => void;
  /**
   * Replace a character range. Used when the drawing edits the source itself
   * (placing a dragged node): the edit stays outside the caret, so the reader's
   * place in the text survives, and it joins the editor's own undo history.
   */
  replaceRange: (from: number, to: number, text: string) => void;
}

/**
 * A narrow screen or a coarse pointer starts on the native textarea. Monaco stays
 * available as the opt-in desktop-class editor, but it is never the default where
 * its own documentation says mobile browsers are unsupported.
 */
export function editorModeFor(env: { narrow: boolean; coarsePointer: boolean }): EditorMode {
  return env.narrow || env.coarsePointer ? 'plain' : 'monaco';
}

/** Offset of each line's first character, with the first line at zero. */
function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

/** Where a line's text ends, before its `\n` and before a `\r\n`'s `\r`. */
function lineEnd(source: string, start: number): number {
  const next = source.indexOf('\n', start);
  const end = next === -1 ? source.length : next;
  return end > start && source[end - 1] === '\r' ? end - 1 : end;
}

/** The one-based line and column for a textarea caret offset. */
export function cursorAt(source: string, offset: number): EditorCursor {
  const wanted = Math.max(0, Math.min(Math.trunc(offset) || 0, source.length));
  const starts = lineStarts(source);
  let line = starts.length;
  while (line > 1 && starts[line - 1] > wanted) line -= 1;
  const start = starts[line - 1];
  return { line, column: Math.max(1, Math.min(wanted, lineEnd(source, start)) - start + 1) };
}

/** The textarea caret offset for a one-based line and column, clamped to the text. */
export function offsetAt(source: string, cursor: EditorCursor): number {
  const starts = lineStarts(source);
  const line = Math.max(1, Math.trunc(cursor.line) || 1);
  if (line > starts.length) return source.length;
  const start = starts[line - 1];
  const column = Math.max(1, Math.trunc(cursor.column) || 1);
  return Math.min(start + column - 1, lineEnd(source, start));
}
