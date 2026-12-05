import { act, createElement } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderedDiagram } from '../lib/types';

const renderDiagramMock = vi.hoisted(() => vi.fn());

vi.mock('../lib/engines', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/engines')>();
  return { ...actual, renderDiagram: renderDiagramMock };
});

import { ShareView } from './ShareView';
import { RenderError } from '../lib/engines';

const drawn: RenderedDiagram = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><g class="node"><title>A</title></g></svg>',
  nodes: 2,
  edges: 1,
  engine: 'local',
  ms: 8,
  notes: [],
  source: 'flowchart LR\n  A --> B',
  accessibility: {
    name: 'Checkout flow — Mermaid drawing',
    description: 'A Mermaid drawing with 2 shapes and 1 link.',
    nameSource: 'author',
    descriptionSource: 'author',
  },
};

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function sharePayload(state: unknown): string {
  const base64 = btoa(JSON.stringify(state))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `u${base64}`;
}

function setShare(state: unknown): void {
  window.history.replaceState(null, '', `/#d=${sharePayload(state)}`);
}

let container: HTMLDivElement;
let root: Root;

function buttonByName(name: string | RegExp): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find((button) => {
    const text = button.textContent ?? '';
    return name instanceof RegExp ? name.test(text) : text.includes(name);
  });
  if (!found) throw new Error(`No button matched ${String(name)}`);
  return found;
}

async function settle(rounds = 3): Promise<void> {
  for (let round = 0; round < rounds; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(onOpenStudio: () => void = () => {}): Promise<void> {
  await act(async () => {
    root.render(createElement(ShareView, { onOpenStudio }));
  });
  await settle();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  renderDiagramMock.mockReset();
  renderDiagramMock.mockResolvedValue(drawn);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('ShareView', () => {
  it('shows the drawing, its accessible name, description and exports', async () => {
    setShare({ v: 1, f: 'mermaid', c: 'flowchart LR\n  A --> B' });
    await mount();

    expect(renderDiagramMock).toHaveBeenCalledWith(
      'mermaid',
      'flowchart LR\n  A --> B',
      expect.objectContaining({ docName: null }),
    );
    expect(container.querySelector('h1')?.textContent).toBe('Checkout flow — Mermaid drawing');
    expect(container.textContent).toContain('A Mermaid drawing with 2 shapes and 1 link.');
    expect(container.textContent).toContain('Description and source');
    expect(container.querySelector('.export-trigger')).not.toBeNull();
    expect(container.textContent).toContain('Open in studio');
    expect(container.querySelector('.editor-host')).toBeNull();
  });

  it('writes no draft and no library entry while showing a share link', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem');
    setShare({ v: 1, f: 'mermaid', c: 'flowchart LR\n  A --> B' });
    await mount();

    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem('graphver.docs.v1')).toBeNull();
    expect(localStorage.getItem('graphver.draft.v1')).toBeNull();
    expect(localStorage.getItem('graphver.settings.v1')).toBeNull();
  });

  it('opens the studio only when the reader asks', async () => {
    const onOpenStudio = vi.fn();
    setShare({ v: 1, f: 'mermaid', c: 'flowchart LR\n  A --> B' });
    await mount(onOpenStudio);

    expect(onOpenStudio).not.toHaveBeenCalled();
    await act(async () => {
      buttonByName('Open in studio').click();
    });
    expect(onOpenStudio).toHaveBeenCalledTimes(1);
  });

  it('explains an unreadable payload instead of drawing the starter', async () => {
    window.history.replaceState(null, '', '/#d=not-a-share-payload');
    await mount();

    expect(container.textContent).toContain('This share link cannot be read.');
    expect(container.textContent).toContain('Open a blank studio');
    expect(container.querySelector('.diagram-frame')).toBeNull();
    expect(renderDiagramMock).not.toHaveBeenCalled();
  });

  it('asks before sending a PlantUML diagram to a server', async () => {
    setShare({ v: 1, f: 'plantuml', c: '@startuml\nA -> B\n@enduml' });
    await mount();

    expect(renderDiagramMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('plantuml.com');
    expect(localStorage.getItem('graphver.plantuml-consent.v1')).toBeNull();

    await act(async () => {
      buttonByName(/Render from plantuml\.com/).click();
    });
    await settle();

    expect(renderDiagramMock).toHaveBeenCalledTimes(1);
    expect(renderDiagramMock.mock.calls[0][0]).toBe('plantuml');
  });

  it('keeps a failed drawing readable and offers a retry', async () => {
    renderDiagramMock.mockRejectedValueOnce(
      new RenderError('The Mermaid renderer could not be downloaded. Check your connection, then try again.', 'mermaid', null, true),
    );
    setShare({ v: 1, f: 'mermaid', c: 'flowchart LR\n  A --> B' });
    await mount();

    expect(container.textContent).toContain('This drawing could not be shown.');
    expect(container.textContent).toContain('Try again');
    expect(container.textContent).toContain('Open in studio');

    await act(async () => {
      buttonByName('Try again').click();
    });
    await settle();

    expect(renderDiagramMock).toHaveBeenCalledTimes(2);
    expect(container.querySelector('h1')?.textContent).toBe('Checkout flow — Mermaid drawing');
  });
});
