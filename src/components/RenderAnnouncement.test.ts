import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RenderAnnouncement } from './RenderAnnouncement';

function region(message: string | null): Element {
  const markup = renderToStaticMarkup(createElement(RenderAnnouncement, { message }));
  const doc = new DOMParser().parseFromString(markup, 'text/html');
  const found = doc.querySelector('[role="status"]');
  if (!found) throw new Error('the announcement region was not rendered');
  return found;
}

describe('RenderAnnouncement', () => {
  it('renders one polite, atomic status region', () => {
    const element = region('Mermaid diagram drawn locally in 42 ms.');
    expect(element.getAttribute('aria-live')).toBe('polite');
    expect(element.getAttribute('aria-atomic')).toBe('true');
    expect(element.textContent).toBe('Mermaid diagram drawn locally in 42 ms.');
  });

  it('stays mounted and empty while no render has landed', () => {
    expect(region(null).textContent).toBe('');
  });
});
