import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DrawingNotes } from './DrawingNotes';

function render(overrides: Partial<Parameters<typeof DrawingNotes>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(DrawingNotes, {
      format: 'sql',
      codeLanguage: 'java',
      serverHost: null,
      notes: ['Showing the first 24 of 30 tables.'],
      ...overrides,
    }),
  );
}

describe('DrawingNotes', () => {
  it('reads the renderer, the conversion and the truncation note beside the drawing', () => {
    const html = render();
    expect(html).toContain('Drawn in your browser by Mermaid, after Graphver converts the source.');
    expect(html).toContain('Read from CREATE TABLE statements in your browser.');
    expect(html).toContain('Showing the first 24 of 30 tables.');
    // The old sheet note was 9.5px and unreadable; this one carries no inline size.
    expect(html).not.toContain('font-size');
  });

  it('links the selected format to its official syntax documentation', () => {
    const html = render();
    expect(html).toContain('href="https://www.postgresql.org/docs/current/sql-createtable.html"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer noopener"');
    expect(html).toContain('PostgreSQL CREATE TABLE reference');
    expect(html).toContain('(opens in a new tab)');
  });

  it('follows the code language and never invents a conversion for a native format', () => {
    const html = render({ format: 'code', codeLanguage: 'python', notes: [] });
    expect(html).toContain('href="https://docs.python.org/3/tutorial/classes.html"');
    expect(html).toContain('Read heuristically in your browser.');
    expect(render({ format: 'mermaid', notes: [] })).not.toContain('Converted to a Mermaid');
  });

  it('omits the limit line when the renderer had nothing to truncate', () => {
    const html = render({ format: 'mermaid', notes: [] });
    expect(html).toContain('Drawn in your browser by Mermaid.');
    expect(html).not.toContain('data-kind="limit"');
  });
});
