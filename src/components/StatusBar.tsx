import type { RenderedDiagram } from '../lib/types';
import type { Detection } from '../lib/detect';
import { FORMATS } from '../lib/formats';

interface Props {
  fileName: string;
  saveLabel: string;
  line: number;
  column: number;
  lines: number;
  rendering: boolean;
  errorMessage: string | null;
  blocked: boolean;
  meta: RenderedDiagram | null;
  serverHost: string | null;
  detected: Detection | null;
  onAcceptDetected: () => void;
}

export function StatusBar({
  fileName,
  saveLabel,
  line,
  column,
  lines,
  rendering,
  errorMessage,
  blocked,
  meta,
  serverHost,
  detected,
  onAcceptDetected,
}: Props) {
  const state = errorMessage ? 'error' : rendering ? 'rendering' : blocked ? 'blocked' : meta ? 'ok' : 'idle';
  const label = errorMessage
    ? 'Not drawn'
    : rendering
      ? 'Drawing…'
      : blocked
        ? 'Not sent'
        : meta
          ? meta.engine === 'server'
            ? `Drawn on ${serverHost ?? 'a server'}`
            : 'Drawn locally'
          : 'Idle';
  const latency = meta && !rendering && !errorMessage && !blocked ? `${meta.ms} ms` : null;

  return (
    <footer className="plate" aria-label="Status">
      <span className="plate-item">
        Ln {line}, Col {column}
      </span>
      <span className="plate-rule" aria-hidden="true" />
      <span className="plate-item">{lines} lines</span>
      <span className="plate-rule plate-opt" aria-hidden="true" />
      <span className="plate-item dim plate-opt">{fileName}</span>
      {saveLabel !== 'Saved' && (
        <>
          <span className="plate-rule plate-opt" aria-hidden="true" />
          <span className="plate-item dim plate-opt">{saveLabel}</span>
        </>
      )}
      <span className="grow" />

      {detected && (
        <button type="button" className="detect-chip" onClick={onAcceptDetected} title="Switch to the detected format">
          Looks like {FORMATS[detected.id].label} — switch
        </button>
      )}

      <span className="plate-item">
        <span className="status-dot" data-state={state} aria-hidden="true" />
        <span aria-live="polite">{label}</span>
      </span>
      {latency && (
        <>
          <span className="plate-rule" aria-hidden="true" />
          <span className="plate-item">{latency}</span>
        </>
      )}
    </footer>
  );
}
