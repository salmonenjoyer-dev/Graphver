import { describe, expect, it } from 'vitest';
import { encodeShare } from './share';

describe('encodeShare', () => {
  it('rejects a document larger than the decode limit', async () => {
    const state = { v: 1 as const, f: 'mermaid' as const, c: 'x'.repeat(1024 * 1024 + 1) };
    await expect(encodeShare(state)).rejects.toThrow(/share-link limit/);
  });
});
