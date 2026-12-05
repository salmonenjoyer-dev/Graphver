import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedDoc } from '../lib/types';
import { DOC_LIMIT } from '../lib/storage';
import { LibraryFullDialog } from './LibraryFullDialog';

function savedDoc(id: string, name: string, updatedAt: number): SavedDoc {
  return { id, name, format: 'mermaid', code: `graph TD\n  ${id} --> End`, updatedAt };
}

const docs: SavedDoc[] = [
  savedDoc('newest', 'Alpha flow', 1_700_000_003_000),
  savedDoc('middle', 'Beta flow', 1_700_000_002_000),
  savedDoc('oldest', 'Gamma flow', 1_700_000_001_000),
];

function props(overrides: Partial<Parameters<typeof LibraryFullDialog>[0]> = {}) {
  return {
    open: true,
    pendingName: 'New drawing',
    docs,
    onCancel: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };
}

function renderStatic(overrides: Partial<Parameters<typeof LibraryFullDialog>[0]> = {}): string {
  return renderToStaticMarkup(createElement(LibraryFullDialog, props(overrides)));
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mount(overrides: Partial<Parameters<typeof LibraryFullDialog>[0]> = {}) {
  await act(async () => {
    root.render(createElement(LibraryFullDialog, props(overrides)));
  });
}

function buttonWithText(fragment: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(fragment));
  if (!button) throw new Error(`No button containing ${fragment}`);
  return button;
}

async function choose(id: string) {
  const radio = container.querySelector<HTMLInputElement>(`input[type="radio"][value="${id}"]`);
  if (!radio) throw new Error(`No radio for ${id}`);
  await act(async () => radio.click());
}

describe('LibraryFullDialog', () => {
  it('names every saved drawing that could make room and defaults to the oldest', () => {
    const html = renderStatic();

    expect(html).toContain('The Library is full');
    expect(html).toContain(`up to ${DOC_LIMIT} drawings`);
    expect(html).toContain('Saving <strong>New drawing</strong> needs room');
    for (const doc of docs) expect(html).toContain(doc.name);
    expect(html).toContain('Remove &quot;Gamma flow&quot; and save');
    expect(html).not.toContain('Remove &quot;Alpha flow&quot; and save');
  });

  it('says that nothing is removed until the choice is confirmed', () => {
    const html = renderStatic();

    expect(html).toContain('Nothing is removed until you choose');
  });

  it('confirms with the drawing the user selected, not the default', async () => {
    const onConfirm = vi.fn();
    await mount({ onConfirm });

    await choose('newest');
    expect(buttonWithText('Remove "Alpha flow" and save')).toBeTruthy();

    await act(async () => buttonWithText('Remove "Alpha flow" and save').click());

    expect(onConfirm).toHaveBeenCalledWith('newest');
  });

  it('cancels without removing or saving anything', async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    await mount({ onCancel, onConfirm });

    await act(async () => buttonWithText('Cancel').click());

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('does not render when closed', () => {
    expect(renderStatic({ open: false })).toBe('');
  });
});
