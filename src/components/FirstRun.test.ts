import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FirstRun } from './FirstRun';

function render(): string {
  return renderToStaticMarkup(
    createElement(FirstRun, {
      onStartExample: vi.fn(),
      onBrowseExamples: vi.fn(),
      onDismiss: vi.fn(),
    }),
  );
}

describe('FirstRun', () => {
  it('offers the three first tasks as a plain inline section, not a blocking tour', () => {
    const html = render();
    expect(html).toContain('Make your first drawing');
    expect(html).toContain('Edit a labelled node');
    expect(html).toContain('Break it, then fix it');
    expect(html).toContain('Share or export');
    expect(html).toContain('<section');
    expect(html).not.toContain('aria-modal');
    expect(html).not.toContain('role="dialog"');
  });

  it('starts from a labelled example and can be dismissed', () => {
    const html = render();
    expect(html).toContain('Open a labelled example');
    expect(html).toContain('Browse examples');
    expect(html).toContain('aria-label="Dismiss first-run guidance"');
  });

  it('points at the error card rather than inventing a second error surface', () => {
    expect(render()).toContain('the error card names the line');
  });
});
