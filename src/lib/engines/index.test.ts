import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { isAbortError, RenderError, renderDiagram } from './index';

describe('renderDiagram cancellation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects a cancelled render as an abort, not as a drawing failure', async () => {
    const controller = new AbortController();
    controller.abort();

    const failure: unknown = await renderDiagram('plantuml', 'A -> B', { signal: controller.signal }).then(
      () => null,
      (error: unknown) => error,
    );

    expect(isAbortError(failure)).toBe(true);
    expect(failure).not.toBeInstanceOf(RenderError);
  });

  it('does not fetch for a render that was cancelled before it started', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    const controller = new AbortController();
    controller.abort();

    await renderDiagram('plantuml', 'A -> B', { signal: controller.signal }).catch(() => undefined);

    expect(fetchStub).not.toHaveBeenCalled();
  });
});

/**
 * jsdom has no layout engine. Mermaid only needs measurable boxes to place a
 * flowchart; fixed boxes are enough for the accessibility output under test.
 */
beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 120, height: 24, top: 0, left: 0, right: 120, bottom: 24 }),
  });
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value: () => 96,
  });
  Object.defineProperty(SVGElement.prototype, 'getTotalLength', {
    configurable: true,
    value: () => 96,
  });
});

function direct(svg: string, tag: 'title' | 'desc'): Element | null {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  return Array.from(root.children).find((child) => child.tagName.toLowerCase() === tag) ?? null;
}

function root(svg: string): Element {
  return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
}

describe('renderDiagram accessibility', () => {
  it('keeps author accTitle and accDescr through rendering and sanitization', async () => {
    const result = await renderDiagram(
      'mermaid',
      `flowchart LR
  accTitle: Author title
  accDescr: Author description of the pipeline.
  A[Editor] --> B[Sheet]`,
      { docName: 'Deploy pipeline' },
    );

    expect(result.accessibility.name).toBe('Author title');
    expect(result.accessibility.nameSource).toBe('author');
    expect(result.accessibility.description).toBe('Author description of the pipeline.');
    expect(direct(result.svg, 'title')?.textContent).toBe('Author title');
    expect(direct(result.svg, 'desc')?.textContent).toBe('Author description of the pipeline.');
    expect(root(result.svg).getAttribute('aria-labelledby')).toBe(direct(result.svg, 'title')?.getAttribute('id'));
    expect(root(result.svg).getAttribute('role')).toBe('graphics-document document');
  });

  it('adds frontmatter accTitle and accDescr that mermaid 12 drops', async () => {
    const result = await renderDiagram(
      'mermaid',
      `---
accTitle: Frontmatter title
accDescr: Frontmatter description.
---
flowchart LR
  A[Editor] --> B[Sheet]`,
      { docName: 'Deploy pipeline' },
    );

    expect(result.accessibility.name).toBe('Frontmatter title');
    expect(result.accessibility.description).toBe('Frontmatter description.');
    expect(direct(result.svg, 'title')?.textContent).toBe('Frontmatter title');
    expect(direct(result.svg, 'desc')?.textContent).toBe('Frontmatter description.');
  });

  it('fills missing metadata from the document title and format', async () => {
    const result = await renderDiagram('mermaid', 'flowchart LR\n  A[Editor] --> B[Sheet]', {
      docName: 'Deploy pipeline',
    });

    expect(result.accessibility).toMatchObject({ nameSource: 'generated', descriptionSource: 'generated' });
    expect(result.accessibility.name).toBe('Deploy pipeline — Mermaid drawing');
    expect(direct(result.svg, 'title')?.textContent).toBe('Deploy pipeline — Mermaid drawing');
    expect(direct(result.svg, 'desc')?.textContent).toBe(result.accessibility.description);
    expect(result.accessibility.description).toContain('2 shapes');
    expect(result.accessibility.description).toContain('1 link');
  });

  it('names an untitled drawing after its format', async () => {
    const result = await renderDiagram('mermaid', 'flowchart LR\n  A[Editor] --> B[Sheet]');
    expect(result.accessibility.name).toBe('Untitled Mermaid drawing');
  });
});
