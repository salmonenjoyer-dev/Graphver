import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useReplacementGuard } from './useReplacementGuard';

/**
 * A stand-in for the bench: only the guard's own decision (open now, wait,
 * discard or cancel) may change the source, exactly as in the app.
 */
function Bench({ asks }: { asks: boolean }) {
  const [source, setSource] = useState('My unsaved draft');
  const [url, setUrl] = useState('#d=shared');
  const guard = useReplacementGuard(asks);
  return createElement(
    'div',
    null,
    createElement('output', { 'data-testid': 'source' }, source),
    createElement('output', { 'data-testid': 'pending' }, guard.pending?.target ?? ''),
    createElement('output', { 'data-testid': 'url' }, url),
    createElement(
      'button',
      {
        'data-action': 'example',
        onClick: () =>
          guard.request({
            target: 'the "Request lifecycle" example',
            open: () => setSource('Request lifecycle example'),
          }),
      },
      'Open example',
    ),
    createElement(
      'button',
      {
        'data-action': 'document',
        onClick: () =>
          guard.request({
            target: 'the saved drawing "Storefront schema"',
            open: () => setSource('Storefront schema'),
          }),
      },
      'Open document',
    ),
    createElement(
      'button',
      {
        'data-action': 'link',
        onClick: () =>
          guard.request({
            target: 'the diagram from this link',
            open: () => setSource('Shared diagram'),
            abandon: () => setUrl(''),
          }),
      },
      'Open link',
    ),
    createElement('button', { 'data-action': 'proceed', onClick: guard.proceed }, 'Discard and open'),
    createElement('button', { 'data-action': 'cancel', onClick: guard.cancel }, 'Cancel'),
  );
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

async function render(asks: boolean) {
  await act(async () => {
    root.render(createElement(Bench, { asks }));
  });
}

function text(id: string): string {
  return container.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
}

async function click(action: string) {
  const button = container.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
  if (!button) throw new Error(`No ${action} button`);
  await act(async () => button.click());
}

describe('replacement guard', () => {
  it('replaces a clean source without a prompt', async () => {
    await render(false);
    await click('example');

    expect(text('source')).toBe('Request lifecycle example');
    expect(text('pending')).toBe('');
  });

  it('asks before a dirty example replaces the source and keeps it on cancel', async () => {
    await render(true);
    await click('example');

    expect(text('pending')).toBe('the "Request lifecycle" example');
    expect(text('source')).toBe('My unsaved draft');

    await click('cancel');
    expect(text('pending')).toBe('');
    expect(text('source')).toBe('My unsaved draft');
  });

  it('asks before a dirty document replaces the source and opens it on discard', async () => {
    await render(true);
    await click('document');

    expect(text('pending')).toBe('the saved drawing "Storefront schema"');
    expect(text('source')).toBe('My unsaved draft');

    await click('proceed');
    expect(text('pending')).toBe('');
    expect(text('source')).toBe('Storefront schema');
  });

  it('lets a cancelled share link undo its URL and never opens the link', async () => {
    await render(true);
    await click('link');

    expect(text('pending')).toBe('the diagram from this link');
    expect(text('source')).toBe('My unsaved draft');

    await click('cancel');
    expect(text('pending')).toBe('');
    expect(text('source')).toBe('My unsaved draft');
    expect(text('url')).toBe('');
  });
});
