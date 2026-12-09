import { useEffect, useRef } from 'react';
import { monaco } from '../lib/editor';
import type { EditorApi, EditorCursor } from '../lib/sourceEditor';

interface Props {
  value: string;
  language: string;
  theme: 'dark' | 'light';
  /** Where the native editor left the caret; used once, on mount. */
  initialCursor: EditorCursor;
  onChange: (value: string) => void;
  onCursor: (line: number, column: number) => void;
  onReady: (api: EditorApi) => void;
}

export function EditorPane({ value, language, theme, initialCursor, onChange, onCursor, onReady }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const modelRef = useRef<monaco.editor.ITextModel | null>(null);
  const suppressRef = useRef(false);
  const changeRef = useRef(onChange);
  const cursorRef = useRef(onCursor);
  const readyRef = useRef(onReady);
  changeRef.current = onChange;
  cursorRef.current = onCursor;
  readyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const model = monaco.editor.createModel(value, language);
    const editor = monaco.editor.create(host, {
      model,
      theme: 'graphver-dark',
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, Menlo, monospace',
      fontSize: 12.5,
      lineHeight: 22,
      letterSpacing: 0.1,
      lineNumbersMinChars: 3,
      glyphMargin: false,
      folding: true,
      renderLineHighlight: 'all',
      renderLineHighlightOnlyWhenFocus: true,
      scrollBeyondLastLine: false,
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      overviewRulerBorder: false,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      smoothScrolling: true,
      padding: { top: 10, bottom: 26 },
      scrollbar: { verticalScrollbarSize: 9, horizontalScrollbarSize: 9, useShadows: false },
      tabSize: 2,
      wordWrap: 'off',
      contextmenu: true,
      quickSuggestions: { other: true, comments: false, strings: false },
      suggestOnTriggerCharacters: true,
    });

    editorRef.current = editor;
    modelRef.current = model;

    // Carry the caret over from the native editor, clamped to this model.
    const lineNumber = Math.max(1, Math.min(initialCursor.line, model.getLineCount()));
    const start = {
      lineNumber,
      column: Math.max(1, Math.min(initialCursor.column, model.getLineMaxColumn(lineNumber))),
    };
    editor.setPosition(start);
    editor.revealPositionInCenterIfOutsideViewport(start);

    const contentSub = editor.onDidChangeModelContent(() => {
      if (suppressRef.current) return;
      changeRef.current(editor.getValue());
    });
    const cursorSub = editor.onDidChangeCursorPosition((event) => {
      cursorRef.current(event.position.lineNumber, event.position.column);
    });

    readyRef.current({
      revealLine(line: number) {
        const lineNumber = Math.max(1, Math.min(line, model.getLineCount()));
        editor.revealLineInCenter(lineNumber);
        editor.setPosition({ lineNumber, column: 1 });
        editor.focus();
      },
      focus() {
        editor.focus();
      },
      replaceRange(from: number, to: number, text: string) {
        const length = model.getValueLength();
        const start = model.getPositionAt(Math.max(0, Math.min(from, length)));
        const end = model.getPositionAt(Math.max(0, Math.min(to, length)));
        editor.executeEdits('graphver', [
          { range: monaco.Range.fromPositions(start, end), text, forceMoveMarkers: true },
        ]);
      },
    });

    return () => {
      contentSub.dispose();
      cursorSub.dispose();
      editor.dispose();
      model.dispose();
      editorRef.current = null;
      modelRef.current = null;
    };
    // The editor is created once; value, language and theme are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    const model = modelRef.current;
    if (!editor || !model) return;
    if (editor.getValue() === value) return;
    suppressRef.current = true;
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null);
    suppressRef.current = false;
  }, [value]);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    if (model.getLanguageId() !== language) monaco.editor.setModelLanguage(model, language);
  }, [language]);

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'graphver-dark' : 'graphver-light');
  }, [theme]);

  return <div className="editor-host" ref={hostRef} />;
}
