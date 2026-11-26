import type { RenderedDiagram } from '../lib/types';
import type { Detection } from '../lib/detect';
import { FORMATS } from '../lib/formats';

interface Props {
  formatLabel: string;
  line: number;
  column: number;
  lines: number;
  rendering: boolean;
  errorMessage: string | null;
  meta: RenderedDiagram | null;
  detected: Detection | null;
  onAcceptDetected: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export function StatusBar({
  formatLabel,
  line,
  column,
  lines,
  rendering,
  errorMessage,
  meta,
  detected,
  onAcceptDetected,
  sidebarOpen,
  onToggleSidebar,
}: Props) {
  const state = errorMessage ? 'error' : rendering ? 'rendering' : meta ? 'ok' : 'idle';
  const label = errorMessage ? 'not drawn' : rendering ? 'drawing' : meta ? 'drawn' : 'idle';

  return (
    <footer className="statusbar" aria-label="Status">
      <button
        type="button"
        className="btn ghost"
        style={{ height: 20, padding: '0 6px', fontSize: 10.5 }}
        onClick={onToggleSidebar}
        title={sidebarOpen ? 'Hide examples (Ctrl/Cmd+B)' : 'Show examples (Ctrl/Cmd+B)'}
      >
        {sidebarOpen ? 'hide panel' : 'show panel'}
      </button>
      <span className="sep">·</span>
      <span className="item">{formatLabel.toLowerCase()}</span>
      <span className="sep">·</span>
      <span className="item">
        Ln {line}, Col {column}
      </span>
      <span className="sep opt">·</span>
      <span className="item opt">{lines} lines</span>
      <span className="spacer" />

      {detected && (
        <button type="button" className="detect-chip" onClick={onAcceptDetected} title="Switch to the detected format">
          Looks like {FORMATS[detected.id].label} — switch
        </button>
      )}

      <span className="item">
        <span className="status-dot" data-state={state} />
        {label}
      </span>
      {meta && (
        <>
          <span className="sep opt">·</span>
          <span className="item opt">{meta.engine === 'server' ? 'server' : 'browser'}</span>
          <span className="sep opt">·</span>
          <span className="item opt">{meta.ms} ms</span>
        </>
      )}
    </footer>
  );
}
