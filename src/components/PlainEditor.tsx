import { useEffect, useLayoutEffect, useRef } from 'react';
import { cursorAt, offsetAt, type EditorApi, type EditorCursor } from '../lib/sourceEditor';

interface Props {
  value: string;
  /** Where the previous editor left the caret; used once, on mount. */
  initialCursor: EditorCursor;
  onChange: (value: string) => void;
  onCursor: (line: number, column: number) => void;
  onReady: (api: EditorApi) => void;
}

function scrollToLine(area: HTMLTextAreaElement, line: number) {
  const lineHeight = Number.parseFloat(getComputedStyle(area).lineHeight) || 20;
  const top = (line - 1) * lineHeight;
  if (top < area.scrollTop || top > area.scrollTop + area.clientHeight - lineHeight * 2) {
    area.scrollTop = Math.max(0, top - area.clientHeight / 2);
  }
}

/**
 * The supported editor on touch screens: a plain labelled textarea, so
 * selection, paste, undo and browser zoom are the browser's own, not Monaco's.
 * It keeps the same value/change/cursor/API contract as EditorPane.
 */
export function PlainEditor({ value, initialCursor, onChange, onCursor, onReady }: Props) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  const readCursor = () => {
    const area = areaRef.current;
    if (!area) return;
    const at = cursorAt(area.value, area.selectionStart ?? 0);
    onCursor(at.line, at.column);
  };

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const offset = offsetAt(area.value, initialCursor);
    area.setSelectionRange(offset, offset);
    scrollToLine(area, initialCursor.line);
    // The starting caret is read once; later moves belong to the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    readyRef.current({
      revealLine(line: number) {
        const offset = offsetAt(area.value, { line, column: 1 });
        area.focus();
        area.setSelectionRange(offset, offset);
        scrollToLine(area, line);
      },
      focus() {
        area.focus();
      },
      replaceRange(from: number, to: number, text: string) {
        const current = area.value;
        const start = Math.max(0, Math.min(from, current.length));
        const end = Math.max(start, Math.min(to, current.length));
        const next = current.slice(0, start) + text + current.slice(end);
        const delta = text.length - (end - start);
        const selectionStart = area.selectionStart ?? 0;
        const selectionEnd = area.selectionEnd ?? 0;
        const shift = (offset: number) => (offset > end ? offset + delta : offset);
        changeRef.current(next);
        // The controlled value arrives on the next render; put the reader back
        // where they were once the textarea has the new text.
        requestAnimationFrame(() => {
          area.setSelectionRange(shift(selectionStart), shift(selectionEnd));
        });
      },
    });
  }, []);

  return (
    <div className="plain-editor">
      <label className="plain-editor-label" htmlFor="plain-source">
        Source
      </label>
      <textarea
        id="plain-source"
        ref={areaRef}
        className="plain-source"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onSelect={readCursor}
        onClick={readCursor}
        onKeyUp={readCursor}
        onInput={readCursor}
        onBlur={readCursor}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        wrap="soft"
      />
    </div>
  );
}
