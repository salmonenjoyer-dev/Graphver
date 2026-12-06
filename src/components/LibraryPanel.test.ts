import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedDoc } from '../lib/types';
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
      undoDoc: null,
      onPickExample: vi.fn(),
      onOpenDoc: vi.fn(),
      onDeleteDoc: vi.fn(),
      onUndoDelete: vi.fn(),
      onSave: vi.fn(),
      onBackup: vi.fn(),
      onRestoreFile: vi.fn(),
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

  it('says that saved drawings are local and the browser can evict them', () => {
    const html = render();
    expect(html).toContain('The browser can evict them');
  });
});

describe('LibraryPanel delete undo', () => {
  const deleted: SavedDoc = {
    id: 'doc-1',
    name: 'Storefront schema',
    format: 'mermaid',
    code: 'graph TD\n  Shop --> Cart',
    updatedAt: 1_700_000_000_000,
  };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  it('names the just-deleted drawing and undoes it from inside the dialog', async () => {
    const onUndoDelete = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(LibraryPanel, {
          open: true,
          format: 'sql',
          docs: [],
          activeDocId: null,
          currentName: '',
          serverHost: null,
          codeLanguage: 'java',
          undoDoc: deleted,
          onPickExample: vi.fn(),
          onOpenDoc: vi.fn(),
          onDeleteDoc: vi.fn(),
          onUndoDelete,
          onSave: vi.fn(),
          onBackup: vi.fn(),
          onRestoreFile: vi.fn(),
          onClose: vi.fn(),
        }),
      );
    });

    const undo = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Undo');
    expect(undo).toBeTruthy();
    expect(container.textContent).toContain('Deleted "Storefront schema"');

    await act(async () => undo?.click());
    expect(onUndoDelete).toHaveBeenCalledTimes(1);

    await act(async () => root.unmount());
    container.remove();
  });
});
