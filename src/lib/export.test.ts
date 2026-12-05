import { describe, expect, it } from 'vitest';
import { normalizeSvg } from './export';

describe('normalizeSvg', () => {
  it('keeps the drawing name, description and ARIA wiring on export', () => {
    const exported = normalizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" role="img" aria-labelledby="graphver-title" aria-describedby="graphver-desc"><title id="graphver-title">Deploy pipeline — Mermaid drawing</title><desc id="graphver-desc">A Mermaid drawing with 2 shapes and 1 link.</desc><g/></svg>',
    );
    const doc = new DOMParser().parseFromString(exported, 'image/svg+xml');
    const root = doc.documentElement;
    expect(doc.querySelector('title')?.textContent).toBe('Deploy pipeline — Mermaid drawing');
    expect(doc.querySelector('desc')?.textContent).toBe('A Mermaid drawing with 2 shapes and 1 link.');
    expect(root.getAttribute('aria-labelledby')).toBe('graphver-title');
    expect(root.getAttribute('aria-describedby')).toBe('graphver-desc');
    expect(root.getAttribute('role')).toBe('img');
    // Export still writes explicit pixels so the file opens at its diagram size.
    expect(root.getAttribute('width')).toBe('120');
    expect(root.getAttribute('height')).toBe('60');
  });
});
