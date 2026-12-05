import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SavedDoc } from './types';
import { DRAFT_STORAGE_KEY, readRecoveryDraft, recoverSession, writeRecoveryDraft } from './draft';

/** A stand-in for the browser's localStorage so a denied or full store can be forced. */
class FakeStorage implements Storage {
  private items = new Map<string, string>();
  failReads = false;
  failWrites = false;

  get length(): number {
    return this.items.size;
  }

  clear(): void {
    this.items.clear();
  }

  getItem(key: string): string | null {
    if (this.failReads) throw new DOMException('Storage is denied', 'SecurityError');
    return this.items.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException('Storage is full', 'QuotaExceededError');
    this.items.set(key, value);
  }
}

function input(overrides: Partial<Parameters<typeof writeRecoveryDraft>[0]> = {}) {
  return {
    source: 'graph TD\n  A --> B',
    format: 'mermaid' as const,
    codeLanguage: 'java',
    name: null,
    documentId: null,
    ...overrides,
  };
}

const originalStorage = globalThis.localStorage;
let storage: FakeStorage;

beforeEach(() => {
  storage = new FakeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true });
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
});

/** A Web Locks stand-in: requests are granted one at a time, as a browser does. */
function installSerialLocks(): string[] {
  const names: string[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request(name: string, callback: (lock: unknown) => unknown) {
        names.push(name);
        const run = tail.then(() => callback(null));
        tail = run.catch(() => undefined);
        return run;
      },
    },
  });
  return names;
}

describe('recovery draft', () => {
  it('restores the exact source, format, code language, name and timestamp after a reload', async () => {
    const editedAt = 1_700_000_123_000;
    const written = await writeRecoveryDraft(
      input({
        source: 'class Orders:\n    id: int',
        format: 'code',
        codeLanguage: 'python',
        name: 'Order model',
        editedAt,
      }),
    );
    expect(written.status).toBe('stored');

    // A reload only has what the browser stored; nothing survives in module state.
    const stored = readRecoveryDraft();
    expect(stored).toMatchObject({
      source: 'class Orders:\n    id: int',
      format: 'code',
      codeLanguage: 'python',
      name: 'Order model',
      updatedAt: editedAt,
    });

    expect(recoverSession(stored!, [])).toMatchObject({
      source: 'class Orders:\n    id: int',
      format: 'code',
      codeLanguage: 'python',
      name: 'Order model',
      activeDocId: null,
      savedDoc: null,
      recoveredAt: editedAt,
    });
  });

  it('treats a draft that still matches its saved document as saved, not recovered', async () => {
    const doc: SavedDoc = {
      id: 'doc_01',
      name: 'Deploy flow',
      format: 'mermaid',
      code: 'graph TD\n  A --> B',
      updatedAt: 100,
    };
    await writeRecoveryDraft(
      input({ source: doc.code, format: doc.format, name: doc.name, documentId: doc.id, editedAt: 200 }),
    );

    const session = recoverSession(readRecoveryDraft()!, [doc]);
    expect(session.recoveredAt).toBeNull();
    expect(session.savedDoc).toEqual(doc);
    expect(session.activeDocId).toBe('doc_01');
  });

  it('labels a draft that differs from its saved document as recovered', async () => {
    const doc: SavedDoc = {
      id: 'doc_01',
      name: 'Deploy flow',
      format: 'mermaid',
      code: 'graph TD\n  A --> B',
      updatedAt: 100,
    };
    await writeRecoveryDraft(
      input({ source: 'graph TD\n  A --> C', format: 'mermaid', name: doc.name, documentId: doc.id, editedAt: 200 }),
    );

    const session = recoverSession(readRecoveryDraft()!, [doc]);
    expect(session.recoveredAt).toBe(200);
    expect(session.savedDoc).toBeNull();
    // The tab was working on that saved document; the editor keeps that identity.
    expect(session.activeDocId).toBe('doc_01');
  });

  it('keeps one version number per accepted write', async () => {
    const first = await writeRecoveryDraft(input({ source: 'one', editedAt: 1_000 }));
    const second = await writeRecoveryDraft(input({ source: 'two', editedAt: 2_000 }));

    expect(first).toMatchObject({ status: 'stored', draft: { version: 1 } });
    expect(second).toMatchObject({ status: 'stored', draft: { version: 2 } });
    expect(readRecoveryDraft()).toMatchObject({ source: 'two', version: 2 });
  });

  it("refuses an older tab's late edit so it cannot overwrite a newer draft", async () => {
    await writeRecoveryDraft(input({ source: 'tab A', editedAt: 1_000 }));
    await writeRecoveryDraft(input({ source: 'tab B', editedAt: 2_000 }));

    // Tab A's debounced write finally lands, carrying the edit time from before B's.
    const late = await writeRecoveryDraft(input({ source: 'tab A, late', editedAt: 1_500 }));
    expect(late.status).toBe('stale');
    expect(readRecoveryDraft()).toMatchObject({ source: 'tab B', version: 2 });

    // Once tab A produces a genuinely newer edit it is allowed to win again.
    const newer = await writeRecoveryDraft(input({ source: 'tab A, newer', editedAt: 3_000 }));
    expect(newer.status).toBe('stored');
    expect(readRecoveryDraft()).toMatchObject({ source: 'tab A, newer', version: 3 });
  });

  it('reports a refused write and leaves the stored draft untouched', async () => {
    await writeRecoveryDraft(input({ source: 'kept', editedAt: 1_000 }));
    storage.failWrites = true;

    const refused = await writeRecoveryDraft(input({ source: 'not stored', editedAt: 2_000 }));
    expect(refused.status).toBe('refused');
    expect(readRecoveryDraft()).toMatchObject({ source: 'kept' });
  });

  it('treats unreadable storage and an unknown draft version as no draft', async () => {
    storage.failReads = true;
    expect(readRecoveryDraft()).toBeNull();

    storage.failReads = false;
    storage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        v: 2,
        version: 1,
        source: 'future',
        format: 'mermaid',
        codeLanguage: 'java',
        name: null,
        documentId: null,
        updatedAt: 1,
      }),
    );
    expect(readRecoveryDraft()).toBeNull();
  });

  it('serializes read-modify-write under the recovery draft Web Lock', async () => {
    const locked = installSerialLocks();
    const results = await Promise.all([
      writeRecoveryDraft(input({ source: 'one', editedAt: 1_000 })),
      writeRecoveryDraft(input({ source: 'two', editedAt: 2_000 })),
    ]);

    expect(locked).toEqual(['graphver.draft.v1', 'graphver.draft.v1']);
    expect(results.map((result) => result.status)).toEqual(['stored', 'stored']);
    expect(readRecoveryDraft()).toMatchObject({ source: 'two', version: 2 });
  });
});
