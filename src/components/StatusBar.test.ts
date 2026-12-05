import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RenderedDiagram } from '../lib/types';
import { StatusBar } from './StatusBar';

const drawn: RenderedDiagram = {
  svg: '<svg />',
  nodes: 3,
  edges: 2,
  engine: 'local',
  ms: 12,
  notes: [],
  source: 'flowchart LR',
  accessibility: {
    name: 'Untitled Mermaid drawing',
    description: 'An untitled Mermaid drawing with 3 shapes and 2 links.',
    nameSource: 'generated',
    descriptionSource: 'generated',
  },
};

function markup(overrides: Partial<Parameters<typeof StatusBar>[0]> = {}): Document {
  const element = createElement(StatusBar, {
    fileName: 'graphver-mermaid.mmd',
    saveLabel: 'Saved',
    line: 3,
    column: 7,
    lines: 12,
    rendering: false,
    errorMessage: null,
    blocked: false,
    meta: drawn,
    serverHost: null,
    detected: null,
    onAcceptDetected: () => {},
    ...overrides,
  });
  return new DOMParser().parseFromString(renderToStaticMarkup(element), 'text/html');
}

describe('StatusBar', () => {
  it('keeps the cursor and render state visible without speaking on every change', () => {
    const doc = markup();
    expect(doc.body.textContent).toContain('Ln 3, Col 7');
    expect(doc.body.textContent).toContain('Drawn locally');
    expect(doc.querySelector('[aria-live]')).toBeNull();
    expect(doc.querySelector('[role="status"]')).toBeNull();
  });
});
