import { describe, expect, it } from 'vitest';
import { canFlow, clearFlow, flowElements, hasFlowableEdges, markFlow } from './previewFlow';

function parse(markup: string): Document {
  return new DOMParser().parseFromString(markup, 'image/svg+xml');
}

const flowchart = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" id="graphver-1" class="flowchart">
  <g class="edgePaths">
    <path class="flowchart-link edge-thickness-normal edge-pattern-solid" d="M0 0L1 1"/>
    <path class="flowchart-link edge-thickness-normal edge-pattern-dashed" d="M0 0L2 2"/>
  </g>
  <g class="node"><path class="node-outline" d="M0 0L3 3"/></g>
</svg>`;

const graphviz = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
  <g class="graph">
    <g class="node"><title>a</title><ellipse cx="2" cy="2" rx="1" ry="1"/></g>
    <g class="edge"><path d="M0 0L1 1"/></g>
    <g class="edge"><path d="M0 0L2 2"/></g>
  </g>
</svg>`;

const sequence = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" class="sequenceDiagram">
  <line class="messageLine0" x1="0" y1="0" x2="9" y2="0"/>
</svg>`;

describe('flowElements', () => {
  it('finds flowchart connectors and leaves node outlines alone', () => {
    const edges = flowElements(parse(flowchart), 'mermaid');
    expect(edges).toHaveLength(2);
    expect(edges.some((edge) => edge.getAttribute('class')?.includes('node-outline'))).toBe(false);
  });

  it('de-duplicates a connector that matches several selectors', () => {
    const edges = flowElements(parse(flowchart), 'mermaid');
    expect(new Set(edges).size).toBe(edges.length);
  });

  it('finds Graphviz edges under g.edge', () => {
    expect(flowElements(parse(graphviz), 'graphviz')).toHaveLength(2);
  });

  it('finds sequence message lines', () => {
    expect(flowElements(parse(sequence), 'mermaid')).toHaveLength(1);
  });

  it('keeps connectors in document order across different classes', () => {
    const mixed = parse(`<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" class="sequenceDiagram">
  <line class="messageLine1" x1="0" y1="0" x2="9" y2="0"/>
  <line class="messageLine0" x1="0" y1="2" x2="9" y2="2"/>
</svg>`);
    expect(flowElements(mixed, 'mermaid').map((edge) => edge.getAttribute('class'))).toEqual([
      'messageLine1',
      'messageLine0',
    ]);
  });

  it('offers nothing for a renderer it cannot read', () => {
    expect(flowElements(parse(graphviz), 'plantuml')).toHaveLength(0);
    expect(canFlow(parse(flowchart), 'mermaid')).toBe(true);
  });

  it('works from an svg string for the button', () => {
    expect(hasFlowableEdges(flowchart, 'mermaid')).toBe(true);
    expect(hasFlowableEdges('<svg xmlns="http://www.w3.org/2000/svg"/>', 'mermaid')).toBe(false);
    expect(hasFlowableEdges('not svg', 'mermaid')).toBe(false);
  });
});

describe('markFlow', () => {
  it('marks the connectors and clears them again', () => {
    const doc = parse(flowchart);
    expect(markFlow(doc, 'mermaid')).toBe(2);
    expect(doc.querySelectorAll('[data-gv-flow]')).toHaveLength(2);
    clearFlow(doc);
    expect(doc.querySelectorAll('[data-gv-flow]')).toHaveLength(0);
  });
});
