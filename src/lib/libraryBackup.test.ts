import { describe, expect, it } from 'vitest';
import type { SavedDoc } from './types';
import { DOC_LIMIT } from './storage';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  LibraryBackupError,
  MAX_BACKUP_BYTES,
  mergeLibraries,
  mergeSummary,
  parseLibraryBackup,
  serializeLibrary,
} from './libraryBackup';

const BASE_TIME = 1_700_000_000_000;

function doc(index: number, overrides: Partial<SavedDoc> = {}): SavedDoc {
  return {
    id: `doc-${index}`,
    name: `Drawing ${index}`,
    format: 'mermaid',
    code: `flowchart LR\n  a${index} --> b${index}`,
    updatedAt: BASE_TIME + index,
    ...overrides,
  };
}

function reasonOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof LibraryBackupError ? error.reason : 'unexpected';
  }
}

describe('library backup round trip', () => {
  it('restores every field, including the code language and exact source', () => {
    const docs = [
      doc(1, {
        name: 'Service',
        format: 'code',
        codeLanguage: 'typescript',
        code: 'export class Service {\n  run() {}\n}',
      }),
      doc(2, { format: 'sql', code: 'CREATE TABLE a (id integer);' }),
    ];

    const restored = parseLibraryBackup(serializeLibrary(docs));
    expect(restored).toEqual(docs);
  });

  it('names its format and version so a later shape can be refused', () => {
    const file = JSON.parse(serializeLibrary([doc(1)]));
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.version).toBe(BACKUP_VERSION);
    expect(typeof file.exportedAt).toBe('string');
  });

  it('keeps an old timestamp and an empty codeLanguage absent, not invented', () => {
    const restored = parseLibraryBackup(serializeLibrary([doc(1)]));
    expect(restored[0].codeLanguage).toBeUndefined();
  });
});

describe('library backup refusals', () => {
  it('refuses a file that is not JSON', () => {
    expect(reasonOf(() => parseLibraryBackup('{nope'))).toBe('not-json');
  });

  it('refuses JSON that is not a backup', () => {
    expect(reasonOf(() => parseLibraryBackup('{"hello":true}'))).toBe('wrong-format');
    expect(reasonOf(() => parseLibraryBackup('[]'))).toBe('wrong-format');
    expect(reasonOf(() => parseLibraryBackup('null'))).toBe('wrong-format');
  });

  it('refuses a backup from another version', () => {
    const file = JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION + 1, docs: [] });
    expect(reasonOf(() => parseLibraryBackup(file))).toBe('wrong-version');
  });

  it('refuses a file whose drawings are not readable', () => {
    const broken = JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      docs: [{ id: 'doc-1', name: 'x', format: 'nope', code: '', updatedAt: BASE_TIME }],
    });
    expect(reasonOf(() => parseLibraryBackup(broken))).toBe('invalid-document');
  });

  it('refuses a missing document list', () => {
    const missing = JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION });
    expect(reasonOf(() => parseLibraryBackup(missing))).toBe('invalid-document');
  });

  it('refuses a backup that holds more drawings than the Library keeps', () => {
    const docs = Array.from({ length: DOC_LIMIT + 1 }, (_, index) => doc(index));
    expect(reasonOf(() => parseLibraryBackup(serializeLibrary(docs)))).toBe('over-limit');
  });

  it('refuses a file past the size ceiling before parsing it', () => {
    const padded = 'x'.repeat(MAX_BACKUP_BYTES + 1);
    expect(reasonOf(() => parseLibraryBackup(padded))).toBe('too-large');
  });

  it('accepts an empty library', () => {
    expect(parseLibraryBackup(serializeLibrary([]))).toEqual([]);
  });
});

describe('merging a backup into the library', () => {
  it('adds drawings the library does not have', () => {
    const outcome = mergeLibraries([doc(1)], [doc(2), doc(3)]);
    expect(outcome.added).toBe(2);
    expect(outcome.replaced).toBe(0);
    expect(outcome.skipped).toBe(0);
    expect(outcome.docs.map((item) => item.id).sort()).toEqual(['doc-1', 'doc-2', 'doc-3']);
  });

  it('replaces a drawing only when the backup copy is newer', () => {
    const newer = doc(1, { name: 'Newer', updatedAt: BASE_TIME + 100 });
    const replaced = mergeLibraries([doc(1)], [newer]);
    expect(replaced.replaced).toBe(1);
    expect(replaced.docs[0].name).toBe('Newer');

    const stale = doc(1, { name: 'Stale', updatedAt: BASE_TIME - 100 });
    const skipped = mergeLibraries([doc(1)], [stale]);
    expect(skipped.skipped).toBe(1);
    expect(skipped.docs[0].name).toBe('Drawing 1');
  });

  it('never evicts to make room and counts what it left out', () => {
    const existing = Array.from({ length: DOC_LIMIT }, (_, index) => doc(index));
    const outcome = mergeLibraries(existing, [doc(500)]);
    expect(outcome.added).toBe(0);
    expect(outcome.skipped).toBe(1);
    expect(outcome.docs).toHaveLength(DOC_LIMIT);
    expect(outcome.docs.some((item) => item.id === 'doc-500')).toBe(false);
  });

  it('keeps the newest first', () => {
    const outcome = mergeLibraries([doc(1)], [doc(2, { updatedAt: BASE_TIME + 50 })]);
    expect(outcome.docs[0].id).toBe('doc-2');
  });

  it('summarises what happened in words', () => {
    expect(mergeSummary({ docs: [], added: 2, replaced: 1, skipped: 0 })).toBe('Library restored: added 2, replaced 1');
    expect(mergeSummary({ docs: [], added: 0, replaced: 0, skipped: 0 })).toContain('Nothing to restore');
  });
});
