import { describe, expect, it } from 'vitest';
import { FORMAT_IDS } from './types';
import { FORMATS } from './formats';
import {
  accessibleName,
  applyDiagramAccessibility,
  describeDiagram,
  mermaidAccessibility,
  type DiagramAccessibility,
} from './a11y';

describe('accessibleName', () => {
  it('combines the document title with the format label', () => {
    expect(accessibleName('Deploy pipeline', 'plantuml')).toBe('Deploy pipeline — PlantUML drawing');
  });

  it('names an untitled drawing after its format', () => {
    expect(accessibleName(null, 'mermaid')).toBe('Untitled Mermaid drawing');
  });

  it('never returns an empty name, even for whitespace titles', () => {
    for (const format of FORMAT_IDS) {
      const name = accessibleName('   ', format);
      expect(name.trim()).not.toBe('');
      expect(name).toContain(FORMATS[format].label);
    }
  });

  it('collapses whitespace in the document title', () => {
    expect(accessibleName('  Deploy\n  pipeline  ', 'graphviz')).toBe('Deploy pipeline — Graphviz drawing');
  });
});

describe('mermaidAccessibility', () => {
  it('reads accTitle and accDescr from the diagram body', () => {
    expect(
      mermaidAccessibility(`flowchart LR
  accTitle: Deploy pipeline
  accDescr: Developer to production in three hops.
  A --> B`),
    ).toEqual({
      title: 'Deploy pipeline',
      description: 'Developer to production in three hops.',
    });
  });

  it('reads the frontmatter form mermaid documents', () => {
    expect(
      mermaidAccessibility(`---
accTitle: Deploy pipeline
accDescr: Developer to production in three hops.
---
flowchart LR
  A --> B`),
    ).toEqual({
      title: 'Deploy pipeline',
      description: 'Developer to production in three hops.',
    });
  });

  it('reads a multi-line accDescr block', () => {
    expect(
      mermaidAccessibility(`sequenceDiagram
  accDescr {
    Browser calls the gateway,
    then the gateway calls the service.
  }
  A->>B: hi`).description,
    ).toBe('Browser calls the gateway, then the gateway calls the service.');
  });

  it('returns nulls when the author wrote no accessibility metadata', () => {
    expect(mermaidAccessibility('flowchart LR\n  A --> B')).toEqual({ title: null, description: null });
  });

  it('strips YAML quotes and collapses whitespace', () => {
    expect(
      mermaidAccessibility(`---
accTitle: "  Deploy   pipeline "
accDescr: 'One hop.'
---
flowchart LR
  A --> B`),
    ).toEqual({ title: 'Deploy pipeline', description: 'One hop.' });
  });
});

describe('describeDiagram', () => {
  const svg = (body = ''): string => `<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const base = {
    format: 'mermaid' as const,
    source: 'flowchart LR\n  A --> B',
    docName: 'Deploy pipeline',
    nodes: 4,
    edges: 3,
  };

  it('fills a name and long description when the renderer supplied none', () => {
    const meta = describeDiagram(svg(), base);
    expect(meta.name).toBe('Deploy pipeline — Mermaid drawing');
    expect(meta.nameSource).toBe('generated');
    expect(meta.description).toContain('Deploy pipeline');
    expect(meta.description).toContain('4 shapes');
    expect(meta.description).toContain('3 links');
    expect(meta.descriptionSource).toBe('generated');
  });

  it('uses author accTitle and accDescr from frontmatter that mermaid ignores', () => {
    const meta = describeDiagram(svg(), {
      ...base,
      source: `---
accTitle: The deploy pipeline
accDescr: Editor to production in three hops.
---
flowchart LR
  A --> B`,
    });
    expect(meta.name).toBe('The deploy pipeline');
    expect(meta.nameSource).toBe('author');
    expect(meta.description).toBe('Editor to production in three hops.');
    expect(meta.descriptionSource).toBe('author');
  });

  it('keeps a title and description the renderer already authored', () => {
    const meta = describeDiagram(svg('<title>Renderer title</title><desc>Renderer description</desc>'), {
      ...base,
      source: `---
accTitle: Source title
accDescr: Source description.
---
flowchart LR`,
    });
    expect(meta.name).toBe('Renderer title');
    expect(meta.description).toBe('Renderer description');
    expect(meta.nameSource).toBe('author');
    expect(meta.descriptionSource).toBe('author');
  });

  it('fills only the missing half and keeps the authored half', () => {
    const meta = describeDiagram(svg('<title>Author title</title>'), base);
    expect(meta.name).toBe('Author title');
    expect(meta.nameSource).toBe('author');
    expect(meta.descriptionSource).toBe('generated');
    expect(meta.description).toContain('4 shapes');
  });

  it('ignores titles nested inside the drawing, such as Graphviz node tooltips', () => {
    const meta = describeDiagram(svg('<g class="node"><title>A node</title></g>'), base);
    expect(meta.name).toBe('Deploy pipeline — Mermaid drawing');
    expect(meta.nameSource).toBe('generated');
  });

  it('does not read accTitle from a non-mermaid source', () => {
    const meta = describeDiagram(svg(), {
      ...base,
      format: 'graphviz',
      source: 'digraph { accTitle: not metadata }',
    });
    expect(meta.name).toBe('Deploy pipeline — Graphviz drawing');
    expect(meta.nameSource).toBe('generated');
  });

  it('describes derived data drawings with their own vocabulary', () => {
    const meta = describeDiagram(svg(), { ...base, format: 'sql', source: 'CREATE TABLE t (id int);', nodes: 2, edges: 1 });
    expect(meta.description).toContain('2 tables');
    expect(meta.description).toContain('1 relation');
  });
});

function parsed(svg: string): Element {
  return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
}

function direct(svg: string, tag: 'title' | 'desc'): Element | null {
  return Array.from(parsed(svg).children).find((child) => child.tagName.toLowerCase() === tag) ?? null;
}

describe('applyDiagramAccessibility', () => {
  const meta: DiagramAccessibility = {
    name: 'Deploy pipeline — Mermaid drawing',
    description: 'A Mermaid drawing titled "Deploy pipeline" with 4 shapes and 3 links.',
    nameSource: 'generated',
    descriptionSource: 'generated',
  };
  const wrap = (body = ''): string => `<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

  it('adds a root title and desc wired with ARIA when the SVG has none', () => {
    const output = applyDiagramAccessibility(wrap('<g/>'), meta);
    const title = direct(output, 'title');
    const desc = direct(output, 'desc');
    expect(title?.textContent).toBe(meta.name);
    expect(desc?.textContent).toBe(meta.description);
    expect(title?.getAttribute('id')).toBeTruthy();
    expect(desc?.getAttribute('id')).toBeTruthy();
    expect(parsed(output).getAttribute('role')).toBe('img');
    expect(parsed(output).getAttribute('aria-labelledby')).toBe(title?.getAttribute('id'));
    expect(parsed(output).getAttribute('aria-describedby')).toBe(desc?.getAttribute('id'));
  });

  it('keeps an author title, description, ids and ARIA wiring intact', () => {
    const authored = wrap(
      '<title id="author-title">Author title</title><desc id="author-desc">Author description</desc>',
    );
    const output = applyDiagramAccessibility(authored, meta);
    expect(direct(output, 'title')?.textContent).toBe('Author title');
    expect(direct(output, 'desc')?.textContent).toBe('Author description');
    expect(direct(output, 'title')?.getAttribute('id')).toBe('author-title');
    expect(direct(output, 'desc')?.getAttribute('id')).toBe('author-desc');
    expect(parsed(output).getAttribute('aria-labelledby')).toBe('author-title');
    expect(parsed(output).getAttribute('aria-describedby')).toBe('author-desc');
    expect(parsed(output).querySelectorAll('title')).toHaveLength(1);
  });

  it('fills only the missing half beside author content', () => {
    const output = applyDiagramAccessibility(
      wrap('<title id="author-title">Author title</title><g/>'),
      meta,
    );
    expect(direct(output, 'title')?.textContent).toBe('Author title');
    expect(direct(output, 'desc')?.textContent).toBe(meta.description);
    expect(parsed(output).querySelectorAll('title')).toHaveLength(1);
  });

  it('leaves ARIA wiring the author already chose alone', () => {
    const authored = wrap(
      '<title id="author-title">Author title</title><desc id="author-desc">Author description</desc>',
    ).replace('>', ' aria-labelledby="author-title" aria-describedby="author-desc">');
    const output = applyDiagramAccessibility(authored, meta);
    expect(parsed(output).getAttribute('aria-labelledby')).toBe('author-title');
    expect(parsed(output).getAttribute('aria-describedby')).toBe('author-desc');
  });

  it('is idempotent, so a second pass does not duplicate the metadata', () => {
    const once = applyDiagramAccessibility(wrap('<g/>'), meta);
    const twice = applyDiagramAccessibility(once, meta);
    expect(twice).toBe(once);
    expect(parsed(twice).querySelectorAll('title')).toHaveLength(1);
    expect(parsed(twice).querySelectorAll('desc')).toHaveLength(1);
  });

  it('treats an empty title and desc as missing', () => {
    const output = applyDiagramAccessibility(wrap('<title></title><desc> </desc><g/>'), meta);
    expect(direct(output, 'title')?.textContent).toBe(meta.name);
    expect(direct(output, 'desc')?.textContent).toBe(meta.description);
  });

  it('writes markup in an accessible name as text, not as elements', () => {
    const hostile = { ...meta, name: '</title><script>alert(1)</script>' };
    const output = applyDiagramAccessibility(wrap('<g/>'), hostile);
    expect(parsed(output).querySelector('script')).toBeNull();
    expect(direct(output, 'title')?.textContent).toBe('</title><script>alert(1)</script>');
  });
});
