import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FORMATS } from '../lib/formats';
import { LibraryPanel } from './LibraryPanel';

function render(overrides: Partial<Parameters<typeof LibraryPanel>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(LibraryPanel, {
      open: true,
      format: 'sql',
      docs: [],
      activeDocId: null,
      currentName: '',
      serverHost: null,
      codeLanguage: 'java',
      onPickExample: vi.fn(),
      onOpenDoc: vi.fn(),
      onDeleteDoc: vi.fn(),
      onSave: vi.fn(),
      onClose: vi.fn(),
      ...overrides,
    }),
  );
}

describe('LibraryPanel format detail', () => {
  it('surfaces the selected format hint, its official syntax and its renderer', () => {
    const html = render();
    expect(html).toContain(FORMATS.sql.hint);
    expect(html).toContain('href="https://www.postgresql.org/docs/current/sql-createtable.html"');
    expect(html).toContain('PostgreSQL CREATE TABLE reference');
    expect(html).toContain('Drawn in your browser by Mermaid, after Graphver converts the source.');
  });

  it('follows the selected code language and a configured PlantUML server', () => {
    expect(render({ format: 'code', codeLanguage: 'python' })).toContain(
      'href="https://docs.python.org/3/tutorial/classes.html"',
    );
    expect(render({ format: 'plantuml', serverHost: 'plantuml.com' })).toContain(
      'Drawn by PlantUML at plantuml.com; the source is sent to that server.',
    );
  });

  it('stays usable with an empty store: the examples are still there', () => {
    const html = render();
    expect(html).toContain('Nothing saved yet.');
    expect(html).toContain('Storefront schema');
    expect(html).toContain('Tenancy');
  });

  it('keeps each example pickable from its updated hint area', () => {
    const html = render();
    expect(html).toContain('data-kind="example"');
  });
});
