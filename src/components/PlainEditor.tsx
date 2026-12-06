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
