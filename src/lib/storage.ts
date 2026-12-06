import { isFormatId, type SavedDoc } from './types';
import { DEFAULT_PLANTUML_SERVER, normalizePlantumlServer } from './engines/plantuml-config';

const DOCS_KEY = 'graphver.docs.v1';
const DOCS_LOCK = 'graphver.docs.v1';
const SETTINGS_KEY = 'graphver.settings.v1';
export const DOCS_STORAGE_KEY = DOCS_KEY;

/**
 * The documented number of drawings the Library keeps. Reaching it never
 * evicts anything by itself: the caller must name the drawing that makes room.
 */
export const DOC_LIMIT = 40;

export type SaveResult =
  | { status: 'saved'; docs: SavedDoc[] }
  /** Nothing was written: the library is at its limit until a drawing is chosen. */
  | { status: 'full'; docs: SavedDoc[] }
  | { status: 'refused' };

export type RestoreResult =
  | { status: 'restored'; docs: SavedDoc[] }
  | { status: 'full'; docs: SavedDoc[] }
  | { status: 'refused' };

export interface SaveOptions {
  /** The drawing the user explicitly chose to remove, when the library is full. */
  removeId?: string;
}

export interface Settings {
  theme: 'dark' | 'light';
  plantumlServer: string;
  sidebarOpen: boolean;
  split: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  plantumlServer: DEFAULT_PLANTUML_SERVER,
  sidebarOpen: true,
  split: 0.44,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    /* storage can be unavailable (private mode, quota); the studio still works */
    return false;
  }
}

function isSavedDoc(value: unknown): value is SavedDoc {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Record<string, unknown>;
  return (
    typeof doc.id === 'string' &&
    typeof doc.name === 'string' &&
    typeof doc.code === 'string' &&
    typeof doc.updatedAt === 'number' &&
    Number.isFinite(doc.updatedAt) &&
    (doc.codeLanguage === undefined || typeof doc.codeLanguage === 'string') &&
    isFormatId(doc.format)
  );
}

export function loadSettings(): Settings {
  const stored = readJson<unknown>(SETTINGS_KEY, {});
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return { ...DEFAULT_SETTINGS };
  const value = stored as Record<string, unknown>;

  const theme = value.theme === 'light' || value.theme === 'dark' ? value.theme : DEFAULT_SETTINGS.theme;
  const normalizedServer =
    typeof value.plantumlServer === 'string' ? normalizePlantumlServer(value.plantumlServer) : null;
  const plantumlServer = normalizedServer ?? DEFAULT_SETTINGS.plantumlServer;
  const sidebarOpen = typeof value.sidebarOpen === 'boolean' ? value.sidebarOpen : DEFAULT_SETTINGS.sidebarOpen;
  const split =
    typeof value.split === 'number' && Number.isFinite(value.split)
      ? Math.min(0.8, Math.max(0.25, value.split))
      : DEFAULT_SETTINGS.split;

  return { theme, plantumlServer, sidebarOpen, split };
}

export function saveSettings(settings: Settings): boolean {
  return writeJson(SETTINGS_KEY, settings);
}

export function listDocs(): SavedDoc[] {
  const raw = readJson<unknown>(DOCS_KEY, []);
  const docs = Array.isArray(raw) ? raw.filter(isSavedDoc) : [];
  return docs.sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Read-modify-write the document list under a cross-tab Web Lock so two tabs
 * cannot drop each other's saves. Returns null when the browser refused to store.
 */
function mutateDocs(mutate: (docs: SavedDoc[]) => SavedDoc[]): Promise<SavedDoc[] | null> {
  const run = (): SavedDoc[] | null => {
    const docs = mutate(listDocs());
    if (!writeJson(DOCS_KEY, docs)) return null;
    return listDocs();
  };
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(DOCS_LOCK, run).catch(() => null);
  }
  return Promise.resolve(run());
}

/**
 * Save a document. A new document that no longer fits the documented limit is
 * left unwritten until the caller passes the id of a drawing the user chose to
 * remove; no older drawing is ever dropped quietly.
 */
export function saveDoc(
  doc: Omit<SavedDoc, 'updatedAt'> & { updatedAt?: number },
  options: SaveOptions = {},
): Promise<SaveResult> {
  const run = (): SaveResult => {
    const docs = listDocs();
    const existing = docs.some((item) => item.id === doc.id);
    let next = docs;

    if (!existing && next.length >= DOC_LIMIT) {
      if (!options.removeId) return { status: 'full', docs };
      next = docs.filter((item) => item.id !== options.removeId);
      // The named drawing was already gone elsewhere; never delete another one
      // to compensate, and never exceed the limit.
      if (next.length === docs.length || next.length >= DOC_LIMIT) return { status: 'full', docs };
    }

    next = [{ ...doc, updatedAt: doc.updatedAt ?? Date.now() }, ...next.filter((item) => item.id !== doc.id)];
    if (!writeJson(DOCS_KEY, next)) return { status: 'refused' };
    return { status: 'saved', docs: listDocs() };
  };
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(DOCS_LOCK, run).catch((): SaveResult => ({ status: 'refused' }));
  }
  return Promise.resolve(run());
}

/** Delete a document. Returns the stored list, or null when the browser refused the write. */
export function removeDoc(id: string): Promise<SavedDoc[] | null> {
  return mutateDocs((docs) => docs.filter((item) => item.id !== id));
}

/**
 * Put a deleted document back exactly as it was, same id and saved time. Undo
 * is not a save: it may only restore into the room the delete made, and it
 * refuses rather than evicting a drawing that arrived in the meantime.
 */
export function restoreDoc(doc: SavedDoc): Promise<RestoreResult> {
  const run = (): RestoreResult => {
    const docs = listDocs();
    const existing = docs.some((item) => item.id === doc.id);
    if (!existing && docs.length >= DOC_LIMIT) return { status: 'full', docs };
    const next = [doc, ...docs.filter((item) => item.id !== doc.id)];
    if (!writeJson(DOCS_KEY, next)) return { status: 'refused' };
    return { status: 'restored', docs: listDocs() };
  };
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(DOCS_LOCK, run).catch((): RestoreResult => ({ status: 'refused' }));
  }
  return Promise.resolve(run());
}

/**
 * Write a whole library at once, used by backup restore. The list is written as
 * given (already merged or already chosen by the user); an over-limit list is
 * refused rather than trimmed.
 */
export function replaceDocs(docs: SavedDoc[]): Promise<SavedDoc[] | null> {
  if (docs.length > DOC_LIMIT) return Promise.resolve(null);
  return mutateDocs(() => docs);
}

export function newDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `doc_${crypto.randomUUID()}`;
  }
  return `doc_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

export function formatDefFor(docs: SavedDoc[], format: SavedDoc['format']): SavedDoc | undefined {
  return docs.find((doc) => doc.format === format);
}
