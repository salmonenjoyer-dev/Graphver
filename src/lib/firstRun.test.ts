import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FIRST_RUN_STORAGE_KEY,
  dismissFirstRunGuide,
  firstRunDismissed,
  shouldShowFirstRun,
} from './firstRun';

/** A stand-in for localStorage so a denied store can be forced, as draft.test.ts does. */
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

const originalStorage = globalThis.localStorage;
let storage: FakeStorage;

beforeEach(() => {
  storage = new FakeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true });
});

describe('first run guidance', () => {
  it('shows on a fresh browser with nothing saved and nothing recovered', () => {
    expect(firstRunDismissed()).toBe(false);
    expect(shouldShowFirstRun({ hasSavedDocs: false, hasRecoveredSession: false, dismissed: false })).toBe(true);
  });

  it('does not show over saved work or a recovered session', () => {
    expect(shouldShowFirstRun({ hasSavedDocs: true, hasRecoveredSession: false, dismissed: false })).toBe(false);
    expect(shouldShowFirstRun({ hasSavedDocs: false, hasRecoveredSession: true, dismissed: false })).toBe(false);
  });

  it('remembers a dismissal on the next visit', () => {
    expect(dismissFirstRunGuide()).toBe(true);
    expect(firstRunDismissed()).toBe(true);
    expect(storage.getItem(FIRST_RUN_STORAGE_KEY)).not.toBeNull();
    expect(shouldShowFirstRun({ hasSavedDocs: false, hasRecoveredSession: false, dismissed: true })).toBe(false);
  });

  it('dismisses for this visit when the browser refuses the write, without remembering it', () => {
    storage.failWrites = true;
    expect(() => dismissFirstRunGuide()).not.toThrow();
    expect(dismissFirstRunGuide()).toBe(false);
    expect(firstRunDismissed()).toBe(false);
  });

  it('reads as not dismissed when storage is denied, without throwing', () => {
    storage.failReads = true;
    expect(() => firstRunDismissed()).not.toThrow();
    expect(firstRunDismissed()).toBe(false);
  });
});
