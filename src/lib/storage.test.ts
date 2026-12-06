import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedDoc } from './types';
import { DOCS_STORAGE_KEY, DOC_LIMIT, listDocs, removeDoc, replaceDocs, restoreDoc, saveDoc } from './storage';

/** A stand-in for the browser's localStorage so a denied or full store can be forced. */
class FakeStorage implements Storage {
  private items = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.items.size;
  }

  clear(): void {
    this.items.clear();
  }

  getItem(key: string): string | null {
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

const BASE_TIME = 1_700_000_000_000;

function savedDoc(index: number, overrides: Partial<SavedDoc> = {}): SavedDoc {
  return {
    id: `doc-${index}`,
    name: `Drawing ${index}`,
    format: 'mermaid',
    code: `graph TD\n  A${index} --> B${index}`,
    updatedAt: BASE_TIME + index,
    ...overrides,
  };
}

function seed(count: number): SavedDoc[] {
  const docs = Array.from({ length: count }, (_, index) => savedDoc(index));
  localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(docs));
  return docs;
}

function storedIds(): string[] {
  return listDocs().map((doc) => doc.id);
}

const originalStorage = globalThis.localStorage;
let storage: FakeStorage;

beforeEach(() => {
  storage = new FakeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true });
});

describe('the documented library limit', () => {
  it('stores the document that fills the library and keeps every earlier drawing', async () => {
    seed(DOC_LIMIT - 1);

    const result = await saveDoc(savedDoc(DOC_LIMIT - 1, { name: 'The fortieth drawing' }));

    expect(result.status).toBe('saved');
    expect(listDocs()).toHaveLength(DOC_LIMIT);
    expect(listDocs().map((doc) => doc.name)).toContain('The fortieth drawing');
    expect(storedIds()).toEqual(expect.arrayContaining(Array.from({ length: DOC_LIMIT }, (_, i) => `doc-${i}`)));
  });

  it('refuses a document past the limit without removing any saved drawing', async () => {
    seed(DOC_LIMIT);
    const before = localStorage.getItem(DOCS_STORAGE_KEY);

    const result = await saveDoc(savedDoc(999, { name: 'One too many' }));

    expect(result.status).toBe('full');
    if (result.status !== 'full') return;
    expect(result.docs).toHaveLength(DOC_LIMIT);
    expect(result.docs.map((doc) => doc.name)).not.toContain('One too many');
    expect(localStorage.getItem(DOCS_STORAGE_KEY)).toBe(before);
  });

  it('removes exactly the drawing the user named and no other when saving at the limit', async () => {
    seed(DOC_LIMIT);
    const chosen = savedDoc(7);

    const result = await saveDoc(savedDoc(999, { name: 'One that fits' }), { removeId: chosen.id });

    expect(result.status).toBe('saved');
    const docs = listDocs();
    expect(docs).toHaveLength(DOC_LIMIT);
    expect(docs.some((doc) => doc.id === chosen.id)).toBe(false);
    expect(docs.map((doc) => doc.id)).toEqual(
      expect.arrayContaining([
        ...Array.from({ length: DOC_LIMIT }, (_, index) => `doc-${index}`).filter((id) => id !== chosen.id),
        'doc-999',
      ]),
    );
  });

  it('updates an existing drawing at the limit without asking for room', async () => {
    seed(DOC_LIMIT);

    const result = await saveDoc(savedDoc(5, { name: 'Renamed', code: 'graph TD\n  X --> Y' }));

    expect(result.status).toBe('saved');
    const docs = listDocs();
    expect(docs).toHaveLength(DOC_LIMIT);
    const updated = docs.find((doc) => doc.id === 'doc-5');
    expect(updated?.name).toBe('Renamed');
    expect(updated?.code).toBe('graph TD\n  X --> Y');
  });

  it('keeps every drawing when the named removal is no longer stored', async () => {
    seed(DOC_LIMIT);
    const before = localStorage.getItem(DOCS_STORAGE_KEY);

    const result = await saveDoc(savedDoc(999), { removeId: 'doc-that-is-gone' });

    expect(result.status).toBe('full');
    expect(localStorage.getItem(DOCS_STORAGE_KEY)).toBe(before);
  });

  it('does not truncate an over-limit library that a previous version left behind', async () => {
    seed(DOC_LIMIT + 1);

    const result = await saveDoc(savedDoc(5, { name: 'Still here' }));

    expect(result.status).toBe('saved');
    expect(listDocs()).toHaveLength(DOC_LIMIT + 1);
    expect(listDocs().find((doc) => doc.id === 'doc-5')?.name).toBe('Still here');
  });

  it('reports a refused write instead of pretending the document was saved', async () => {
    storage.failWrites = true;

    const result = await saveDoc(savedDoc(1));

    expect(result.status).toBe('refused');
    expect(listDocs()).toHaveLength(0);
  });
});

describe('restoring a deleted drawing', () => {
  it('puts the same drawing back with its id, content, name and saved time', async () => {
    seed(3);
    const deleted = savedDoc(1, {
      name: 'Storefront schema',
      code: 'graph TD\n  Shop --> Cart',
      codeLanguage: undefined,
    });
    await removeDoc(deleted.id);

    const result = await restoreDoc(deleted);

    expect(result.status).toBe('restored');
    expect(listDocs().find((doc) => doc.id === deleted.id)).toEqual(deleted);
  });

  it('refuses to restore into a full library rather than evicting another drawing', async () => {
    seed(DOC_LIMIT);
    const deleted = savedDoc(7);
    await removeDoc(deleted.id);
    await saveDoc(savedDoc(999, { name: 'Took the room' }));

    const result = await restoreDoc(deleted);

    expect(result.status).toBe('full');
    const docs = listDocs();
    expect(docs).toHaveLength(DOC_LIMIT);
    expect(docs.some((doc) => doc.id === deleted.id)).toBe(false);
    expect(docs.some((doc) => doc.id === 'doc-999')).toBe(true);
  });

  it('reports a refused write instead of pretending the drawing was restored', async () => {
    seed(3);
    const deleted = savedDoc(1);
    await removeDoc(deleted.id);
    storage.failWrites = true;

    const result = await restoreDoc(deleted);

    expect(result.status).toBe('refused');
    expect(listDocs().some((doc) => doc.id === deleted.id)).toBe(false);
  });
});

describe('cross-tab writes', () => {
  it('runs every library write under the docs lock', async () => {
    const request = vi.fn((_name: string, run: () => unknown) => Promise.resolve(run()));
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });

    await saveDoc(savedDoc(3));
    await restoreDoc(savedDoc(2));
    await removeDoc('doc-0');
    await replaceDocs([savedDoc(4)]);

    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls.map(([name]) => name)).toEqual([
      DOCS_STORAGE_KEY,
      DOCS_STORAGE_KEY,
      DOCS_STORAGE_KEY,
      DOCS_STORAGE_KEY,
    ]);
  });

  it('reports a refused write when the lock request fails', async () => {
    const request = vi.fn(() => Promise.reject(new Error('lock denied')));
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });

    await expect(saveDoc(savedDoc(1))).resolves.toEqual({ status: 'refused' });
    await expect(restoreDoc(savedDoc(2))).resolves.toEqual({ status: 'refused' });
    await expect(removeDoc('doc-3')).resolves.toBeNull();
    await expect(replaceDocs([savedDoc(4)])).resolves.toBeNull();
  });
});

describe("replaceDocs", () => {
  it("writes the given library whole", async () => {
    seed(2);
    const replacement = [savedDoc(10), savedDoc(11), savedDoc(12)];

    const result = await replaceDocs(replacement);

    expect(result).not.toBeNull();
    expect(listDocs().map((doc) => doc.id).sort()).toEqual(["doc-10", "doc-11", "doc-12"]);
  });

  it("refuses a list larger than the library keeps instead of trimming it", async () => {
    seed(1);
    const tooMany = Array.from({ length: DOC_LIMIT + 1 }, (_, index) => savedDoc(index));

    const result = await replaceDocs(tooMany);

    expect(result).toBeNull();
    expect(listDocs()).toHaveLength(1);
  });

  it("reports a refused write rather than dropping the existing library", async () => {
    seed(2);
    storage.failWrites = true;

    const result = await replaceDocs([savedDoc(50)]);

    expect(result).toBeNull();
    expect(listDocs()).toHaveLength(2);
  });
});
