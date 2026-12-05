import { afterEach, describe, expect, it } from 'vitest';
import { encodeShare, readBootMode } from './share';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('encodeShare', () => {
  it('rejects a document larger than the decode limit', async () => {
    const state = { v: 1 as const, f: 'mermaid' as const, c: 'x'.repeat(1024 * 1024 + 1) };
    await expect(encodeShare(state)).rejects.toThrow(/share-link limit/);
  });
});

describe('readBootMode', () => {
  it('boots the studio when there is no share payload', () => {
    expect(readBootMode()).toBe('studio');
  });

  it('boots the read-only view for a hash share payload', () => {
    window.history.replaceState(null, '', '/#d=uabc');
    expect(readBootMode()).toBe('share');
  });

  it('boots the read-only view for a query share payload', () => {
    window.history.replaceState(null, '', '/?d=uabc');
    expect(readBootMode()).toBe('share');
  });
});
