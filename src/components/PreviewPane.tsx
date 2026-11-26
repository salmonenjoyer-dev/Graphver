import type { RenderedDiagram } from '../lib/types';
import { DiagramFrame } from './DiagramFrame';
import type { RenderError } from '../lib/engines';
import { Fit, Minus, Plus, Download, Copy } from './icons';

interface Props {
  formatLabel: string;
  rendered: RenderedDiagram | null;
  error: RenderError | null;
  rendering: boolean;
  zoom: number;
  onZoom: (zoom: number) => void;
  onFit: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  onCopyImage: () => void;
  onRevealLine: (line: number) => void;
  onPickExample: () => void;
}

function sanitize(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+="[^"]*"/gi, '')
    .replace(/\son[a-z]+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

export function PreviewPane({
  formatLabel,
  rendered,
  error,
  rendering,
  zoom,
  onZoom,
  onFit,
  onExportSvg,
  onExportPng,
  onCopyImage,
  onRevealLine,
  onPickExample,
}: Props) {
  const percent = Math.round(zoom * 100);
  const hasDiagram = Boolean(rendered?.svg) && !error;

  return (
    <section className="preview-pane" aria-label="Preview">
      <div className="preview-bar">
        <span className="label">Preview</span>
        <button type="button" className="btn icon ghost" onClick={() => onZoom(zoom - 0.1)} aria-label="Zoom out" title="Zoom out">
          <Minus />
        </button>
        <span className="zoom-readout" aria-live="polite">
          {percent}%
        </span>
        <button type="button" className="btn icon ghost" onClick={() => onZoom(zoom + 0.1)} aria-label="Zoom in" title="Zoom in">
          <Plus />
        </button>
        <button type="button" className="btn icon ghost" onClick={onFit} aria-label="Fit to sheet" title="Fit to sheet (0)">
          <Fit />
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="btn ghost"
          onClick={onCopyImage}
          disabled={!hasDiagram}
          title="Copy the drawing as a PNG"
        >
          <Copy />
          <span className="btn-text">Copy image</span>
        </button>
        <button type="button" className="btn ghost" onClick={onExportSvg} disabled={!hasDiagram} title="Download SVG">
          <Download />
          <span className="btn-text">SVG</span>
        </button>
        <button type="button" className="btn ghost" onClick={onExportPng} disabled={!hasDiagram} title="Download PNG">
          <span className="btn-text">PNG</span>
        </button>
      </div>

      <div className="sheet-viewport">
        <div className="sheet" data-stale={rendering && hasDiagram}>
          {rendering && <div className="loading-strip" aria-hidden />}

          {error ? (
            <div className="sheet-error" role="alert">
              <div className="rule" />
              <h2>This could not be drawn</h2>
              <pre>{error.message}</pre>
              <div className="fix">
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
          ) : rendered ? (
            <>
              <div className="sheet-canvas">
                <DiagramFrame svg={sanitize(rendered.svg)} zoom={zoom} />
              </div>
              {rendered.notes.length > 0 && (
                <div className="notes">{rendered.notes.map((note) => `· ${note}`).join('  ')}</div>
              )}
            </>
          ) : (
            <div className="sheet-empty">
              <h2>Nothing to draw yet</h2>
              <p>Write on the left, or load an example to see how a diagram becomes a drawing.</p>
            </div>
          )}

          <div className="sheet-titleblock">
            <span className="tb-name">graphver</span>
            <span className="tb-sep">/</span>
            <span>{formatLabel.toLowerCase()}</span>
            <span className="tb-sep">/</span>
            <span className="tb-grow" />
            {rendered && !error && (
              <>
                <span>
                  {rendered.nodes > 0 ? `${rendered.nodes} shapes` : 'shapes unknown'}
                  {rendered.edges > 0 ? ` · ${rendered.edges} links` : ''}
                </span>
                <span className="tb-sep">/</span>
                <span className="tb-flag" data-engine={rendered.engine}>
                  {rendered.engine === 'server' ? 'server render' : 'local render'}
                </span>
                <span className="tb-sep">/</span>
                <span>{rendered.ms} ms</span>
              </>
            )}
            {!rendered && <span>empty sheet</span>}
            {error && <span>not drawn</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
