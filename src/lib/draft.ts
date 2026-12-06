import { isFormatId, type FormatId, type SavedDoc } from './types';

const DRAFT_KEY = 'graphver.draft.v1';
const DRAFT_LOCK = 'graphver.draft.v1';
export const DRAFT_STORAGE_KEY = DRAFT_KEY;

/**
 * One recovery copy of the work on the bench. It is deliberately not a
 * SavedDoc: the Library owns explicit saves, while this record is replaced on
 * every debounced edit and never appears in the Library.
 */
export interface RecoveryDraft {
  v: 1;
  /** Increases on every accepted write; two tabs order drafts by it. */
  version: number;
  source: string;
  format: FormatId;
  codeLanguage: string;
  name: string | null;
  documentId: string | null;
  /** When the source was edited, not when the write happened. */
  updatedAt: number;
}

export interface RecoveryDraftInput {
  source: string;
  format: FormatId;
  codeLanguage: string;
  name: string | null;
  documentId: string | null;
  /** Edit time used to order writes across tabs. Defaults to now. */
  editedAt?: number;
}

export type RecoveryWrite =
  | { status: 'stored'; draft: RecoveryDraft }
  /** Another tab stored a newer edit; this write was left out rather than undoing it. */
  | { status: 'stale'; draft: RecoveryDraft }
  | { status: 'refused' };

export interface RecoveredSession {
  source: string;
  format: FormatId;
  codeLanguage: string;
  name: string | null;
  /** The saved document this bench was last working on, when it still exists. */
  activeDocId: string | null;
  /** The saved document the draft still says exactly what was saved as. */
  savedDoc: SavedDoc | null;
  /** When recovery happened, or null when the draft is just a saved document. */
  recoveredAt: number | null;
}

function isRecoveryDraft(value: unknown): value is RecoveryDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Record<string, unknown>;
  return (
    draft.v === 1 &&
    typeof draft.version === 'number' &&
    Number.isInteger(draft.version) &&
    draft.version >= 1 &&
    typeof draft.source === 'string' &&
    isFormatId(draft.format) &&
    typeof draft.codeLanguage === 'string' &&
    (draft.name === null || typeof draft.name === 'string') &&
    (draft.documentId === null || typeof draft.documentId === 'string') &&
    typeof draft.updatedAt === 'number' &&
    Number.isFinite(draft.updatedAt)
  );
}

export function readRecoveryDraft(): RecoveryDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRecoveryDraft(parsed) ? parsed : null;
  } catch {
    /* storage can be unavailable (private mode, denied origin) */
    return null;
  }
}

function matchesSavedDocument(doc: SavedDoc, draft: RecoveryDraft): boolean {
  return (
    doc.format === draft.format &&
    doc.code === draft.source &&
    (doc.codeLanguage ?? 'java') === draft.codeLanguage &&
    doc.name === draft.name
  );
}

/**
 * Turn a stored draft into the bench's starting state. A draft that still
 * matches its saved document is that document, so it is restored as saved; any
 * difference is unsaved work and is reported as recovered.
 */
export function recoverSession(draft: RecoveryDraft, docs: SavedDoc[]): RecoveredSession {
  const origin = draft.documentId ? (docs.find((doc) => doc.id === draft.documentId) ?? null) : null;
  const savedDoc = origin && matchesSavedDocument(origin, draft) ? origin : null;
  return {
    source: draft.source,
    format: draft.format,
    codeLanguage: draft.codeLanguage,
    name: draft.name,
    activeDocId: savedDoc?.id ?? origin?.id ?? null,
    savedDoc,
    recoveredAt: savedDoc ? null : draft.updatedAt,
  };
}

function persist(input: RecoveryDraftInput): RecoveryWrite {
  const editedAt = input.editedAt ?? Date.now();
  const stored = readRecoveryDraft();
  // A tab that was left open must not write its older text over a draft another
  // tab produced later. Its next real edit carries a newer time and wins again.
  if (stored && stored.updatedAt > editedAt) return { status: 'stale', draft: stored };

  const draft: RecoveryDraft = {
    v: 1,
    version: (stored?.version ?? 0) + 1,
    source: input.source,
    format: input.format,
    codeLanguage: input.codeLanguage,
    name: input.name,
    documentId: input.documentId,
    updatedAt: editedAt,
  };

  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return { status: 'stored', draft };
  } catch {
    return { status: 'refused' };
  }
}

/**
 * Read-modify-write the draft under a cross-tab Web Lock, the same pattern that
 * keeps two tabs from dropping each other's saved documents.
 */
export function writeRecoveryDraft(input: RecoveryDraftInput): Promise<RecoveryWrite> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(DRAFT_LOCK, () => persist(input)).catch(() => ({ status: 'refused' as const }));
  }
  return Promise.resolve(persist(input));
}
