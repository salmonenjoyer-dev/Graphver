import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FORMATS } from './lib/formats';
import type { FormatId, RenderedDiagram, SavedDoc } from './lib/types';
import { detectFormat, type Detection } from './lib/detect';
import { renderDiagram, RenderError } from './lib/engines';
import { buildShareUrl, readShareFromLocation } from './lib/share';
import { loadSettings, saveSettings, listDocs, saveDoc, removeDoc, newDocId } from './lib/storage';
import { downloadPng, downloadSvg, copyPng } from './lib/export';
import { FormatMenu } from './components/FormatMenu';
import { Sidebar } from './components/Sidebar';
import { EditorPane, type EditorApi } from './components/EditorPane';
import { PreviewPane } from './components/PreviewPane';
import { StatusBar } from './components/StatusBar';
import { ShareDialog } from './components/ShareDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { Mark, Panels, Share, Download, Sun, Moon, Settings, Check } from './components/icons';

const CODE_LANGUAGES = ['java', 'typescript', 'python', 'go', 'rust', 'csharp', 'kotlin'];

export default function App() {
  const initial = useMemo(() => loadSettings(), []);

  const [theme, setTheme] = useState<'dark' | 'light'>(initial.theme);
  const [format, setFormat] = useState<FormatId>('mermaid');
  const [code, setCode] = useState<string>(FORMATS.mermaid.starter);
  const [codeLanguage, setCodeLanguage] = useState('java');
  const [docName, setDocName] = useState<string | null>(null);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [docs, setDocs] = useState<SavedDoc[]>(() => listDocs());
  const [tab, setTab] = useState<'examples' | 'files'>('examples');
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 860px)').matches);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    window.matchMedia('(max-width: 860px)').matches ? false : initial.sidebarOpen,
  );
  const [split, setSplit] = useState(initial.split);
  const [dragging, setDragging] = useState(false);
  const [plantumlServer, setPlantumlServer] = useState(initial.plantumlServer);

  const [rendered, setRendered] = useState<RenderedDiagram | null>(null);
  const [error, setError] = useState<RenderError | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderTick, setRenderTick] = useState(0);

  const [detected, setDetected] = useState<Detection | null>(null);
  const [zoom, setZoom] = useState(1);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [lines, setLines] = useState(1);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const editorApi = useRef<EditorApi | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const renderSeq = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const splitRef = useRef(split);
  splitRef.current = split;

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  /* ------------------------------------------------------------ boot */

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const shared = await readShareFromLocation();
      if (cancelled || !shared) return;
      setFormat(shared.f);
      setCode(shared.c);
      setDocName(null);
      setActiveDocId(null);
      setLines(shared.c.split(/\r?\n/).length);
      showToast('Opened the diagram from this link');
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  useEffect(() => {
    setLines(code.split(/\r?\n/).length);
  }, [code]);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 860px)');
    const onChange = (event: MediaQueryListEvent) => setNarrow(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    saveSettings({ theme, plantumlServer, sidebarOpen, split });
  }, [theme, plantumlServer, sidebarOpen, split]);

  useEffect(() => {
    document.title = docName ? `${docName} — Graphver` : 'Graphver — a diagram-as-code studio';
  }, [docName]);

  /* ------------------------------------------------------------ detection */

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const found = detectFormat(code);
      setDetected(found && found.id !== format ? found : null);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [code, format]);

  /* ------------------------------------------------------------ rendering */

  useEffect(() => {
    const seq = (renderSeq.current += 1);
    setRendering(true);
    const timer = window.setTimeout(() => {
      renderDiagram(format, code, { plantumlServer, codeLanguage })
        .then((result) => {
          if (seq !== renderSeq.current) return;
          setRendered(result);
          setError(null);
        })
        .catch((cause: unknown) => {
          if (seq !== renderSeq.current) return;
          setError(cause instanceof RenderError ? cause : new RenderError(String(cause), format));
        })
        .finally(() => {
          if (seq === renderSeq.current) setRendering(false);
        });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [format, code, plantumlServer, codeLanguage, renderTick]);

  /* ------------------------------------------------------------ share */

  useEffect(() => {
    if (!shareOpen) return;
    let cancelled = false;
    setShareUrl(null);
    void buildShareUrl({ v: 1, f: format, c: code }).then((url) => {
      if (!cancelled) setShareUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [shareOpen, format, code]);

  /* ------------------------------------------------------------ actions */

  const language = format === 'code' ? codeLanguage : FORMATS[format].monaco;
  const baseName = (docName?.trim() || `graphver-${format}`).replace(/[^\w.-]+/g, '-');

  const changeFormat = useCallback(
    (next: FormatId) => {
      const pristine = code.trim() === FORMATS[format].starter.trim();
      setFormat(next);
      if (pristine) {
        setCode(FORMATS[next].starter);
        setDocName(null);
        setActiveDocId(null);
      } else {
        showToast(`Kept your text — ${FORMATS[next].label} will try to draw it`);
      }
      setZoom(1);
    },
    [code, format, showToast],
  );

  const acceptDetected = useCallback(() => {
    if (!detected) return;
    setFormat(detected.id);
    setDetected(null);
    showToast(`Switched to ${FORMATS[detected.id].label}`);
  }, [detected, showToast]);

  const pickExample = useCallback(
    (source: string, title: string) => {
      setCode(source);
      setDocName(title);
      setActiveDocId(null);
      setZoom(1);
      setError(null);
    },
    [],
  );

  const handleSave = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const id = activeDocId ?? newDocId();
      const next = saveDoc({ id, name: trimmed, format, code });
      setDocs(next);
      setActiveDocId(id);
      setDocName(trimmed);
      showToast('Saved in this browser');
    },
    [activeDocId, code, format, showToast],
  );

  const openDoc = useCallback(
    (doc: SavedDoc) => {
      setFormat(doc.format);
      setCode(doc.code);
      setDocName(doc.name);
      setActiveDocId(doc.id);
      setZoom(1);
      setError(null);
      if (window.matchMedia('(max-width: 860px)').matches) setSidebarOpen(false);
    },
    [],
  );

  const deleteDoc = useCallback(
    (id: string) => {
      setDocs(removeDoc(id));
      if (activeDocId === id) {
        setActiveDocId(null);
        setDocName(null);
      }
      showToast('Deleted');
    },
    [activeDocId, showToast],
  );

  const exportSvg = useCallback(() => {
    if (!rendered) return;
    downloadSvg(rendered.svg, baseName);
    showToast('SVG downloaded');
  }, [rendered, baseName, showToast]);

  const exportPng = useCallback(async () => {
    if (!rendered) return;
    try {
      await downloadPng(rendered.svg, baseName);
      showToast('PNG downloaded');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Export failed');
    }
  }, [rendered, baseName, showToast]);

  const copyImage = useCallback(async () => {
    if (!rendered) return;
    try {
      await copyPng(rendered.svg);
      showToast('Image copied to the clipboard');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Copy failed');
    }
  }, [rendered, showToast]);

  const copyShareInline = useCallback(async () => {
    const url = await buildShareUrl({ v: 1, f: format, c: code });
    try {
      await navigator.clipboard.writeText(url);
      showToast('Share link copied');
    } catch {
      setShareOpen(true);
    }
  }, [code, format, showToast]);

  const changeZoom = useCallback((next: number) => {
    setZoom(Math.min(3, Math.max(0.3, Math.round(next * 100) / 100)));
  }, []);

  /* ------------------------------------------------------------ keyboard */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === 'enter') {
        event.preventDefault();
        setRenderTick((tick) => tick + 1);
      } else if (key === 's') {
        event.preventDefault();
        handleSave(docName ?? `Untitled ${FORMATS[format].label}`);
      } else if (key === 'b') {
        event.preventDefault();
        setSidebarOpen((open) => !open);
      } else if (key === '0') {
        event.preventDefault();
        setZoom(1);
      } else if (key === '=' || key === '+') {
        event.preventDefault();
        setZoom((current) => Math.min(3, current + 0.1));
      } else if (key === '-') {
        event.preventDefault();
        setZoom((current) => Math.max(0.3, current - 0.1));
      } else if (key === 'c' && event.shiftKey) {
        event.preventDefault();
        void copyShareInline();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [copyShareInline, docName, format, handleSave]);

  /* ------------------------------------------------------------ splitter */

  const startDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    event.preventDefault();
    const rect = workspace.getBoundingClientRect();
    const sidebar = workspace.querySelector<HTMLElement>('.sidebar');
    const sidebarWidth = sidebar ? sidebar.getBoundingClientRect().width : 0;
    const usable = rect.width - sidebarWidth;
    if (usable <= 0) return;
    setDragging(true);

    const move = (moveEvent: PointerEvent) => {
      const ratio = (moveEvent.clientX - rect.left - sidebarWidth) / usable;
      setSplit(Math.min(0.8, Math.max(0.25, ratio)));
    };
    const stop = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }, []);

  const formatDef = FORMATS[format];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Mark className="brand-mark" />
          <span className="brand-name">Graphver</span>
          <span className="brand-sub">diagram-as-code studio</span>
        </div>

        <FormatMenu value={format} onChange={changeFormat} />

        <div className="topbar-grow" />

        <div className="actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-pressed={sidebarOpen}
            title="Show or hide the side panel (Ctrl/Cmd+B)"
          >
            <Panels />
          </button>
          <button type="button" className="btn ghost" onClick={() => setShareOpen(true)} title="Share link and embed code">
            <Share />
            <span className="btn-text">Share</span>
          </button>
          <button type="button" className="btn" onClick={() => void exportPng()} disabled={!rendered || Boolean(error)} title="Download PNG">
            <Download />
            <span className="btn-text">Export</span>
          </button>
          <button
            type="button"
            className="btn icon ghost"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Switch to the light bench' : 'Switch to the dark bench'}
            title={theme === 'dark' ? 'Light bench' : 'Dark bench'}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </button>
          <button type="button" className="btn icon ghost" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings">
            <Settings />
          </button>
        </div>
      </header>

      <div className="workspace" ref={workspaceRef} style={{ ["--split" as string]: String(split) } as React.CSSProperties}>
        {sidebarOpen && narrow && (
          <button type="button" className="drawer-scrim" aria-label="Close the panel" onClick={() => setSidebarOpen(false)} />
        )}
        {sidebarOpen && (
          <Sidebar
            format={format}
            tab={tab}
            onTab={setTab}
            onPickExample={(source, title) => {
              pickExample(source, title);
              if (narrow) setSidebarOpen(false);
            }}
            docs={docs}
            activeDocId={activeDocId}
            onOpenDoc={openDoc}
            onDeleteDoc={deleteDoc}
            onSave={handleSave}
            currentName={docName ?? ''}
          />
        )}

        <section className="editor-pane" aria-label="Source">
          <div className="editor-strip">
            <span className="name">{formatDef.label.toLowerCase()}</span>
            <span>{formatDef.extensions[0]}</span>
            <span>
              {docName ? (
                'saved'
              ) : (
                'not saved'
              )}
            </span>
            <span className="spacer" />
            {format === 'code' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                language
                <select
                  value={codeLanguage}
                  onChange={(event) => setCodeLanguage(event.target.value)}
                  aria-label="Source language"
                  style={{
                    height: 20,
                    background: 'var(--panel-2)',
                    color: 'var(--ink-2)',
                    border: '1px solid var(--line)',
                    borderRadius: 2,
                    fontSize: 10.5,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {CODE_LANGUAGES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <EditorPane
            value={code}
            language={language}
            theme={theme}
            onChange={setCode}
            onCursor={(line, column) => setCursor({ line, column })}
            onReady={(api) => {
              editorApi.current = api;
            }}
          />
        </section>

        <div
          className="splitter"
          data-dragging={dragging}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the editor"
          onPointerDown={startDrag}
          onDoubleClick={() => setSplit(0.52)}
        >
          {dragging && <span className="splitter-ratio">{Math.round(split * 100)}%</span>}
        </div>

        <PreviewPane
          formatLabel={formatDef.label}
          rendered={rendered}
          error={error}
          rendering={rendering}
          zoom={zoom}
          onZoom={changeZoom}
          onFit={() => setZoom(1)}
          onExportSvg={exportSvg}
          onExportPng={() => void exportPng()}
          onCopyImage={() => void copyImage()}
          onRevealLine={(line) => editorApi.current?.revealLine(line)}
          onPickExample={() => {
            setTab('examples');
            setSidebarOpen(true);
          }}
        />
      </div>

      <StatusBar
        formatLabel={formatDef.label}
        line={cursor.line}
        column={cursor.column}
        lines={lines}
        rendering={rendering}
        errorMessage={error?.message ?? null}
        meta={rendered}
        detected={detected}
        onAcceptDetected={acceptDetected}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
      />

      <ShareDialog
        open={shareOpen}
        url={shareUrl}
        formatLabel={formatDef.label}
        onClose={() => setShareOpen(false)}
        onCopied={showToast}
      />

      <SettingsDialog
        open={settingsOpen}
        theme={theme}
        plantumlServer={plantumlServer}
        onTheme={setTheme}
        onPlantumlServer={setPlantumlServer}
        onClose={() => setSettingsOpen(false)}
      />

      {toast && (
        <div className="toast" role="status">
          <Check size={13} />
          {toast}
        </div>
      )}
    </div>
  );
}
