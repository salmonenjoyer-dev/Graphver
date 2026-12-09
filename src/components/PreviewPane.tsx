import { useCallback, useState } from 'react';
import type { FormatId, RenderedDiagram } from '../lib/types';
import type { RenderError } from '../lib/engines';
import type { PreviewCamera } from '../lib/previewCamera';
import type { NodePosition } from '../lib/graphvizLayout';
import { DiagramFrame } from './DiagramFrame';
import { DiagramDescription } from './DiagramDescription';
import { DrawingNotes } from './DrawingNotes';
import { TitleBlock } from './TitleBlock';
import { ZoomControls } from './ZoomControls';
import { Pause, Play } from './icons';

interface StartExample {
  onStartFlowchart: () => void;
  onStartSequence: () => void;
  onStartSchema: () => void;
}

/** Wheel-to-zoom changes the old scroll behaviour, so teach it exactly once. */
const HINT_KEY = 'graphver.preview-hint.v1';

function hintAlreadySeen(): boolean {
  try {
    return window.localStorage.getItem(HINT_KEY) === 'seen';
  } catch {
    // A browser that refuses storage gets the hint every visit; that is honest.
    return false;
  }
}

function rememberHint(): void {
  try {
    window.localStorage.setItem(HINT_KEY, 'seen');
  } catch {
    // Nothing to do: the hint hides for this visit either way.
  }
}

/**
 * Renderer messages often echo the failing source line and underline it with
 * carets. The sheet already quotes the line above, so drop the echo from the
 * diagnostic and keep the sentence a reader can act on.
 */
function errorDetail(message: string): string {
  const lines = message.split('\n');
  const caret = lines.findIndex((line) => line.includes('^') && /^[-\s^]+$/.test(line));
  if (caret > 0) lines.splice(caret - 1, 2);
  return lines.join('\n').trim();
}

interface Props {
  docName: string | null;
  format: FormatId;
  /** Selected source language, so `code` links to the right reference. */
  codeLanguage?: string;
  rendered: RenderedDiagram | null;
  error: RenderError | null;
  errorLineText: string | null;
  rendering: boolean;
  current: boolean;
  blocked: boolean;
  serverHost: string | null;
  camera: PreviewCamera;
  landedTick: number;
  /** Shapes to ring; the studio follows a click or the caret with them. */
  selectedKeys?: readonly string[];
  /** Quiet note when a picked shape has no unambiguous source line. */
  selectionNote?: string | null;
  onCamera: (next: PreviewCamera) => void;
  onScale?: (scale: number) => void;
  onZoomStep: (direction: 1 | -1) => void;
  onActualSize: () => void;
  onFit: () => void;
  onPickShape?: (key: string | null) => void;
  onRevealLine: (line: number) => void;
  onRetry: () => void;
  /** A drawing with connector paths can run the flow animation. */
  flowable?: boolean;
  flowing?: boolean;
  onToggleFlow?: () => void;
  /** Graphviz only: a moved shape writes its place back into the source. */
  onPlaceNodes?: (positions: NodePosition[]) => boolean;
  onPickExample: () => void;
  onReviewRemote: () => void;
  onKeepLocal: () => void;
  startExamples: StartExample;
}

export function PreviewPane({
  docName,
  format,
  codeLanguage,
  rendered,
  error,
  errorLineText,
  rendering,
  current,
  blocked,
  serverHost,
  camera,
  landedTick,
  selectedKeys = [],
  selectionNote = null,
  onCamera,
  onScale,
  onZoomStep,
  onActualSize,
  onFit,
  onPickShape,
  onRevealLine,
  onRetry,
  flowable = false,
  flowing = false,
  onToggleFlow,
  onPlaceNodes,
  onPickExample,
  onReviewRemote,
  onKeepLocal,
  startExamples,
}: Props) {
  const [hintVisible, setHintVisible] = useState(() => !hintAlreadySeen());
  const shown = blocked ? null : rendered;
  const showable = Boolean(shown?.svg) && !error;
  const stale = Boolean(showable) && (rendering || !current);
  const retireHint = useCallback(() => {
    setHintVisible((visible) => {
      if (!visible) return visible;
      rememberHint();
      return false;
    });
  }, []);

  return (
    <section className="draw" aria-label="Drawing">
      <div className="pane-head draw-head">
        {flowable && showable && onToggleFlow && (
          <button
            type="button"
            className="flow-toggle"
            data-on={flowing ? 'true' : undefined}
            aria-pressed={flowing}
            onClick={onToggleFlow}
            title={flowing ? 'Stop the flow' : 'Run a pulse along the connectors'}
          >
            {flowing ? <Pause /> : <Play />}
            <span>{flowing ? 'Stop' : 'Play'}</span>
          </button>
        )}
        <span className="grow" />
        <ZoomControls camera={camera} onZoomStep={onZoomStep} onActualSize={onActualSize} onFit={onFit} />
      </div>

      <div className="sheet-wrap">
        <div className="sheet" data-stale={stale}>
          {landedTick > 0 && !rendering && !error && !blocked && showable && (
            <span key={landedTick} className="sheet-flash" aria-hidden="true" />
          )}

          <div className="sheet-canvas">
            <span className="reg reg-tl" aria-hidden="true" />
            <span className="reg reg-tr" aria-hidden="true" />
            <span className="reg reg-bl" aria-hidden="true" />
            <span className="reg reg-br" aria-hidden="true" />

            {error ? (
              <div className="sheet-error">
                <h2>
                  {error.line !== null
                    ? `Line ${error.line} broke the drawing.`
                    : error.retryable
                      ? 'The drawing did not arrive.'
                      : 'This could not be drawn.'}
                </h2>
                {errorLineText && <pre className="sheet-error-quote">{errorLineText}</pre>}
                <p className="sheet-error-detail">{errorDetail(error.message)}</p>
                <div className="fix">
                  {error.retryable && (
                    <button type="button" className="link-btn" onClick={onRetry}>
                      Try again
                    </button>
                  )}
                  {error.line !== null && (
                    <button type="button" className="link-btn" onClick={() => onRevealLine(error.line as number)}>
                      Go to line {error.line}
                    </button>
                  )}
                  <button type="button" className="link-btn secondary" onClick={onPickExample}>
                    Load an example
                  </button>
                </div>
              </div>
            ) : blocked ? (
              <div className="sheet-empty">
                <h2>This one needs a server.</h2>
                <p>
                  PlantUML draws on a server. Nothing has left your browser.
                </p>
                <div className="fix">
                  <button type="button" className="link-btn" onClick={onReviewRemote}>
                    Send to {(serverHost ?? 'plantuml.com').replace(/^www\./, '')}
                  </button>
                  <button type="button" className="link-btn secondary" onClick={onKeepLocal}>
                    Keep it local
                  </button>
                </div>
              </div>
            ) : showable && shown ? (
              <DiagramFrame
                svg={shown.svg}
                format={format}
                camera={camera}
                onCamera={onCamera}
                onScale={onScale}
                selectedKeys={selectedKeys}
                onPickShape={onPickShape}
                onInteract={retireHint}
                flowing={flowing}
                onPlaceNodes={onPlaceNodes}
              />
            ) : (
              <div className="sheet-empty">
                <h2>The sheet is blank.</h2>
                <p>Write on the left, or start from an example.</p>
                <div className="fix">
                  <button type="button" className="link-btn" onClick={startExamples.onStartFlowchart}>
                    Flowchart
                  </button>
                  <button type="button" className="link-btn" onClick={startExamples.onStartSequence}>
                    Sequence
                  </button>
                  <button type="button" className="link-btn" onClick={startExamples.onStartSchema}>
                    Schema
                  </button>
                </div>
              </div>
            )}

            {showable && shown && hintVisible && (
              <span className="sheet-hint">
                {format === 'graphviz'
                  ? 'Scroll to zoom · drag a shape to place it · drag the paper to pan'
                  : 'Scroll to zoom · drag to pan'}
              </span>
            )}
          </div>

          {selectionNote && <p className="sheet-selection-note">{selectionNote}</p>}

          {showable && shown ? (
            <DrawingNotes
              format={format}
              codeLanguage={codeLanguage}
              serverHost={serverHost}
              notes={shown.notes}
            />
          ) : null}

          {showable && shown ? (
            <DiagramDescription
              description={shown.accessibility.description}
              descriptionSource={shown.accessibility.descriptionSource}
              source={shown.source}
            />
          ) : null}

          <TitleBlock
            docName={docName}
            format={format}
            rendered={showable ? shown : null}
            rendering={rendering && !blocked}
            error={error}
            blocked={blocked}
            serverHost={serverHost}
            current={current}
          />
        </div>
      </div>
    </section>
  );
}
