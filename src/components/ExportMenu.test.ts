import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportMenu } from './ExportMenu';

type Props = Parameters<typeof ExportMenu>[0];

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

async function render(overrides: Partial<Props> = {}) {
  const props: Props = {
    disabled: false,
    sourceName: 'deploy.puml',
    onCopyImage: vi.fn(),
    onExportSvg: vi.fn(),
    onExportPng: vi.fn(),
    onOpenSource: vi.fn(),
    onDownloadSource: vi.fn(),
    ...overrides,
  };
  await act(async () => {
    root.render(createElement(ExportMenu, props));
  });
  return props;
}

async function openMenu() {
  const trigger = container.querySelector<HTMLButtonElement>('.export-trigger');
  if (!trigger) throw new Error('No export trigger');
  await act(async () => trigger.click());
}

function item(title: string): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(`[role="menuitem"][title="${title}"]`);
  if (!found) throw new Error(`No "${title}" menu item`);
  return found;
}

describe('ExportMenu source files', () => {
  it('offers open and download source beside the drawing exports', async () => {
    await render();
    await openMenu();

    expect(item('Download the source file').textContent).toContain('Download source');
    expect(item('Open a source file from this computer').textContent).toContain('Open source');
  });

  it('keeps source download available when preview and SVG export are not', async () => {
    const props = await render({ disabled: true });
    await openMenu();

    expect(item('Download SVG').disabled).toBe(true);
    expect(item('Download the source file').disabled).toBe(false);
    expect(item('Open a source file from this computer').disabled).toBe(false);

    await act(async () => item('Download the source file').click());
    expect(props.onDownloadSource).toHaveBeenCalledTimes(1);
  });

  it('accepts every format extension and hands a chosen file to the app', async () => {
    const props = await render();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    expect(input?.accept).toContain('.puml');
    expect(input?.accept).toContain('.mmd');
    expect(input?.accept).toContain('.java');

    const file = new File(['@startuml\nA -> B\n@enduml'], 'deploy.puml', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => {
      input?.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(props.onOpenSource).toHaveBeenCalledWith(file);
    expect(input?.value).toBe('');
  });
});
