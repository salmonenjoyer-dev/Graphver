import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RenderError } from '../lib/engines';
import { PreviewPane } from './PreviewPane';

function markup(overrides: Partial<Parameters<typeof PreviewPane>[0]> = {}): Document {
  const element = createElement(PreviewPane, {
    docName: null,
    format: 'mermaid',
    rendered: null,
    error: null,
    errorLineText: null,
    rendering: false,
    current: true,
    blocked: false,
    serverHost: null,
    camera: { mode: 'fit' },
    landedTick: 0,
    onCamera: () => {},
    onZoomStep: () => {},
    onActualSize: () => {},
    onFit: () => {},
    onRevealLine: () => {},
    onRetry: () => {},
    onPickExample: () => {},
    onReviewRemote: () => {},
    onKeepLocal: () => {},
    startExamples: {
      onStartFlowchart: () => {},
      onStartSequence: () => {},
      onStartSchema: () => {},
    },
    ...overrides,
  });
  return new DOMParser().parseFromString(renderToStaticMarkup(element), 'text/html');
}

describe('PreviewPane feedback', () => {
  it('keeps the zoom readout visible without making it a live region', () => {
    const doc = markup({ camera: { mode: 'zoom', zoom: 1.25, panX: 0, panY: 0 } });
    expect(doc.body.textContent).toContain('125%');
    expect(doc.querySelector('[aria-live]')).toBeNull();
  });

  it('keeps a failure readable on the sheet without an assertive alert', () => {
    const doc = markup({
      error: new RenderError('Parse error near line 3', 'mermaid', 3),
      errorLineText: 'flowchart LR',
    });
    expect(doc.body.textContent).toContain('Line 3 broke the drawing.');
    expect(doc.body.textContent).toContain('Parse error near line 3');
    expect(doc.querySelector('[role="alert"]')).toBeNull();
    expect(doc.querySelector('[aria-live]')).toBeNull();
  });
});
