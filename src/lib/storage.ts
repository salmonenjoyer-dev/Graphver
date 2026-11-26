import type { FormatId, SavedDoc } from './types';

const DOCS_KEY = 'graphver.docs.v1';
const SETTINGS_KEY = 'graphver.settings.v1';

export interface Settings {
  theme: 'dark' | 'light';
  plantumlServer: string;
  sidebarOpen: boolean;
  split: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  plantumlServer: 'https://www.plantuml.com/plantuml',
  sidebarOpen: true,
  split: 0.48,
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

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be unavailable (private mode, quota); the studio still works */
  }
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(settings: Settings): void {
  writeJson(SETTINGS_KEY, settings);
}

export function listDocs(): SavedDoc[] {
  return readJson<SavedDoc[]>(DOCS_KEY, []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveDoc(doc: Omit<SavedDoc, 'updatedAt'> & { updatedAt?: number }): SavedDoc[] {
  const docs = listDocs().filter((item) => item.id !== doc.id);
  docs.unshift({ ...doc, updatedAt: doc.updatedAt ?? Date.now() });
  writeJson(DOCS_KEY, docs.slice(0, 40));
  return listDocs();
}

export function removeDoc(id: string): SavedDoc[] {
  const docs = listDocs().filter((item) => item.id !== id);
  writeJson(DOCS_KEY, docs);
  return docs;
}

export function newDocId(): string {
  return `doc_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

export function formatDefFor(docs: SavedDoc[], format: FormatId): SavedDoc | undefined {
  return docs.find((doc) => doc.format === format);
}
