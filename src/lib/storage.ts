import { isFormatId, type SavedDoc } from './types';
import { DEFAULT_PLANTUML_SERVER, normalizePlantumlServer } from './engines/plantuml-config';

const DOCS_KEY = 'graphver.docs.v1';
const SETTINGS_KEY = 'graphver.settings.v1';
export const DOCS_STORAGE_KEY = DOCS_KEY;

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
    return navigator.locks.request('graphver.docs.v1', run).catch(() => null);
  }
  return Promise.resolve(run());
}

/** Save a document. Returns the stored list, or null when the browser refused the write. */
export function saveDoc(doc: Omit<SavedDoc, 'updatedAt'> & { updatedAt?: number }): Promise<SavedDoc[] | null> {
  return mutateDocs((docs) => {
    const next = docs.filter((item) => item.id !== doc.id);
    next.unshift({ ...doc, updatedAt: doc.updatedAt ?? Date.now() });
    return next.slice(0, 40);
  });
}

/** Delete a document. Returns the stored list, or null when the browser refused the write. */
export function removeDoc(id: string): Promise<SavedDoc[] | null> {
  return mutateDocs((docs) => docs.filter((item) => item.id !== id));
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
