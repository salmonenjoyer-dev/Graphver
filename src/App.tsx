import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FORMATS } from './lib/formats';
import type { FormatId, RenderedDiagram, SavedDoc, ShareState } from './lib/types';
import { detectFormat, type Detection } from './lib/detect';
import { guessLanguage } from './lib/converters/code';
import { isAbortError, isChunkLoadError, renderDiagram, RenderError } from './lib/engines';
import { collectShapes, indexShapes, noLineCopy, selectedCopy, shapeLine } from './lib/previewShapes';
import { hasFlowableEdges } from './lib/previewFlow';
import { writePositions, type NodePosition } from './lib/graphvizLayout';
import { FIT_CAMERA, zoomStepTarget, type PreviewCamera } from './lib/previewCamera';
import { normalizePlantumlServer } from './lib/engines/plantuml-config';
import { renderAnnouncement } from './lib/renderAnnouncement';
import {
  buildShareUrl,
  clearShareFromLocation,
  readSharePayload,
  readShareFromLocation,
  shareFailureCopy,
} from './lib/share';
import {
  DOCS_STORAGE_KEY,
  loadSettings,
  saveSettings,
  listDocs,
  saveDoc,
  removeDoc,
  restoreDoc,
  replaceDocs,
  newDocId,
} from './lib/storage';
import { snapshotFor, undoReattaches, UNDO_DELETE_WINDOW_MS } from './lib/library';
import { readRecoveryDraft, recoverSession, writeRecoveryDraft } from './lib/draft';
import { replacementAsks, type BenchSource } from './lib/replacement';
import { useReplacementGuard } from './lib/useReplacementGuard';
import { dismissFirstRunGuide, firstRunDismissed, shouldShowFirstRun } from './lib/firstRun';
import { approvePlantumlServer, isPlantumlServerApproved } from './lib/consent';
import { downloadPng, downloadSvg, copyPng, copyText, triggerDownload } from './lib/export';
import {
  backupFailureCopy,
  LibraryBackupError,
  MAX_BACKUP_BYTES,
  mergeLibraries,
  mergeSummary,
  parseLibraryBackup,
  serializeLibrary,
} from './lib/libraryBackup';
import {
  downloadSourceFile,
  readSourceFile,
  sourceFileName,
  SourceFileError,
  type OpenedSource,
} from './lib/sourceFile';
import { RemoteRenderDialog } from './components/RemoteRenderDialog';
import { ReplaceSourceDialog } from './components/ReplaceSourceDialog';
import { RecoveryNotice } from './components/RecoveryNotice';
import { FirstRun } from './components/FirstRun';
import { FormatMenu } from './components/FormatMenu';
import { ExportMenu } from './components/ExportMenu';
import { LibraryPanel } from './components/LibraryPanel';
import { LibraryFullDialog } from './components/LibraryFullDialog';
import { RestoreBackupDialog } from './components/RestoreBackupDialog';
import { EditorPane } from './components/EditorPane';
import { PlainEditor } from './components/PlainEditor';
import { editorModeFor, type EditorApi, type EditorMode } from './lib/sourceEditor';
import { PreviewPane } from './components/PreviewPane';
import { StatusBar } from './components/StatusBar';
import { RenderAnnouncement } from './components/RenderAnnouncement';
import { ShareDialog } from './components/ShareDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { Toast } from './components/Toast';
import { Mark, Panels, Share, Sun, Moon, Settings } from './components/icons';

const CODE_LANGUAGES = ['java', 'typescript', 'python', 'go', 'rust', 'csharp', 'kotlin'];
const DRAFT_DEBOUNCE_MS = 600;
/** On a phone the bench shows one pane at a time instead of two cramped ones. */
type BenchView = 'write' | 'drawing';

/** The shape the reader picked, and the line the live source showed at pick time. */
interface ShapeSelection {
  key: string;
  line: number | null;
  /** Caret position at pick time: an unmapped pick is released once it moves. */
  pickedAt: { line: number; column: number };
}

/** A save waiting for the user to name the drawing that makes room for it. */
interface RoomRequest {
  name: string;
  docs: SavedDoc[];
  resolve: (removeId: string | null) => void;
}

export default function App() {
  const initial = useMemo(() => loadSettings(), []);
  // A share link is an explicit open, but it still goes through the replacement
  // guard: the draft stays the bench until the link is allowed to replace it.
  const boot = useMemo(() => {
    const docs = listDocs();
    const draft = readRecoveryDraft();
    const session = draft ? recoverSession(draft, docs) : null;
    return {
      docs,
      session,
      // "Open in studio" mounts the studio with the link still in the address
      // bar, so the boot effect below replaces the source through the guard.
      shared: readSharePayload() !== null,
      firstRun: shouldShowFirstRun({
        hasSavedDocs: docs.length > 0,
        hasRecoveredSession: session !== null,
        dismissed: firstRunDismissed(),
      }),
    };
  }, []);
  const session = boot.session;

  const [theme, setTheme] = useState<'dark' | 'light'>(initial.theme);
  const [format, setFormat] = useState<FormatId>(session?.format ?? 'mermaid');
  const [code, setCode] = useState<string>(session?.source ?? FORMATS.mermaid.starter);
  const [codeLanguage, setCodeLanguage] = useState(session?.codeLanguage ?? 'java');
  const [docName, setDocName] = useState<string | null>(session?.name ?? null);
  const [activeDocId, setActiveDocId] = useState<string | null>(session?.activeDocId ?? null);
  // What the bench was loaded, saved or recovered as. A replacement only asks
  // when the bench no longer matches this, unless a recovery draft is involved:
  // recovered work is unsaved even before the first edit.
  const [origin, setOrigin] = useState<BenchSource>({
    code: session?.source ?? FORMATS.mermaid.starter,
    format: session?.format ?? 'mermaid',
    codeLanguage: session?.codeLanguage ?? 'java',
  });
  const [recoveredWork, setRecoveredWork] = useState(Boolean(session?.recoveredAt));
  const [docs, setDocs] = useState<SavedDoc[]>(boot.docs);
  // The first run is the one moment the bench has something to teach: the
  // three tasks show inline and the Library stays closed until asked for. On
  // every later empty visit the Library resumes opening by itself.
  const [firstRunOpen, setFirstRunOpen] = useState(boot.firstRun);
  const [libraryOpen, setLibraryOpen] = useState(!boot.firstRun && boot.docs.length === 0 && !session);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [editorMode, setEditorMode] = useState<EditorMode>(() =>
    editorModeFor({
      narrow: window.matchMedia('(max-width: 480px)').matches,
      coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    }),
  );
  const [view, setView] = useState<BenchView>('drawing');
  const [split, setSplit] = useState(initial.split);
  const [dragging, setDragging] = useState(false);
  const [plantumlServer, setPlantumlServer] = useState(initial.plantumlServer);

  const [rendered, setRendered] = useState<RenderedDiagram | null>(null);
  const [renderedKey, setRenderedKey] = useState<string | null>(null);
  const [error, setError] = useState<RenderError | null>(null);
  // The failing source line is captured when the render fails. Reading it from
  // the live editor later would quote whatever the line has become since.
  const [errorQuote, setErrorQuote] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [landedTick, setLandedTick] = useState(0);
  // Only completed/failed renders write here; transient drawing states stay silent.
  const [announcement, setAnnouncement] = useState<string | null>(null);

  const [detected, setDetected] = useState<Detection | null>(null);
  const [camera, setCamera] = useState<PreviewCamera>(FIT_CAMERA);
  // The scale the sheet is actually showing; the step buttons need it while the
  // camera is in Fit mode, where the number depends on the pane size.
  const [previewScale, setPreviewScale] = useState(1);
  // A presentation switch, not part of the document: it runs the reader's eye
  // along the connectors and leaves the drawing and its exports untouched.
  const [flowing, setFlowing] = useState(false);
  const [selection, setSelection] = useState<ShapeSelection | null>(null);
  const [caretMuted, setCaretMuted] = useState(false);
  const [selectionNote, setSelectionNote] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [lines, setLines] = useState(1);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [remoteBlocked, setRemoteBlocked] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentVersion, setConsentVersion] = useState(0);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(
    session?.savedDoc
      ? snapshotFor(session.savedDoc.format, session.savedDoc.code, session.savedDoc.codeLanguage ?? 'java')
      : null,
  );
  const [recoveredAt, setRecoveredAt] = useState<number | null>(session?.recoveredAt ?? null);
  const [recoveryRefused, setRecoveryRefused] = useState(false);
  const [draftConflict, setDraftConflict] = useState(false);
  const [editorEpoch, setEditorEpoch] = useState(0);
  // A Library save waiting on the user's choice of which drawing makes room.
  const [roomRequest, setRoomRequest] = useState<RoomRequest | null>(null);
  // The drawing deleted inside the undo window, retained here until it closes.
  const [undoDoc, setUndoDoc] = useState<SavedDoc | null>(null);
  /** A validated backup file waiting for the user to merge or replace. */
  const [restoreRequest, setRestoreRequest] = useState<{ docs: SavedDoc[]; name: string } | null>(null);

  const editorApi = useRef<EditorApi | null>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const renderSeq = useRef(0);
  // Escape silences the caret-derived ring until the caret moves again, so the
  // shape the reader just dismissed does not reappear on the same line. Both
  // coordinates are kept: a move within one line is still a move.
  const mutedCaret = useRef<{ line: number; column: number } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const storageWarned = useRef(false);
  const editorEpochRef = useRef(0);
  // Once someone picks an editor by hand, resizing must not take it away again.
  const editorModeChosen = useRef(false);
  const editorModeFocus = useRef(false);
  const draftBaseline = useRef<string | null>(null);
  const activeDocIdRef = useRef<string | null>(null);
  // A save in flight reserves its document id for the epoch that started it, so
  // overlapping saves share one document without leaking the id into a new editor.
  const pendingDocIdRef = useRef<{ id: string; epoch: number } | null>(null);
  const roomRequestRef = useRef<RoomRequest | null>(null);
  const undoDocRef = useRef<SavedDoc | null>(null);
  const undoWasActiveRef = useRef(false);
  const undoTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // A pending choice or undo copy lives only in this tab; leaving the page ends
  // the offer rather than leaving a promise waiting forever.
  useEffect(() => {
    return () => {
      window.clearTimeout(undoTimer.current);
      roomRequestRef.current?.resolve(null);
    };
  }, []);

  // Replacing the source starts a fresh bench: a new editor, and a caret at the
  // top rather than wherever the previous document was left.
  const resetEditor = useCallback(() => {
    setEditorEpoch((epoch) => epoch + 1);
    setCursor({ line: 1, column: 1 });
  }, []);

  // A new document starts at Fit, with no shape picked. A render never calls
  // this: typing must not move the camera.
  const resetPreview = useCallback(() => {
    setCamera(FIT_CAMERA);
    setSelection(null);
    setSelectionNote(null);
  }, []);

  const approvedServer = useMemo(
    () => isPlantumlServerApproved(plantumlServer),
    [plantumlServer, consentVersion],
  );
  const needsConsent = format === 'plantuml' && !approvedServer;
  const blocked = needsConsent && remoteBlocked;
  const documentSnapshot = snapshotFor(format, code, codeLanguage);
  const renderIdentity = `${format}\n${docName ?? ''}\n${plantumlServer}\n${codeLanguage}\n${code}`;
  const documentDirty = !activeDocId || savedSnapshot !== documentSnapshot;
  const recovered = recoveredAt !== null && documentDirty;
  const renderedCurrent = renderedKey === renderIdentity;

  // Which parts of the drawing can be picked, and which line each one declares.
  // The SVG is parsed once per completed render; only the line search repeats as
  // the source changes.
  const previewShapes = useMemo(() => {
    if (!rendered?.svg) return [];
    const doc = new DOMParser().parseFromString(rendered.svg, 'image/svg+xml');
    return collectShapes(doc, format);
  }, [rendered, format]);
  // A drawing made of connectors can show flow; one made only of shapes cannot,
  // so the play control only appears where it would do something.
  const flowable = useMemo(
    () => (rendered?.svg ? hasFlowableEdges(rendered.svg, format) : false),
    [rendered, format],
  );
  const shapeIndex = useMemo(
    // Map against the source that actually produced this drawing, not the live
    // draft: the map then changes once per completed render instead of on every
    // keystroke, and the line it reveals belongs to the shape you clicked.
    () => indexShapes(previewShapes, rendered?.source ?? '', format),
    [previewShapes, rendered, format],
  );
  // The caret's own ring only means something once the drawing reflects the
  // source the caret is in. While a render is in flight the old drawing's line
  // numbers are stale, so highlighting follows the next completed render.
  const caretKeys = renderedCurrent ? (shapeIndex.lineKeys.get(cursor.line) ?? []) : [];
  const selectedKeys = useMemo(
    () =>
      selection && shapeIndex.byKey.has(selection.key) ? [selection.key] : caretMuted ? [] : caretKeys,
    [selection, caretMuted, shapeIndex, caretKeys],
  );

  // Any real caret move ends the Escape silence.
  useEffect(() => {
    if (!caretMuted) return;
    const muted = mutedCaret.current;
    if (!muted || muted.line !== cursor.line || muted.column !== cursor.column) {
      mutedCaret.current = null;
      setCaretMuted(false);
    }
  }, [caretMuted, cursor.column, cursor.line]);

  // A click keeps its exact shape ringed while the caret stays on its line; a
  // caret move elsewhere hands the ring back to whatever line it landed on. A
  // shape with no line (a tree root, say) is released by the first caret move
  // too, instead of pinning the ring forever.
  useEffect(() => {
    if (!selection) return;
    const shape = shapeIndex.byKey.get(selection.key);
    if (!shape) {
      setSelection(null);
      setSelectionNote(null);
      return;
    }
    const caretLeft =
      selection.line === null
        ? cursor.line !== selection.pickedAt.line || cursor.column !== selection.pickedAt.column
        : cursor.line !== selection.line;
    if (caretLeft) {
      setSelection(null);
      setSelectionNote(null);
    }
  }, [cursor.column, cursor.line, selection, shapeIndex]);

  const serverHost = useMemo(() => {
    try {
      return new URL(plantumlServer).host;
    } catch {
      return null;
    }
  }, [plantumlServer]);

  const formatDef = FORMATS[format];
  const docTitle = docName?.trim() || 'Untitled drawing';
  const baseName = (docName?.trim() || `graphver-${format}`).replace(/[^\w.-]+/g, '-');
  const fileName = sourceFileName(docName, format, codeLanguage);
  const saveLabel = recovered ? 'Recovered' : !activeDocId ? 'Unsaved' : documentDirty ? 'Modified' : 'Saved';
  const errorLineText = errorQuote;
  const canExport = Boolean(rendered?.svg) && !error && !rendering && renderedCurrent && !blocked;
  // A save waiting on room owns the screen: every other dialog yields to it.
  const dialogOpen = (open: boolean) => open && roomRequest === null;

  // Every example, saved drawing and share link replaces the source through
  // this one guard; a new replacement path added later calls requestReplacement.
  const {
    pending: pendingReplacement,
    request: requestReplacement,
    proceed: proceedReplacement,
    cancel: cancelReplacement,
  } = useReplacementGuard(replacementAsks({ code, format, codeLanguage }, origin, recoveredWork));

  /* ------------------------------------------------------------ boot */

  const applyShared = useCallback(
    (shared: ShareState) => {
      const language = shared.l ?? codeLanguage;
      setFormat(shared.f);
      setCode(shared.c);
      if (shared.l) setCodeLanguage(shared.l);
      setDocName(shared.n ?? null);
      setActiveDocId(null);
      setSavedSnapshot(null);
      setRecoveredAt(null);
      setRecoveredWork(false);
      setOrigin({ code: shared.c, format: shared.f, codeLanguage: language });
      setLibraryOpen(false);
      resetEditor();
      resetPreview();
      setLines(shared.c.split(/\r?\n/).length);
      // The link has been read; keeping it in the address bar would replay the
      // same replacement after a reload.
      clearShareFromLocation();
      showToast('Opened the diagram from this link');
    },
    [codeLanguage, resetEditor, resetPreview, showToast],
  );

  const openSharedLink = useCallback(
    (shared: ShareState) => {
      requestReplacement({
        target: 'the diagram from this link',
        open: () => applyShared(shared),
        // Cancelling must not replay the link after a reload, but the bench and
        // its identity stay exactly as the user left them.
        abandon: clearShareFromLocation,
      });
    },
    [applyShared, requestReplacement],
  );

  // The boot link is read once, even though the callback that applies it is
  // recreated whenever its inputs change.
  const openSharedLinkRef = useRef(openSharedLink);
  useEffect(() => {
    openSharedLinkRef.current = openSharedLink;
  }, [openSharedLink]);

  useEffect(() => {
    if (!boot.shared) return;
    let cancelled = false;
    void (async () => {
      const result = await readShareFromLocation();
      if (cancelled) return;
      // A rejected link must never become the starter diagram by accident:
      // leave this bench's source as it was and say what went wrong.
      if (!result.ok) {
        showToast(shareFailureCopy(result.reason).title);
        return;
      }
      openSharedLinkRef.current(result.share);
    })();
    return () => {
      cancelled = true;
    };
  }, [boot.shared, showToast]);

  // A link pasted into the address bar of an open tab is the same replacement
  // path as one followed at boot, so it goes through the guard too.
  useEffect(() => {
    const onHashChange = () => {
      if (readSharePayload() === null) return;
      void (async () => {
        const result = await readShareFromLocation();
        if (!result.ok) {
          showToast(shareFailureCopy(result.reason).title);
          return;
        }
        openSharedLink(result.share);
      })();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [openSharedLink, showToast]);

  useEffect(() => {
    setLines(code.split(/\r?\n/).length);
  }, [code]);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)');
    const onChange = (event: MediaQueryListEvent) => setNarrow(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const width = window.matchMedia('(max-width: 480px)');
    const pointer = window.matchMedia('(pointer: coarse)');
    const follow = () => {
      if (editorModeChosen.current) return;
      setEditorMode(editorModeFor({ narrow: width.matches, coarsePointer: pointer.matches }));
    };
    width.addEventListener('change', follow);
    pointer.addEventListener('change', follow);
    return () => {
      width.removeEventListener('change', follow);
      pointer.removeEventListener('change', follow);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const saved = saveSettings({ theme, plantumlServer, sidebarOpen: libraryOpen, split });
    if (!saved && !storageWarned.current) {
      storageWarned.current = true;
      showToast('Settings could not be saved in this browser');
    }
  }, [theme, plantumlServer, libraryOpen, split, showToast]);

  /* ------------------------------------------------------------ recovery */

  useEffect(() => {
    const snapshot = JSON.stringify({ code, format, codeLanguage, docName, activeDocId });
    // The first pass records the starting point; only a real edit writes.
    if (draftBaseline.current === null) {
      draftBaseline.current = snapshot;
      return;
    }
    if (draftBaseline.current === snapshot) return;

    let cancelled = false;
    // Capture the edit time when it happens, not when the debounced write runs,
    // so a late write cannot claim to be newer than another tab's draft.
    const editedAt = Date.now();
    const timer = window.setTimeout(() => {
      void writeRecoveryDraft({
        source: code,
        format,
        codeLanguage,
        name: docName,
        documentId: activeDocId,
        editedAt,
      }).then((result) => {
        if (cancelled) return;
        if (result.status === 'refused') {
          setRecoveryRefused(true);
          setDraftConflict(false);
          return;
        }
        draftBaseline.current = snapshot;
        setRecoveryRefused(false);
        setDraftConflict(result.status === 'stale');
      });
    }, DRAFT_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, format, codeLanguage, docName, activeDocId]);

  useEffect(() => {
    editorEpochRef.current = editorEpoch;
    activeDocIdRef.current = activeDocId;
  }, [editorEpoch, activeDocId]);

  useEffect(() => {
    document.title = docName ? `${docName} — Graphver` : 'Graphver — a diagram-as-code studio';
  }, [docName]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DOCS_STORAGE_KEY) setDocs(listDocs());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!activeDocId) return;
    const stored = docs.find((doc) => doc.id === activeDocId);
    if (!stored) {
      setActiveDocId(null);
      setSavedSnapshot(null);
      return;
    }
    const snapshot = snapshotFor(stored.format, stored.code, stored.codeLanguage ?? 'java');
    setSavedSnapshot((current) => (current === snapshot ? current : snapshot));
  }, [docs, activeDocId]);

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
    (renderSeq.current += 1);
    if (!code.trim()) {
      setRendering(false);
      setRendered(null);
      setRenderedKey(null);
      setError(null);
      setErrorQuote(null);
      setAnnouncement(null);
      return;
    }
    if (needsConsent) {
      setRendering(false);
      setError(null);
      setErrorQuote(null);
      setAnnouncement(null);
      if (!remoteBlocked) {
        setSettingsOpen(false);
        setConsentOpen(true);
      }
      return;
    }

    const seq = renderSeq.current;
    const key = renderIdentity;
    // A new identity, a withdrawn approval or an unmount cancels the request
    // that preceded it; the sheet only ever has one remote render in flight.
    const controller = new AbortController();
    setRendering(true);
    const timer = window.setTimeout(() => {
      renderDiagram(format, code, { plantumlServer, codeLanguage, signal: controller.signal, docName })
        .then((result) => {
          if (seq !== renderSeq.current) return;
          setRendered(result);
          setRenderedKey(key);
          setError(null);
          setErrorQuote(null);
          setLandedTick((tick) => tick + 1);
          setAnnouncement(
            renderAnnouncement({
              status: 'drawn',
              format,
              engine: result.engine,
              ms: result.ms,
              serverHost,
              notes: result.notes,
            }),
          );
        })
        .catch((cause: unknown) => {
          // Cancellation is not a failure: the user typed past this request and
          // must not see it flash a stale error.
          if (seq !== renderSeq.current || isAbortError(cause)) return;
          const failure =
            cause instanceof RenderError
              ? cause
              : new RenderError(String(cause), format, null, isChunkLoadError(cause));
          setError(failure);
          setErrorQuote(failure.line != null ? (code.split(/\r?\n/)[failure.line - 1] ?? null) : null);
          setAnnouncement(renderAnnouncement({ status: 'failed', format, line: failure.line }));
        })
        .finally(() => {
          if (seq === renderSeq.current) setRendering(false);
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [renderIdentity, renderTick, needsConsent, remoteBlocked]);

  /* ------------------------------------------------------------ share */

  useEffect(() => {
    if (!shareOpen) return;
    let cancelled = false;
    setShareUrl(null);
    setShareError(null);
    void buildShareUrl({ v: 1, f: format, c: code, n: docName?.trim() || undefined, l: codeLanguage })
      .then((url) => {
        if (!cancelled) setShareUrl(url);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setShareError(cause instanceof Error ? cause.message : 'The share link could not be built.');
      });
    return () => {
      cancelled = true;
    };
  }, [shareOpen, format, code, docName, codeLanguage]);

  /* ------------------------------------------------------------ actions */

  const language = format === 'code' ? codeLanguage : formatDef.monaco;

  const changeFormat = useCallback(
    (next: FormatId) => {
      const pristine = code.trim() === FORMATS[format].starter.trim();
      setFormat(next);
      if (pristine) {
        const starter = FORMATS[next].starter;
        const language = next === 'code' ? (FORMATS.code.codeLanguage ?? 'java') : codeLanguage;
        setCode(starter);
        if (next === 'code') setCodeLanguage(language);
        setDocName(null);
        setActiveDocId(null);
        setRecoveredAt(null);
        setRecoveredWork(false);
        resetEditor();
        // A pristine switch swaps the starter in, so the new format is clean.
        setOrigin({ code: starter, format: next, codeLanguage: language });
      } else {
        showToast(`Kept your text — ${FORMATS[next].label} will try to draw it`);
      }
      setRemoteBlocked(false);
      setConsentOpen(false);
      resetPreview();
    },
    [code, codeLanguage, format, resetEditor, resetPreview, showToast],
  );

  const acceptDetected = useCallback(() => {
    if (!detected) return;
    setFormat(detected.id);
    if (detected.id === 'code') setCodeLanguage(guessLanguage(code));
    setDetected(null);
    resetPreview();
    showToast(`Switched to ${FORMATS[detected.id].label}`);
  }, [code, detected, resetPreview, showToast]);

  const loadExample = useCallback((target: FormatId, source: string, title: string, language: string) => {
    setFormat(target);
    setCode(source);
    setCodeLanguage(language);
    setDocName(title);
    setActiveDocId(null);
    setSavedSnapshot(null);
    setRecoveredAt(null);
    setRecoveredWork(false);
    setOrigin({ code: source, format: target, codeLanguage: language });
    resetEditor();
    resetPreview();
    setRemoteBlocked(false);
    setConsentOpen(false);
    setError(null);
    setErrorQuote(null);
    setLibraryOpen(false);
  }, [resetEditor, resetPreview]);

  const pickExample = useCallback(
    (source: string, title: string, language?: string) => {
      // The prompt is modal too; never stack it over an open Library. Cancel
      // brings the Library back where the choice was made.
      setLibraryOpen(false);
      requestReplacement({
        target: `the "${title}" example`,
        open: () => loadExample(format, source, title, language ?? codeLanguage),
        abandon: () => setLibraryOpen(true),
      });
    },
    [codeLanguage, format, loadExample, requestReplacement],
  );

  const startExample = useCallback(
    (target: FormatId, exampleTitle: string) => {
      const def = FORMATS[target];
      const example = def.examples.find((item) => item.title === exampleTitle) ?? def.examples[0];
      requestReplacement({
        target: `the "${example.title}" example`,
        open: () => loadExample(target, example.source, example.title, example.language ?? def.codeLanguage ?? 'java'),
      });
    },
    [loadExample, requestReplacement],
  );

  const applyOpenedSource = useCallback(
    (opened: OpenedSource) => {
      setFormat(opened.format);
      setCode(opened.source);
      setCodeLanguage(opened.codeLanguage);
      setDocName(opened.name);
      setActiveDocId(null);
      setSavedSnapshot(null);
      setRecoveredAt(null);
      setRecoveredWork(false);
      setOrigin({ code: opened.source, format: opened.format, codeLanguage: opened.codeLanguage });
      resetEditor();
      resetPreview();
      setRemoteBlocked(false);
      setConsentOpen(false);
      setError(null);
      setErrorQuote(null);
      setDetected(null);
      setLibraryOpen(false);
    },
    [resetEditor, resetPreview],
  );

  // Reading and validating happen before the guard is asked: a refused file can
  // never replace, or even prompt over, the work on the bench.
  const openSourceFile = useCallback(
    async (file: File) => {
      let opened: OpenedSource;
      try {
        opened = await readSourceFile(file, { fallbackFormat: format });
      } catch (cause) {
        showToast(cause instanceof SourceFileError ? cause.message : 'The source file could not be opened.');
        return;
      }
      requestReplacement({
        target: `the file "${file.name}"`,
        open: () => {
          applyOpenedSource(opened);
          showToast(`Opened ${file.name} as ${FORMATS[opened.format].label}`);
        },
      });
    },
    [applyOpenedSource, format, requestReplacement, showToast],
  );

  const saveSource = useCallback(() => {
    downloadSourceFile(code, fileName);
    showToast('Source downloaded');
  }, [code, fileName, showToast]);

  const dismissFirstRun = useCallback(() => {
    setFirstRunOpen(false);
    // The guide still closes when the browser refuses the write; it just comes
    // back next time, which is the only honest outcome without storage.
    if (!dismissFirstRunGuide()) {
      showToast('Dismissed for this visit — this browser will not remember it');
    }
  }, [showToast]);

  /**
   * Ask which saved drawing makes room. The save waits here: nothing is
   * removed and nothing is written until the user names one, or cancels.
   */
  const askForRoom = useCallback((name: string, fullDocs: SavedDoc[]): Promise<string | null> => {
    return new Promise((resolve) => {
      const request: RoomRequest = { name, docs: fullDocs, resolve };
      roomRequestRef.current = request;
      setRoomRequest(request);
    });
  }, []);

  const answerRoom = useCallback((removeId: string | null) => {
    const request = roomRequestRef.current;
    roomRequestRef.current = null;
    setRoomRequest(null);
    request?.resolve(removeId);
  }, []);

  const handleSave = useCallback(
    async (name: string): Promise<boolean> => {
      const trimmed = name.trim();
      if (!trimmed) return false;
      // One limit decision at a time; a second save must wait for this one.
      if (roomRequestRef.current) return false;
      const epoch = editorEpochRef.current;
      const pending = pendingDocIdRef.current;
      const id =
        activeDocIdRef.current ??
        (pending && pending.epoch === epoch ? pending.id : null) ??
        newDocId();
      // Reserve the id before awaiting so overlapping saves write the same document.
      pendingDocIdRef.current = { id, epoch };
      activeDocIdRef.current ??= id;
      const abandonReservation = () => {
        if (pendingDocIdRef.current?.id === id) pendingDocIdRef.current = null;
        if (activeDocIdRef.current === id && !listDocs().some((doc) => doc.id === id)) {
          activeDocIdRef.current = null;
        }
      };

      const payload = {
        id,
        name: trimmed,
        format,
        code,
        codeLanguage: format === 'code' ? codeLanguage : undefined,
      };
      let result = await saveDoc(payload);
      if (result.status === 'full') {
        const removeId = await askForRoom(trimmed, result.docs);
        if (!removeId) {
          abandonReservation();
          return false;
        }
        result = await saveDoc(payload, { removeId });
      }
      if (result.status === 'full') {
        abandonReservation();
        showToast('Could not save — the Library is still at its limit');
        return false;
      }
      if (result.status === 'refused') {
        abandonReservation();
        showToast('Could not save — this browser refused the write');
        return false;
      }
      if (pendingDocIdRef.current?.id === id) pendingDocIdRef.current = null;
      setDocs(result.docs);
      if (editorEpochRef.current !== epoch) return true;
      setActiveDocId(id);
      setDocName(trimmed);
      setSavedSnapshot(snapshotFor(format, code, codeLanguage));
      setRecoveredAt(null);
      setRecoveredWork(false);
      setOrigin({ code, format, codeLanguage });
      showToast('Saved in this browser');
      return true;
    },
    [askForRoom, code, codeLanguage, format, showToast],
  );

  const saveAndReplace = useCallback(async () => {
    const saved = await handleSave(docName ?? `Untitled ${FORMATS[format].label}`);
    if (saved) proceedReplacement();
  }, [docName, format, handleSave, proceedReplacement]);

  const openDoc = useCallback(
    (doc: SavedDoc) => {
      setLibraryOpen(false);
      requestReplacement({
        target: `the saved drawing "${doc.name}"`,
        abandon: () => setLibraryOpen(true),
        open: () => {
          const language = doc.codeLanguage ?? 'java';
          setFormat(doc.format);
          setCode(doc.code);
          setCodeLanguage(language);
          setDocName(doc.name);
          setActiveDocId(doc.id);
          setSavedSnapshot(snapshotFor(doc.format, doc.code, language));
          setRecoveredAt(null);
          setRecoveredWork(false);
          setOrigin({ code: doc.code, format: doc.format, codeLanguage: language });
          resetEditor();
          resetPreview();
          setRemoteBlocked(false);
          setError(null);
          setErrorQuote(null);
          setLibraryOpen(false);
        },
      });
    },
    [requestReplacement, resetEditor, resetPreview],
  );

  const deleteDoc = useCallback(
    async (id: string) => {
      // Capture the copy to offer back before the write removes it.
      const deleted = listDocs().find((doc) => doc.id === id) ?? docs.find((doc) => doc.id === id) ?? null;
      const next = await removeDoc(id);
      if (!next) {
        showToast('Could not delete — this browser refused the write');
        return;
      }
      setDocs(next);
      const wasActive = activeDocIdRef.current === id;
      if (wasActive) {
        setActiveDocId(null);
        setDocName(null);
        setSavedSnapshot(null);
      }
      if (!deleted) return;
      // One undo slot: a second delete replaces the first and ends its countdown.
      window.clearTimeout(undoTimer.current);
      undoDocRef.current = deleted;
      undoWasActiveRef.current = wasActive;
      setUndoDoc(deleted);
      undoTimer.current = window.setTimeout(() => {
        undoDocRef.current = null;
        undoWasActiveRef.current = false;
        setUndoDoc(null);
      }, UNDO_DELETE_WINDOW_MS);
    },
    [docs, showToast],
  );

  const undoDelete = useCallback(async () => {
    const deleted = undoDocRef.current;
    if (!deleted) return;
    const wasActive = undoWasActiveRef.current;
    window.clearTimeout(undoTimer.current);
    undoDocRef.current = null;
    undoWasActiveRef.current = false;
    setUndoDoc(null);

    const result = await restoreDoc(deleted);
    if (result.status === 'refused') {
      showToast('Could not restore — this browser refused the write');
      return;
    }
    if (result.status === 'full') {
      showToast('Could not restore — the Library is full');
      return;
    }
    setDocs(result.docs);
    // The drawing returns to the bench only if the bench is still the drawing
    // that was deleted; work opened or edited since keeps its own document.
    if (undoReattaches(deleted, wasActive, { activeDocId, snapshot: documentSnapshot })) {
      setActiveDocId(deleted.id);
      setDocName(deleted.name);
      setSavedSnapshot(snapshotFor(deleted.format, deleted.code, deleted.codeLanguage ?? 'java'));
    }
    showToast(`Restored "${deleted.name}"`);
  }, [activeDocId, documentSnapshot, showToast]);

  const backupLibrary = useCallback(() => {
    try {
      triggerDownload(
        new Blob([serializeLibrary(docs)], { type: 'application/json;charset=utf-8' }),
        'graphver-library.json',
      );
      showToast(`Backed up ${docs.length} ${docs.length === 1 ? 'drawing' : 'drawings'}`);
    } catch {
      showToast('Could not build the backup file');
    }
  }, [docs, showToast]);

  const chooseRestoreFile = useCallback(
    async (file: File) => {
      if (file.size > MAX_BACKUP_BYTES) {
        showToast(backupFailureCopy('too-large'));
        return;
      }
      try {
        const incoming = parseLibraryBackup(await file.text());
        // The restore prompt replaces the Library that opened it, so the two
        // focus traps are never live at once.
        setLibraryOpen(false);
        setRestoreRequest({ docs: incoming, name: file.name });
      } catch (cause) {
        if (cause instanceof LibraryBackupError) {
          showToast(backupFailureCopy(cause.reason));
          return;
        }
        showToast('That backup could not be read');
      }
    },
    [showToast],
  );

  const applyRestore = useCallback(
    async (mode: 'merge' | 'replace') => {
      const request = restoreRequest;
      if (!request) return;
      setRestoreRequest(null);

      const outcome = mode === 'merge' ? mergeLibraries(docs, request.docs) : null;
      const next = await replaceDocs(outcome ? outcome.docs : request.docs);
      if (!next) {
        showToast('Could not restore — the Library would hold more drawings than it keeps');
        return;
      }
      setDocs(next);
      if (outcome) {
        showToast(mergeSummary(outcome));
      } else {
        // Replacing can remove the drawing on the bench; it is not the open one any more.
        if (activeDocIdRef.current && !next.some((doc) => doc.id === activeDocIdRef.current)) {
          setActiveDocId(null);
          setSavedSnapshot(null);
        }
        showToast(`Library replaced with ${next.length} ${next.length === 1 ? 'drawing' : 'drawings'}`);
      }
    },
    [docs, restoreRequest, showToast],
  );

  const exportSvg = useCallback(() => {
    if (!rendered || rendering || !renderedCurrent) return;
    downloadSvg(rendered.svg, baseName);
    showToast('SVG downloaded');
  }, [rendered, rendering, renderedCurrent, baseName, showToast]);

  const exportPng = useCallback(async () => {
    if (!rendered || rendering || !renderedCurrent) return;
    try {
      await downloadPng(rendered.svg, baseName);
      showToast('PNG downloaded');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Export failed');
    }
  }, [rendered, rendering, renderedCurrent, baseName, showToast]);

  const copyImage = useCallback(async () => {
    if (!rendered || rendering || !renderedCurrent) return;
    try {
      await copyPng(rendered.svg);
      showToast('Image copied to the clipboard');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Copy failed');
    }
  }, [rendered, rendering, renderedCurrent, showToast]);

  const copyShareInline = useCallback(async () => {
    try {
      const url = await buildShareUrl({
        v: 1,
        f: format,
        c: code,
        n: docName?.trim() || undefined,
        l: codeLanguage,
      });
      await copyText(url);
      showToast('Share link copied');
    } catch {
      // The fallback dialog is modal too; never stack it on an open Library.
      setLibraryOpen(false);
      setShareOpen(true);
    }
  }, [code, codeLanguage, docName, format, showToast]);

  const retryRender = useCallback(() => {
    setError(null);
    setErrorQuote(null);
    setRenderTick((tick) => tick + 1);
  }, []);

  /**
   * The step buttons move through the zoom ladder. In Fit mode their starting
   * point is the scale the sheet reported, so the first press lands on the next
   * real percentage rather than guessing.
   */
  const changeZoomStep = useCallback(
    (direction: 1 | -1) => {
      setCamera((current) => {
        const base = current.mode === 'fit' ? previewScale : current.zoom;
        const target = zoomStepTarget(base, direction);
        // No rung in that direction: change nothing. Clamping to the other end
        // would move the drawing the wrong way (a 10% Fit asked to go smaller).
        if (target === null) return current;
        return { mode: 'zoom', zoom: target, panX: 0, panY: 0 };
      });
    },
    [previewScale],
  );

  const changeActualSize = useCallback(() => {
    setCamera({ mode: 'zoom', zoom: 1, panX: 0, panY: 0 });
  }, []);

  const fitPreview = useCallback(() => {
    setCamera(FIT_CAMERA);
  }, []);

  const chooseEditorMode = useCallback((mode: EditorMode) => {
    editorModeChosen.current = true;
    editorModeFocus.current = true;
    setEditorMode(mode);
  }, []);

  useEffect(() => {
    // The clicked switch keeps focus; hand it to the editor that just replaced it
    // so typing continues where the other one left off.
    if (!editorModeFocus.current) return;
    editorModeFocus.current = false;
    editorApi.current?.focus();
  }, [editorMode]);

  const showView = useCallback((next: BenchView) => {
    setView(next);
    // A hidden pane cannot take focus; put the caret back once it is laid out.
    if (next === 'write') window.requestAnimationFrame(() => editorApi.current?.focus());
  }, []);

  /**
   * A pick in the drawing: ring it and take the reader to the line that made it.
   * The source stays the truth — when the line cannot be found unambiguously the
   * shape is still ringed and the sheet says so, but the caret does not move.
   */
  const pickShape = useCallback(
    (key: string | null) => {
      // A pick is an explicit choice, so it ends any Escape silence.
      mutedCaret.current = null;
      setCaretMuted(false);
      if (!key) {
        setSelection(null);
        setSelectionNote(null);
        // Clicking the paper clears the ring, including the caret's own; the
        // caret has not moved, so silence it until it does.
        mutedCaret.current = { line: cursor.line, column: cursor.column };
        setCaretMuted(true);
        return;
      }
      const shape = shapeIndex.byKey.get(key);
      if (!shape) {
        setSelection(null);
        setSelectionNote(null);
        return;
      }
      // Map against the live draft, not the retained drawing: if the reader
      // clicked while a render was in flight, the shape is the same but the line
      // may have moved. The line is then right for the source they are editing.
      const line = shapeLine(shape, code, format).line;
      setSelection({ key, line, pickedAt: { line: cursor.line, column: cursor.column } });
      if (line === null) {
        setSelectionNote(noLineCopy(shape));
        setAnnouncement(selectedCopy(shape, null));
        return;
      }
      setSelectionNote(null);
      setAnnouncement(selectedCopy(shape, line));
      // Keep the status plate and the reverse highlight in step even when the
      // plain editor's programmatic selection emits no event of its own.
      setCursor({ line, column: 1 });
      if (narrow) {
        showView('write');
        window.requestAnimationFrame(() => editorApi.current?.revealLine(line));
      } else {
        editorApi.current?.revealLine(line);
      }
    },
    [code, cursor.column, cursor.line, format, narrow, shapeIndex, showView],
  );

  /**
   * A shape was dropped somewhere new. The source is the drawing's truth, so
   * the drop is written back into it as pinned positions: the code pane and the
   * sheet go on describing the same drawing, and the move survives a save or a
   * share link. Only Graphviz offers this, because only its language carries
   * coordinates; the preview never starts the gesture for another renderer.
   */
  const placeNodes = useCallback(
    (positions: NodePosition[]): boolean => {
      const written = writePositions(code, positions);
      if (!written) {
        showToast('Could not place the shape — the drawing has no closing brace to write into');
        return false;
      }
      // A drop that rounds to the same place changes nothing, so no render will
      // follow; tell the sheet to put the shape back rather than wait for one.
      if (written.source === code) return false;
      // Patch just the written block so the caret keeps its place; the editor's
      // change event carries the new source back through the normal render path.
      editorApi.current?.replaceRange(written.edit.from, written.edit.to, written.edit.text);
      setCode(written.source);
      return true;
    },
    [code, showToast],
  );

  const updatePlantumlServer = useCallback(
    (value: string): boolean => {
      const normalized = normalizePlantumlServer(value);
      if (!normalized) {
        showToast('Use a plain https:// PlantUML server URL');
        return false;
      }
      if (normalized === plantumlServer) return true;
      setPlantumlServer(normalized);
      setRemoteBlocked(false);
      setConsentOpen(false);
      return true;
    },
    [plantumlServer, showToast],
  );

  const approveRemote = useCallback(() => {
    if (!approvePlantumlServer(plantumlServer)) {
      setConsentOpen(false);
      setRemoteBlocked(true);
      showToast('Could not save the approval — the diagram was not sent');
      return;
    }
    setConsentVersion((version) => version + 1);
    setConsentOpen(false);
    setRemoteBlocked(false);
    setRenderTick((tick) => tick + 1);
  }, [plantumlServer, showToast]);

  const cancelRemote = useCallback(() => {
    setConsentOpen(false);
    setRemoteBlocked(true);
    showToast('PlantUML diagram not sent');
  }, [showToast]);

  /* ------------------------------------------------------------ keyboard */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A focused sheet handles its own zoom keys; those events are already
      // handled (and default-prevented), so this window listener must not apply
      // the same step a second time.
      if (event.defaultPrevented) return;
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === 'enter') {
        event.preventDefault();
        setRenderTick((tick) => tick + 1);
      } else if (key === 's') {
        event.preventDefault();
        void handleSave(docName ?? `Untitled ${FORMATS[format].label}`);
      } else if (key === 'b') {
        event.preventDefault();
        if (settingsOpen || shareOpen || consentOpen || pendingReplacement || roomRequest || restoreRequest) return;
        setLibraryOpen((open) => !open);
      } else if (key === '0') {
        event.preventDefault();
        fitPreview();
      } else if (key === '=' || key === '+') {
        event.preventDefault();
        changeZoomStep(1);
      } else if (key === '-') {
        event.preventDefault();
        changeZoomStep(-1);
      } else if (key === 'c' && event.shiftKey) {
        event.preventDefault();
        if (settingsOpen || shareOpen || consentOpen || pendingReplacement || roomRequest || restoreRequest) return;
        void copyShareInline();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    changeZoomStep,
    consentOpen,
    copyShareInline,
    docName,
    fitPreview,
    format,
    handleSave,
    pendingReplacement,
    restoreRequest,
    roomRequest,
    settingsOpen,
    shareOpen,
  ]);

  // Escape clears a picked shape anywhere on the bench, without stealing the
  // key from an open dialog (those listen on their own and stop at the modal).
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSelection(null);
      setSelectionNote(null);
      mutedCaret.current = { line: cursor.line, column: cursor.column };
      setCaretMuted(true);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [cursor.line]);

  /* ------------------------------------------------------------ splitter */

  const nudgeSplit = useCallback((delta: number) => {
    setSplit((current) => Math.min(0.8, Math.max(0.25, current + delta)));
  }, []);

  const startDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const workspace = workspaceRef.current;
      if (!workspace) return;
      event.preventDefault();
      const rect = workspace.getBoundingClientRect();
      setDragging(true);

      const move = (moveEvent: PointerEvent) => {
        const ratio = narrow
          ? (moveEvent.clientY - rect.top) / rect.height
          : (moveEvent.clientX - rect.left) / rect.width;
        setSplit(Math.min(0.8, Math.max(0.25, ratio)));
      };
      const stop = () => {
        setDragging(false);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    },
    [narrow],
  );

  return (
    <div className="app">
      <header className="rail">
        <a className="brand" href="./" aria-label="Graphver">
          <Mark className="brand-mark" />
          <span className="wordmark">Graphver</span>
        </a>

        <div className="doc">
          <span className="doc-name">{docTitle}</span>
          {documentDirty && <span className="dirty" title="Unsaved changes" role="img" aria-label="Unsaved changes" />}
        </div>

        <div className="grow" />

        <div className="view-switch" role="group" aria-label="Bench view">
          <button type="button" aria-pressed={view === 'write'} onClick={() => showView('write')} title="Show the source editor">
            Write
          </button>
          <button
            type="button"
            aria-pressed={view === 'drawing'}
            onClick={() => showView('drawing')}
            title="Show the drawing"
          >
            Draw
          </button>
        </div>

        <div className="rail-actions">
          <button
            type="button"
            className="ghost"
            onClick={() => setLibraryOpen((open) => !open)}
            aria-expanded={libraryOpen}
            title="Library (Ctrl/Cmd+B)"
          >
            <Panels />
            <span className="lbl">Library</span>
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setShareOpen(true)}
            title="Share link and embed code"
          >
            <Share />
            <span className="lbl">Share</span>
          </button>
          <ExportMenu
            disabled={!canExport}
            sourceName={fileName}
            onCopyImage={() => void copyImage()}
            onExportSvg={exportSvg}
            onExportPng={() => void exportPng()}
            onOpenSource={(file) => void openSourceFile(file)}
            onDownloadSource={saveSource}
          />
          <span className="rail-rule short" aria-hidden="true" />
          <button
            type="button"
            className="icon ghost"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Switch to the light bench' : 'Switch to the dark bench'}
            title={theme === 'dark' ? 'Light bench' : 'Dark bench'}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </button>
          <button type="button" className="icon ghost" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings">
            <Settings />
          </button>
        </div>
      </header>

      <div className="notices">
        <RecoveryNotice
          recoveredAt={documentDirty ? recoveredAt : null}
          refused={recoveryRefused}
          conflict={draftConflict}
        />
        {firstRunOpen && (
          <FirstRun
            onStartExample={() => {
              startExample('mermaid', 'How this app renders');
              // On a stacked bench the source is hidden behind the drawing, and
              // the first task is an edit, so bring the editor forward.
              showView('write');
            }}
            onBrowseExamples={() => setLibraryOpen(true)}
            onDismiss={dismissFirstRun}
          />
        )}
      </div>

      <main
        className="bench"
        data-view={view}
        ref={workspaceRef}
        style={{ ['--split' as string]: String(split) } as React.CSSProperties}
      >
        <section className="source" aria-label="Source">
          <div className="pane-head">
            <FormatMenu value={format} onChange={changeFormat} />
            <span className="pane-file" title={fileName}>
              {fileName}
            </span>
            <span className="grow" />
            {format === 'code' && (
              <label className="lang-field">
                <span className="sr-only">Source language</span>
                <select
                  className="lang-select"
                  value={codeLanguage}
                  onChange={(event) => setCodeLanguage(event.target.value)}
                  aria-label="Source language"
                >
                  {CODE_LANGUAGES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="save-state">{saveLabel}</span>
            <div className="editor-switch" role="group" aria-label="Source editor">
              <button
                type="button"
                aria-pressed={editorMode === 'plain'}
                onClick={() => chooseEditorMode('plain')}
                title="Native text editor — works with touch, selection, paste, undo and text zoom"
              >
                Plain
              </button>
              <button
                type="button"
                aria-pressed={editorMode === 'monaco'}
                onClick={() => chooseEditorMode('monaco')}
                title="Monaco — the desktop-class editor"
              >
                Monaco
              </button>
            </div>
          </div>

          {editorMode === 'plain' ? (
            <PlainEditor
              key={editorEpoch}
              value={code}
              initialCursor={cursor}
              onChange={setCode}
              onCursor={(line, column) => setCursor({ line, column })}
              onReady={(api) => {
                editorApi.current = api;
              }}
            />
          ) : (
            <EditorPane
              key={editorEpoch}
              value={code}
              language={language}
              theme={theme}
              initialCursor={cursor}
              onChange={setCode}
              onCursor={(line, column) => setCursor({ line, column })}
              onReady={(api) => {
                editorApi.current = api;
              }}
            />
          )}
        </section>

        <div
          className="seam"
          data-dragging={dragging}
          role="separator"
          aria-orientation={narrow ? 'horizontal' : 'vertical'}
          aria-label="Resize the source"
          aria-valuemin={25}
          aria-valuemax={80}
          aria-valuenow={Math.round(split * 100)}
          tabIndex={0}
          onPointerDown={startDrag}
          onDoubleClick={() => setSplit(0.44)}
          onKeyDown={(event) => {
            const vertical = narrow;
            if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) {
              event.preventDefault();
              nudgeSplit(-0.02);
            } else if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) {
              event.preventDefault();
              nudgeSplit(0.02);
            } else if (event.key === 'Home') {
              event.preventDefault();
              setSplit(0.25);
            } else if (event.key === 'End') {
              event.preventDefault();
              setSplit(0.8);
            }
          }}
        >
          <span className="seam-line" aria-hidden="true" />
          <span className="seam-lamp" aria-hidden="true" data-state={rendering ? 'working' : error ? 'fault' : blocked ? 'blocked' : 'idle'} />
          <span className="seam-grip" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {dragging && <span className="seam-ratio">{Math.round(split * 100)}%</span>}
        </div>

        <PreviewPane
          docName={docName}
          format={format}
          codeLanguage={codeLanguage}
          rendered={rendered}
          error={error}
          errorLineText={errorLineText}
          rendering={rendering}
          current={renderedCurrent}
          blocked={blocked}
          serverHost={serverHost}
          camera={camera}
          landedTick={landedTick}
          selectedKeys={selectedKeys}
          selectionNote={selectionNote}
          onCamera={setCamera}
          onScale={setPreviewScale}
          onZoomStep={changeZoomStep}
          onActualSize={changeActualSize}
          onFit={fitPreview}
          onPickShape={pickShape}
          onRevealLine={(line) => editorApi.current?.revealLine(line)}
          onRetry={retryRender}
          flowable={flowable}
          flowing={flowing}
          onToggleFlow={() => setFlowing((on) => !on)}
          onPlaceNodes={placeNodes}
          onPickExample={() => setLibraryOpen(true)}
          onReviewRemote={() => setConsentOpen(true)}
          onKeepLocal={() => editorApi.current?.focus()}
          startExamples={{
            onStartFlowchart: () => startExample('mermaid', 'How this app renders'),
            onStartSequence: () => startExample('mermaid', 'Request lifecycle'),
            onStartSchema: () => startExample('sql', 'Storefront schema'),
          }}
        />
      </main>

      <StatusBar
        fileName={fileName}
        saveLabel={saveLabel}
        line={cursor.line}
        column={cursor.column}
        lines={lines}
        rendering={rendering}
        errorMessage={error?.message ?? null}
        blocked={blocked}
        meta={rendered}
        serverHost={serverHost}
        detected={detected}
        onAcceptDetected={acceptDetected}
      />

      <RenderAnnouncement message={announcement} />

      {/* A save waiting on room owns the screen, and the restore prompt replaces
          the Library that opened it, so two focus traps are never live at once. */}
      <LibraryPanel
        open={dialogOpen(libraryOpen) && restoreRequest === null}
        format={format}
        codeLanguage={codeLanguage}
        serverHost={serverHost}
        docs={docs}
        activeDocId={activeDocId}
        currentName={docName ?? ''}
        undoDoc={undoDoc}
        onPickExample={pickExample}
        onOpenDoc={openDoc}
        onDeleteDoc={deleteDoc}
        onUndoDelete={undoDelete}
        onSave={handleSave}
        onBackup={backupLibrary}
        onRestoreFile={(file) => void chooseRestoreFile(file)}
        onClose={() => setLibraryOpen(false)}
      />

      <RestoreBackupDialog
        open={dialogOpen(restoreRequest !== null)}
        count={restoreRequest?.docs.length ?? 0}
        fileName={restoreRequest?.name ?? ''}
        onMerge={() => void applyRestore('merge')}
        onReplace={() => void applyRestore('replace')}
        onClose={() => setRestoreRequest(null)}
      />

      <LibraryFullDialog
        open={roomRequest !== null}
        pendingName={roomRequest?.name ?? ''}
        docs={roomRequest?.docs ?? []}
        onConfirm={answerRoom}
        onCancel={() => answerRoom(null)}
      />

      <ShareDialog
        open={dialogOpen(shareOpen)}
        url={shareUrl}
        error={shareError}
        formatLabel={formatDef.label}
        diagramName={docName}
        onClose={() => setShareOpen(false)}
        onCopied={showToast}
      />

      <SettingsDialog
        open={dialogOpen(settingsOpen)}
        theme={theme}
        plantumlServer={plantumlServer}
        onTheme={setTheme}
        onPlantumlServer={updatePlantumlServer}
        onClose={() => setSettingsOpen(false)}
      />

      <RemoteRenderDialog
        open={dialogOpen(consentOpen)}
        server={plantumlServer}
        onApprove={approveRemote}
        onCancel={cancelRemote}
      />

      <ReplaceSourceDialog
        open={dialogOpen(pendingReplacement !== null)}
        target={pendingReplacement?.target ?? ''}
        documentName={docTitle}
        onSave={() => void saveAndReplace()}
        onDiscard={proceedReplacement}
        onCancel={cancelReplacement}
      />

      {toast && <Toast message={toast} />}
    </div>
  );
}
