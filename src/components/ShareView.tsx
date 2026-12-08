import { useEffect, useRef, useState } from 'react';
import { FORMATS } from '../lib/formats';
import type { RenderedDiagram, ShareState } from '../lib/types';
import { isAbortError, RenderError, renderDiagram } from '../lib/engines';
import { DEFAULT_PLANTUML_SERVER } from '../lib/engines/plantuml-config';
import { accessibleName } from '../lib/a11y';
import { FIT_CAMERA, zoomStepTarget, type PreviewCamera } from '../lib/previewCamera';
import { openBlankStudio, readShareFromLocation, shareFailureCopy, type ShareFailureReason } from '../lib/share';
import { copyPng, downloadPng, downloadSvg } from '../lib/export';
import { DiagramDescription } from './DiagramDescription';
import { DiagramFrame } from './DiagramFrame';
import { ExportMenu } from './ExportMenu';
import { TitleBlock } from './TitleBlock';
import { ZoomControls } from './ZoomControls';
import { Mark } from './icons';

type Loaded =
  | { status: 'decoding' }
  | { status: 'invalid'; reason: ShareFailureReason }
  | { status: 'share'; share: ShareState };

interface Props {
  /** Load the studio with this link's diagram, as an explicit reader action. */
  onOpenStudio: () => void;
}

function serverHost(): string {
  try {
    return new URL(DEFAULT_PLANTUML_SERVER).host.replace(/^www\./, '');
  } catch {
    return 'plantuml.com';
  }
}

/**
 * The read-only face of a share link. It decodes the source, draws it, and
 * offers exports plus one explicit door into the studio. It deliberately knows
 * nothing about the recovery draft, the saved library, settings or Monaco: none
 * of those modules are in its import graph, so a share or embed never writes
 * local state and never downloads the editor.
 */
export function ShareView({ onOpenStudio }: Props) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'decoding' });
  const [remoteApproved, setRemoteApproved] = useState(false);
  const [rendered, setRendered] = useState<RenderedDiagram | null>(null);
  const [error, setError] = useState<RenderError | null>(null);
  const [rendering, setRendering] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // The read-only view still gets a camera: a shared diagram can be inspected at
  // 100% like one in the studio, it just has no source to click through to.
  const [camera, setCamera] = useState<PreviewCamera>(FIT_CAMERA);
  const [scale, setScale] = useState(1);
  const errorRef = useRef<HTMLDivElement>(null);

  const share = loaded.status === 'share' ? loaded.share : null;
  const failure =
    loaded.status === 'invalid' ? { reason: loaded.reason, ...shareFailureCopy(loaded.reason) } : null;
  const remote = share ? FORMATS[share.f].engine === 'plantuml' : false;
  const host = serverHost();
  const name = failure
    ? 'Unreadable share link'
    : (rendered?.accessibility.name ?? (share ? accessibleName(share.n, share.f) : 'Shared drawing'));

  useEffect(() => {
    let cancelled = false;
    void readShareFromLocation().then((result) => {
      if (cancelled) return;
      setLoaded(result.ok ? { status: 'share', share: result.share } : { status: 'invalid', reason: result.reason });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // A dead end deserves the reader's attention: the alert is announced and
  // focused, so the next Tab starts from the way out rather than page chrome.
  useEffect(() => {
    if (loaded.status === 'invalid') errorRef.current?.focus();
  }, [loaded.status]);

  useEffect(() => {
    document.title = `${name} — Graphver`;
  }, [name]);

  useEffect(() => {
    if (!share) return;
    if (FORMATS[share.f].engine === 'plantuml' && !remoteApproved) return;

    let cancelled = false;
    const controller = new AbortController();
    setRendering(true);
    setError(null);
    renderDiagram(share.f, share.c, { codeLanguage: share.l, signal: controller.signal, docName: share.n ?? null })
      .then((result) => {
        if (!cancelled) setRendered(result);
      })
      .catch((cause: unknown) => {
        if (cancelled || isAbortError(cause)) return;
        setError(
          cause instanceof RenderError
            ? cause
            : new RenderError(cause instanceof Error ? cause.message : String(cause), share.f),
        );
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [share, remoteApproved, attempt]);

  const canExport = Boolean(rendered?.svg) && !error && !rendering;
  const baseName = share ? `graphver-${share.f}` : 'graphver-diagram';
  const status =
    failure || error ? 'error' : rendering || loaded.status === 'decoding' ? 'rendering' : rendered ? 'ok' : 'idle';
  const statusText = failure
    ? 'Link not readable'
    : error
      ? 'Not drawn'
      : rendering || loaded.status === 'decoding'
        ? 'Drawing…'
        : 'Read-only';

  const exportSvg = () => {
    if (!rendered || !canExport) return;
    downloadSvg(rendered.svg, baseName);
    setNotice('SVG downloaded');
  };

  const exportPng = async () => {
    if (!rendered || !canExport) return;
    try {
      await downloadPng(rendered.svg, baseName);
      setNotice('PNG downloaded');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Export failed');
    }
  };

  const copyImage = async () => {
    if (!rendered || !canExport) return;
    try {
      await copyPng(rendered.svg);
      setNotice('Image copied to the clipboard');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Copy failed');
    }
  };

  return (
    <div className="app share-app">
      <header className="rail share-rail">
        <a className="brand" href="./" aria-label="Graphver">
          <Mark className="brand-mark" />
          <span className="wordmark">Graphver</span>
        </a>
        <span className="share-badge">Read-only</span>
        <div className="grow" />
        <div className="rail-actions">
          <ExportMenu
            disabled={!canExport}
            onCopyImage={() => void copyImage()}
            onExportSvg={exportSvg}
            onExportPng={() => void exportPng()}
          />
          {share && (
            <button type="button" className="btn primary share-open" onClick={onOpenStudio} aria-label="Open in studio">
              <span className="lbl">Open in studio</span>
            </button>
          )}
        </div>
      </header>

      <main className="draw share-main" aria-label="Drawing" aria-busy={rendering}>
        <div className="pane-head draw-head share-draw-head">
          <h1 className="share-name">{name}</h1>
          {share && <span className="share-format">{FORMATS[share.f].label}</span>}
          <span className="grow" />
          {rendered && !error && (
            <ZoomControls
              camera={camera}
              onZoomStep={(direction) =>
                setCamera((current) => {
                  const base = current.mode === 'fit' ? scale : current.zoom;
                  const target = zoomStepTarget(base, direction);
                  if (target === null) return current.mode === 'fit' ? current : FIT_CAMERA;
                  return { mode: 'zoom', zoom: target, panX: 0, panY: 0 };
                })
              }
              onActualSize={() => setCamera({ mode: 'zoom', zoom: 1, panX: 0, panY: 0 })}
              onFit={() => setCamera(FIT_CAMERA)}
            />
          )}
        </div>

        <div className="sheet-wrap">
          <div className="sheet">
            <div className="sheet-canvas">
              {loaded.status === 'decoding' ? (
                <div className="sheet-empty">
                  <h2>Unpacking the shared drawing…</h2>
                  <p>The source travels inside the link; nothing is stored from this view.</p>
                </div>
              ) : failure ? (
                <div
                  className="sheet-error share-error"
                  data-reason={failure.reason}
                  role="alert"
                  aria-labelledby="share-error-title"
                  aria-describedby="share-error-detail"
                  ref={errorRef}
                  tabIndex={-1}
                >
                  <h2 id="share-error-title">{failure.title}</h2>
                  <p className="sheet-error-detail" id="share-error-detail">
                    {failure.detail}
                  </p>
                  <div className="fix">
                    <button type="button" className="link-btn" onClick={() => openBlankStudio()}>
                      Open a blank studio
                    </button>
                  </div>
                </div>
              ) : remote && !remoteApproved ? (
                <div className="sheet-empty">
                  <h2>This diagram lives on a server.</h2>
                  <p>PlantUML is drawn by {host}. Nothing has been sent from this view.</p>
                  <div className="fix">
                    <button type="button" className="link-btn" onClick={() => setRemoteApproved(true)}>
                      Render from {host}
                    </button>
                  </div>
                </div>
              ) : error ? (
                <div className="sheet-error">
                  <h2>This drawing could not be shown.</h2>
                  <p className="sheet-error-detail">{error.message}</p>
                  <div className="fix">
                    {error.retryable && (
                      <button type="button" className="link-btn" onClick={() => setAttempt((value) => value + 1)}>
                        Try again
                      </button>
                    )}
                    <button type="button" className="link-btn secondary" onClick={onOpenStudio}>
                      Open in studio
                    </button>
                  </div>
                </div>
              ) : rendered ? (
                <DiagramFrame
                  svg={rendered.svg}
                  format={share?.f ?? 'mermaid'}
                  camera={camera}
                  onCamera={setCamera}
                  onScale={setScale}
                />
              ) : (
                <div className="sheet-empty">
                  <h2>Drawing the shared diagram…</h2>
                  <p>The renderer is being fetched for this drawing alone.</p>
                </div>
              )}

              {rendered?.notes.length ? (
                <div className="sheet-notes">{rendered.notes.map((note) => `· ${note}`).join('  ')}</div>
              ) : null}
            </div>

            {rendered && !error && (
              <DiagramDescription
                defaultOpen
                description={rendered.accessibility.description}
                descriptionSource={rendered.accessibility.descriptionSource}
                source={rendered.source}
              />
            )}

            {share && (
              <TitleBlock
                docName={rendered?.accessibility.name ?? null}
                format={share.f}
                rendered={error ? null : rendered}
                rendering={rendering}
                error={error}
                blocked={remote && !remoteApproved}
                serverHost={remote ? host : null}
                current
              />
            )}
          </div>
        </div>
      </main>

      <footer className="plate share-plate">
        <span className="plate-item">
          <span className="status-dot" data-state={status} aria-hidden="true" />
          {statusText}
        </span>
        <span className="plate-rule" aria-hidden="true" />
        <span className="plate-item dim">Graphver · read-only share</span>
        <span className="grow" />
        {notice && (
          <span className="plate-item share-notice" role="status">
            {notice}
          </span>
        )}
      </footer>
    </div>
  );
}
