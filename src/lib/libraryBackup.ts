import { DOC_LIMIT } from './storage';
import { isFormatId, type SavedDoc } from './types';

/**
 * A library backup is one JSON file the user owns: no server, no account. The
 * format name and version are explicit so a later shape can be refused rather
 * than half-understood.
 */
export const BACKUP_FORMAT = 'graphver-library';
export const BACKUP_VERSION = 1;

/** Ceiling for an imported file; a backup is text and 40 drawings is the cap. */
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export type BackupFailure =
  | 'too-large'
  | 'not-json'
  | 'wrong-format'
  | 'wrong-version'
  | 'invalid-document'
  | 'over-limit';

/** A refusal with a reason the caller can branch on and words a person can act on. */
export class LibraryBackupError extends Error {
  readonly reason: BackupFailure;

  constructor(reason: BackupFailure, message: string) {
    super(message);
    this.name = 'LibraryBackupError';
    this.reason = reason;
  }
}

function isSavedDoc(value: unknown): value is SavedDoc {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Record<string, unknown>;
  return (
    typeof doc.id === 'string' &&
    doc.id.length > 0 &&
    typeof doc.name === 'string' &&
    typeof doc.code === 'string' &&
    typeof doc.updatedAt === 'number' &&
    Number.isFinite(doc.updatedAt) &&
    (doc.codeLanguage === undefined || typeof doc.codeLanguage === 'string') &&
    isFormatId(doc.format)
  );
}

/** The exact file contents: everything needed to restore the library elsewhere. */
export function serializeLibrary(docs: SavedDoc[]): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      docs,
    },
    null,
    2,
  );
}

/**
 * Read a backup, refusing anything it cannot restore whole. Nothing here writes
 * to storage: a caller may only apply what this returns.
 */
export function parseLibraryBackup(text: string): SavedDoc[] {
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) {
    throw new LibraryBackupError('too-large', 'That file is larger than a library backup can be.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new LibraryBackupError('not-json', 'That file is not JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new LibraryBackupError('wrong-format', 'That file is not a Graphver library backup.');
  }

  const file = parsed as Record<string, unknown>;
  if (file.format !== BACKUP_FORMAT) {
    throw new LibraryBackupError('wrong-format', 'That file is not a Graphver library backup.');
  }
  if (file.version !== BACKUP_VERSION) {
    throw new LibraryBackupError(
      'wrong-version',
      `That backup was written by a different version of Graphver (${String(file.version)}).`,
    );
  }
  if (!Array.isArray(file.docs)) {
    throw new LibraryBackupError('invalid-document', 'The backup does not contain a list of drawings.');
  }
  if (!file.docs.every(isSavedDoc)) {
    throw new LibraryBackupError('invalid-document', 'One of the drawings in that backup is unreadable.');
  }
  if (file.docs.length > DOC_LIMIT) {
    throw new LibraryBackupError(
      'over-limit',
      `That backup holds ${file.docs.length} drawings; the Library keeps ${DOC_LIMIT}.`,
    );
  }
  return file.docs;
}

export interface MergeOutcome {
  docs: SavedDoc[];
  /** Drawings this library did not have. */
  added: number;
  /** Drawings the backup replaced because it held a newer copy. */
  replaced: number;
  /** Drawings left alone: no room, or this library already had a newer copy. */
  skipped: number;
}

/**
 * Fold a backup into what is already saved. A drawing is only replaced when the
 * backup's copy is newer, and nothing is ever evicted to make room.
 */
export function mergeLibraries(existing: SavedDoc[], incoming: SavedDoc[]): MergeOutcome {
  const byId = new Map(existing.map((doc) => [doc.id, doc]));
  let added = 0;
  let replaced = 0;
  let skipped = 0;

  for (const doc of incoming) {
    const current = byId.get(doc.id);
    if (current) {
      if (doc.updatedAt > current.updatedAt) {
        byId.set(doc.id, doc);
        replaced += 1;
      } else {
        skipped += 1;
      }
    } else if (byId.size < DOC_LIMIT) {
      byId.set(doc.id, doc);
      added += 1;
    } else {
      skipped += 1;
    }
  }

  const docs = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  return { docs, added, replaced, skipped };
}

/** The sentence a person reads after restoring. */
export function mergeSummary(outcome: MergeOutcome): string {
  const parts: string[] = [];
  if (outcome.added) parts.push(`added ${outcome.added}`);
  if (outcome.replaced) parts.push(`replaced ${outcome.replaced}`);
  if (outcome.skipped) parts.push(`skipped ${outcome.skipped}`);
  if (parts.length === 0) return 'Nothing to restore — the Library already has these drawings';
  return `Library restored: ${parts.join(', ')}`;
}

/** A short reason a person can act on. */
export function backupFailureCopy(failure: BackupFailure): string {
  switch (failure) {
    case 'too-large':
      return 'That file is too large to be a library backup.';
    case 'not-json':
      return 'That file is not JSON, so it was not restored.';
    case 'wrong-format':
      return 'That file is not a Graphver library backup.';
    case 'wrong-version':
      return 'That backup comes from a different version of Graphver.';
    case 'over-limit':
      return `That backup holds more drawings than the Library keeps (${DOC_LIMIT}).`;
    case 'invalid-document':
      return 'One of the drawings in that backup is unreadable, so nothing was restored.';
  }
}
