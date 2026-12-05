import type { FormatId, RenderedDiagram } from '../lib/types';
import type { RenderError } from '../lib/engines';
import { FORMATS } from '../lib/formats';
import { DiagramFrame } from './DiagramFrame';
import { DiagramDescription } from './DiagramDescription';
import { TitleBlock } from './TitleBlock';
import { Fit, Minus, Plus } from './icons';

interface StartExample {
  onStartFlowchart: () => void;
  onStartSequence: () => void;
  onStartSchema: () => void;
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
  rendered: RenderedDiagram | null;
  error: RenderError | null;
  errorLineText: string | null;
  rendering: boolean;
  current: boolean;
  blocked: boolean;
  serverHost: string | null;
  zoom: number;
  landedTick: number;
  onZoom: (zoom: number) => void;
  onFit: () => void;
  onRevealLine: (line: number) => void;
  onRetry: () => void;
  onPickExample: () => void;
  onReviewRemote: () => void;
  onKeepLocal: () => void;
  startExamples: StartExample;
}

export function PreviewPane({
  docName,
  format,
  rendered,
  error,
  errorLineText,
  rendering,
  current,
  blocked,
  serverHost,
  zoom,
  landedTick,
  onZoom,
  onFit,
  onRevealLine,
  onRetry,
  onPickExample,
  onReviewRemote,
  onKeepLocal,
  startExamples,
}: Props) {
  const percent = Math.round(zoom * 100);
  const shown = blocked ? null : rendered;
  const showable = Boolean(shown?.svg) && !error;
  const stale = Boolean(showable) && (rendering || !current);
  const exampleFormat = FORMATS[format].label;

  return (
    <section className="draw" aria-label="Drawing">
      <div className="pane-head draw-head">
        <span className="grow" />
        <div className="zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => onZoom(zoom - 0.1)} aria-label="Zoom out" title="Zoom out">
            <Minus />
          </button>
          <span className="zoom-readout" aria-live="polite">
            {percent}%
          </span>
          <button type="button" onClick={() => onZoom(zoom + 0.1)} aria-label="Zoom in" title="Zoom in">
            <Plus />
          </button>
          <span className="zoom-rule" aria-hidden="true" />
          <button type="button" onClick={onFit} aria-label="Fit to sheet" title="Fit to sheet (0)">
            <Fit />
          </button>
        </div>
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
              <div className="sheet-error" role="alert">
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
              <DiagramFrame svg={shown.svg} zoom={zoom} />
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

            {shown?.notes.length ? (
              <div className="sheet-notes">{shown.notes.map((note) => `· ${note}`).join('  ')}</div>
            ) : null}
          </div>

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

          <span className="sr-only" aria-live="polite">
            {rendering ? `Drawing the ${exampleFormat} diagram.` : null}
          </span>
        </div>
      </div>
    </section>
  );
}
