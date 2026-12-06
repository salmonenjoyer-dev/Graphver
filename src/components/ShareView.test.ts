import { act, createElement } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderedDiagram } from '../lib/types';

const renderDiagramMock = vi.hoisted(() => vi.fn());
const openBlankStudioMock = vi.hoisted(() => vi.fn());

vi.mock('../lib/engines', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/engines')>();
  return { ...actual, renderDiagram: renderDiagramMock };
});

vi.mock('../lib/share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/share')>();
  return { ...actual, openBlankStudio: openBlankStudioMock };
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
  return `u${bytesPayload(JSON.stringify(state))}`;
}

function bytesPayload(text: string): string {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function setShare(state: unknown): void {
  window.history.replaceState(null, '', `/#d=${sharePayload(state)}`);
}

function setRawShare(payload: string): void {
  window.history.replaceState(null, '', `/#d=${payload}`);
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

function expectBrokenLink(expected: { reason: string; title: string; detail: string }): void {
  const alert = container.querySelector('.share-error');
  expect(alert?.getAttribute('role')).toBe('alert');
  expect(alert?.getAttribute('data-reason')).toBe(expected.reason);
  expect(alert?.querySelector('h2')?.textContent).toBe(expected.title);
  expect(alert?.textContent).toContain(expected.detail);
  expect(container.textContent).toContain('Open a blank studio');
  expect(container.textContent).toContain('Link not readable');
  // Nothing that says the drawing opened: no frame, no title block, no render.
  expect(container.querySelector('.diagram-frame')).toBeNull();
  expect(container.querySelector('.titleblock')).toBeNull();
  expect(container.querySelector('.editor-host')).toBeNull();
  expect(renderDiagramMock).not.toHaveBeenCalled();
  expect(document.title).toBe('Unreadable share link — Graphver');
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
  openBlankStudioMock.mockReset();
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

  it('keeps the document title carried by the link', async () => {
    renderDiagramMock.mockReturnValueOnce(new Promise<RenderedDiagram>(() => {}));
    setShare({ v: 1, f: 'mermaid', c: 'flowchart LR\n  A --> B', n: 'Checkout flow' });
    await mount();

    expect(renderDiagramMock).toHaveBeenCalledWith(
      'mermaid',
      'flowchart LR\n  A --> B',
      expect.objectContaining({ docName: 'Checkout flow' }),
    );
    expect(container.querySelector('h1')?.textContent).toBe('Checkout flow — Mermaid drawing');
    expect(document.title).toBe('Checkout flow — Mermaid drawing — Graphver');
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

  it('explains a link that arrived without a payload instead of drawing the starter', async () => {
    window.history.replaceState(null, '', '/');
    await mount();

    expectBrokenLink({
      reason: 'no-payload',
      title: 'This link has no drawing in it.',
      detail: 'without a share payload',
    });
  });

  it('explains an empty share slot instead of drawing the starter', async () => {
    window.history.replaceState(null, '', '/#d=');
    await mount();

    expectBrokenLink({
      reason: 'no-payload',
      title: 'This link has no drawing in it.',
      detail: 'without a share payload',
    });
  });

  it('explains a damaged payload instead of drawing the starter', async () => {
    setRawShare(`u${bytesPayload('not a share payload')}`);
    await mount();

    expectBrokenLink({
      reason: 'corrupt',
      title: 'This share link is damaged.',
      detail: 'scrambled',
    });
  });

  it('explains a link that was cut short instead of drawing the starter', async () => {
    setRawShare(sharePayload({ v: 1, f: 'mermaid', c: 'flowchart LR\n  A --> B' }).slice(0, -4));
    await mount();

    expectBrokenLink({
      reason: 'truncated',
      title: 'This link looks cut short.',
      detail: 'stops partway',
    });
  });

  it('explains a damaged compressed payload instead of drawing the starter', async () => {
    setRawShare(`d${bytesPayload('this is not deflate data')}`);
    await mount();

    expectBrokenLink({
      reason: 'corrupt',
      title: 'This share link is damaged.',
      detail: 'scrambled',
    });
  });

  it('explains a link from a different share version instead of opening it', async () => {
    setRawShare(sharePayload({ v: 2, f: 'mermaid', c: 'flowchart LR\n  A --> B' }));
    await mount();

    expectBrokenLink({
      reason: 'unsupported-version',
      title: 'This link was made by a different version of Graphver.',
      detail: 'share format this copy of Graphver does not know',
    });
  });

  it('explains a compression this copy cannot open instead of drawing the starter', async () => {
    setRawShare(`z${bytesPayload('{}')}`);
    await mount();

    expectBrokenLink({
      reason: 'unsupported-compression',
      title: 'This link uses a compression this copy of Graphver cannot open.',
      detail: 'method this browser does not support',
    });
  });

  it('explains an over-limit payload instead of drawing the starter', async () => {
    setRawShare(`u${'A'.repeat(1_400_000)}`);
    await mount();

    expectBrokenLink({
      reason: 'too-large',
      title: 'This share link is too large to open.',
      detail: '1 MB share limit',
    });
  });

  it('announces the broken link and moves focus to it', async () => {
    setRawShare(`u${bytesPayload('not a share payload')}`);
    await mount();

    const alert = container.querySelector('[role="alert"]');
    expect(alert).toBe(container.querySelector('.share-error'));
    expect(alert?.getAttribute('aria-labelledby')).toBe('share-error-title');
    expect(alert?.getAttribute('aria-describedby')).toBe('share-error-detail');
    expect(document.activeElement).toBe(alert);
  });

  it('leaves a broken link through the blank-studio navigation, not a fragment jump', async () => {
    setRawShare(`u${bytesPayload('not a share payload')}`);
    await mount();

    await act(async () => {
      buttonByName('Open a blank studio').click();
    });

    expect(openBlankStudioMock).toHaveBeenCalledTimes(1);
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
