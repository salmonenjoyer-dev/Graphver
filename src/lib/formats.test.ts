import { describe, expect, it } from 'vitest';
import { mermaidAccessibility } from './a11y';
import { FORMATS } from './formats';

/**
 * Issue #11 reads Mermaid's author metadata before the renderer sees it, and
 * drops it again when the renderer does. Examples are teaching material, so
 * they should carry the same fields a reader would write.
 */
describe('Mermaid examples', () => {
  it('give every example an authored title and description', () => {
    expect(FORMATS.mermaid.examples.length).toBeGreaterThan(0);
    for (const example of FORMATS.mermaid.examples) {
      const metadata = mermaidAccessibility(example.source);
      expect(metadata.title, `${example.title}: accTitle`).toBeTruthy();
      expect(metadata.description, `${example.title}: accDescr`).toBeTruthy();
    }
  });

  it('gives the starter the label the first edit targets', () => {
    expect(FORMATS.mermaid.starter).toContain('edit[Editor]');
    expect(mermaidAccessibility(FORMATS.mermaid.starter).title).toBeTruthy();
  });
});
