import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DiagramDescription } from './DiagramDescription';

function render(overrides: Partial<Parameters<typeof DiagramDescription>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(DiagramDescription, {
      description: 'Editor to production in three hops.',
      descriptionSource: 'generated',
      source: 'flowchart LR\n  A --> B',
      ...overrides,
    }),
  );
}

describe('DiagramDescription', () => {
  it('exposes the long description and source through a native disclosure', () => {
    const html = render();
    expect(html).toContain('<details');
    expect(html).toContain('<summary');
    expect(html).toContain('Description and source');
    expect(html).toContain('Editor to production in three hops.');
    expect(html).toContain('flowchart LR');
    // A native details/summary is keyboard operable and needs no script.
    expect(html).not.toContain('open');
  });

  it('says when the description came from the author', () => {
    expect(render({ descriptionSource: 'author' })).toContain('From the diagram author');
  });

  it('marks a generated description as Graphver-generated', () => {
    expect(render()).toContain('Graphver summary');
  });

  it('can start open on a read-only share, where the description is the content', () => {
    const html = render({ defaultOpen: true });
    expect(html).toMatch(/<details[^>]*\sopen/);
    expect(html).toContain('Editor to production in three hops.');
  });

  it('renders hostile source and description as text, never as markup', () => {
    const html = render({
      description: '<img src=x onerror=alert(1)>',
      source: '<script>alert(1)</script>',
    });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;img');
    expect(html).toContain('&lt;script&gt;');
  });
});
