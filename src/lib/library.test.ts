import { describe, expect, it } from 'vitest';
import type { SavedDoc } from './types';
import { relativeTime, snapshotFor, undoReattaches, type BenchIdentity } from './library';

function savedDoc(id: string, overrides: Partial<SavedDoc> = {}): SavedDoc {
  return {
    id,
    name: `Drawing ${id}`,
    format: 'mermaid',
    code: `graph TD\n  ${id} --> End`,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function benchShowing(doc: SavedDoc): BenchIdentity {
  return {
    activeDocId: doc.id,
    snapshot: snapshotFor(doc.format, doc.code, doc.codeLanguage ?? 'java'),
  };
}

/** The app clears the saved identity on delete; the bench text stays where it was. */
function afterDelete(bench: BenchIdentity): BenchIdentity {
  return { ...bench, activeDocId: null };
}

describe('undo after deleting a drawing', () => {
  it('puts the same drawing back on the bench when it was the active one and is untouched', () => {
    const drawing = savedDoc('a');
    const bench = afterDelete(benchShowing(drawing));

    expect(undoReattaches(drawing, true, bench)).toBe(true);
  });

  it('leaves a drawing opened after the delete active and only restores the deleted one', () => {
    const deleted = savedDoc('a');
    const openedLater = savedDoc('b');
    const bench = benchShowing(openedLater);

    expect(undoReattaches(deleted, true, bench)).toBe(false);
  });

  it('does not claim a bench that was edited after the delete', () => {
    const deleted = savedDoc('a');
    const bench = afterDelete(benchShowing(deleted));
    bench.snapshot = snapshotFor('mermaid', `${deleted.code}\n  %% edited after delete`, 'java');

    expect(undoReattaches(deleted, true, bench)).toBe(false);
  });

  it('never takes the bench for a drawing that was deleted while something else was open', () => {
    const deleted = savedDoc('a');
    const stillOpen = savedDoc('b');

    expect(undoReattaches(deleted, false, benchShowing(stillOpen))).toBe(false);
    const untitledBench = { activeDocId: null, snapshot: snapshotFor('mermaid', deleted.code, 'java') };
    expect(undoReattaches(deleted, false, untitledBench)).toBe(false);
  });
});

describe('document identity', () => {
  it('separates the source language only for the code format', () => {
    expect(snapshotFor('code', 'same', 'java')).not.toBe(snapshotFor('code', 'same', 'python'));
    expect(snapshotFor('mermaid', 'same', 'java')).toBe(snapshotFor('mermaid', 'same', 'python'));
  });

  it('describes how long ago a drawing was saved', () => {
    const now = 1_700_000_000_000;

    expect(relativeTime(now - 20_000, now)).toBe('just now');
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(relativeTime(now - 3 * 60 * 60_000, now)).toBe('3 h ago');
  });
});
