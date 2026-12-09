import { describe, expect, it } from 'vitest';
import {
  collectShapes,
  indexShapes,
  noLineCopy,
  selectedCopy,
  tagShapes,
} from './previewShapes';
import type { FormatId } from './types';

const FLOW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 634 75" class="flowchart">
  <g class="node default" id="graphver-1-flowchart-alphaNode-0" transform="translate(88, 51)">
    <rect class="basic label-container"></rect>
    <g class="label"><text><tspan>Alpha node</tspan></text></g>
  </g>
  <g class="node default" id="graphver-1-flowchart-betaNode-1">
    <rect class="basic label-container"></rect>
    <g class="label"><text><tspan>Beta node</tspan></text></g>
  </g>
  <g class="node default" id="graphver-1-flowchart-gammaNode-3">
    <rect class="basic label-container"></rect>
    <g class="label"><text><tspan>Gamma node</tspan></text></g>
  </g>
  <path class="flowchart-link" id="graphver-1-L_alphaNode_betaNode_0"></path>
</svg>`;

const FLOW_SOURCE = `flowchart LR
  alphaNode[Alpha node] --> betaNode[Beta node]
  betaNode --> gammaNode[Gamma node]
  gammaNode --> alphaNode`;

const MINDMAP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 5 246 240" class="mindmapDiagram">
  <g class="node mindmap-node" id="graphver-2-node_0"><circle></circle><g><text><tspan>Bench</tspan></text></g></g>
  <g class="node mindmap-node" id="graphver-2-node_1"><path id="graphver-2-node_1"></path><g><text><tspan>Same</tspan></text></g></g>
  <g class="node mindmap-node" id="graphver-2-node_2"><path id="graphver-2-node_2"></path><g><text><tspan>Same</tspan></text></g></g>
</svg>`;

const GRAPHVIZ_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 116">
  <g id="node1" class="node">
    <title>alpha</title>
    <ellipse></ellipse>
    <text>Alpha node</text>
  </g>
  <g id="node2" class="node">
    <title>beta</title>
    <ellipse></ellipse>
    <text>Beta node</text>
  </g>
</svg>`;

const ER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 4 243 317" class="erDiagram">
  <g class="node default" id="graphver-3-entity-customers-0">
    <g class="outer-path"></g>
    <g><text><tspan>customers</tspan></text></g>
  </g>
</svg>`;

const CLASS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 270 133" class="classDiagram">
  <g class="node default" id="graphver-4-classId-Cart-0">
    <g class="basic label-container"></g>
    <g><text><tspan>Cart</tspan></text></g>
  </g>
</svg>`;

const SEQUENCE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -10 446 263">
  <g id="root-0">
    <rect class="actor actor-top" name="A"></rect>
    <text class="actor actor-box"><tspan>Alice</tspan></text>
    <line id="actor0" class="actor-line" name="A"></line>
  </g>
  <g id="root-1">
    <rect class="actor actor-top" name="B"></rect>
    <text class="actor actor-box"><tspan>Browser</tspan></text>
    <line id="actor1" class="actor-line" name="B"></line>
  </g>
  <text class="messageText">GET /page</text>
  <text class="messageText">201 Created</text>
  <text class="messageText">201 Created</text>
</svg>`;

const SEQUENCE_SOURCE = `sequenceDiagram
  participant A as Alice
  participant B as Browser
  A->>B: GET /page
  B-->>A: 201 Created
  A->>B: 201 Created`;

function analyze(svg: string, source: string, format: FormatId) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return {
    shapes: collectShapes(doc, format),
    index: indexShapes(collectShapes(doc, format), source, format),
  };
}

describe('collectShapes', () => {
  it('reads Mermaid nodes, their ids and their labels', () => {
    const { shapes } = analyze(FLOW_SVG, FLOW_SOURCE, 'mermaid');
    expect(shapes.map((shape) => shape.key)).toEqual([
      'flowchart-alphaNode-0',
      'flowchart-betaNode-1',
      'flowchart-gammaNode-3',
    ]);
    expect(shapes[0].label).toBe('Alpha node');
    expect(shapes[0].hints).toContain('alphaNode');
  });

  it('reads sequence actors and messages, not lines', () => {
    const { shapes } = analyze(SEQUENCE_SVG, SEQUENCE_SOURCE, 'mermaid');
    expect(shapes).toHaveLength(5);
    expect(shapes.filter((shape) => shape.kind === 'actor').map((shape) => shape.label)).toEqual([
      'Alice',
      'Browser',
    ]);
    expect(shapes.filter((shape) => shape.kind === 'message')).toHaveLength(3);
  });

  it('reads Graphviz node names from the title', () => {
    const { shapes } = analyze(GRAPHVIZ_SVG, '', 'graphviz');
    expect(shapes[0].label).toBe('Alpha node');
    expect(shapes[0].hints).toContain('alpha');
  });

  it('collects nothing from markup without a drawing', () => {
    const doc = new DOMParser().parseFromString('<div>no svg here</div>', 'text/html');
    expect(collectShapes(doc, 'mermaid')).toEqual([]);
  });
});

describe('source lines', () => {
  it('maps a Mermaid node to the line that defines it', () => {
    const { index } = analyze(FLOW_SVG, FLOW_SOURCE, 'mermaid');
    expect(index.lines.get('flowchart-alphaNode-0')).toMatchObject({ line: 2, text: '  alphaNode[Alpha node] --> betaNode[Beta node]' });
    expect(index.lines.get('flowchart-gammaNode-3')?.line).toBe(3);
  });

  it('maps a Graphviz node to its definition, not its edge mentions', () => {
    const doc = new DOMParser().parseFromString(GRAPHVIZ_SVG, 'image/svg+xml');
    const shapes = collectShapes(doc, 'graphviz');
    const index = indexShapes(
      shapes,
      'digraph G {\n  alpha [label="Alpha node"]\n  beta [label="Beta node"]\n  alpha -> beta\n}',
      'graphviz',
    );
    expect(index.lines.get('node1')?.line).toBe(2);
  });

  it('ignores the studio positions block when an arranged node repeats its id', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 116">
      <g id="node1" class="node"><title>customer</title><ellipse></ellipse><text>Customer</text></g>
      <g id="node2" class="node"><title>order</title><ellipse></ellipse><text>Order</text></g>
    </svg>`;
    const source = `digraph Shop {
  customer [label="Customer"];
  order [label="Order"];
  // graphver:positions begin
  graph [inputscale=72];
  customer [pos="1.0,2.0!", pin=true];
  order [pos="3.0,4.0!", pin=true];
  // graphver:positions end
}`;
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const index = indexShapes(collectShapes(doc, 'graphviz'), source, 'graphviz');
    expect(index.lines.get('node1')).toMatchObject({ line: 2, text: '  customer [label="Customer"];' });
    expect(index.lines.get('node2')?.line).toBe(3);
  });

  it('does not hide a label that merely quotes the marker text', () => {
    const source = 'digraph G {\n  alpha [label="graphver:positions begin"]\n  beta [label="Beta node"]\n}';
    const doc = new DOMParser().parseFromString(GRAPHVIZ_SVG, 'image/svg+xml');
    const index = indexShapes(collectShapes(doc, 'graphviz'), source, 'graphviz');
    expect(index.lines.get('node1')?.line).toBe(2);
  });

  it('leaves marker text searchable in a Mermaid label', () => {
    const { index } = analyze(
      FLOW_SVG,
      'flowchart LR\n  alphaNode[graphver:positions begin] --> betaNode[Beta node]',
      'mermaid',
    );
    expect(index.lines.get('flowchart-alphaNode-0')?.line).toBe(2);
  });

  it('maps a SQL table to its CREATE TABLE line', () => {
    const doc = new DOMParser().parseFromString(ER_SVG, 'image/svg+xml');
    const index = indexShapes(
      collectShapes(doc, 'sql'),
      'CREATE TABLE customers (\n  id INT PRIMARY KEY\n);',
      'sql',
    );
    expect(index.lines.get('entity-customers-0')?.line).toBe(1);
  });

  it('maps a code class to its declaration', () => {
    const doc = new DOMParser().parseFromString(CLASS_SVG, 'image/svg+xml');
    const index = indexShapes(collectShapes(doc, 'code'), 'class Cart {\n  List<Item> items;\n}', 'code');
    expect(index.lines.get('classId-Cart-0')?.line).toBe(1);
  });

  it('maps a sequence actor and a unique message', () => {
    const doc = new DOMParser().parseFromString(SEQUENCE_SVG, 'image/svg+xml');
    const index = indexShapes(collectShapes(doc, 'mermaid'), SEQUENCE_SOURCE, 'mermaid');
    expect(index.lines.get('actor-0')?.line).toBe(2);
    expect(index.lines.get('actor-1')?.line).toBe(3);
    expect(index.lines.get('message-2')?.line).toBe(4);
  });

  it('refuses a repeated label instead of guessing', () => {
    const doc = new DOMParser().parseFromString(SEQUENCE_SVG, 'image/svg+xml');
    const index = indexShapes(collectShapes(doc, 'mermaid'), SEQUENCE_SOURCE, 'mermaid');
    expect(index.lines.get('message-3')?.line).toBeNull();
    expect(index.lines.get('message-4')?.line).toBeNull();
  });

  it('refuses a repeated mindmap topic instead of guessing', () => {
    const doc = new DOMParser().parseFromString(MINDMAP_SVG, 'image/svg+xml');
    const index = indexShapes(collectShapes(doc, 'mermaid'), 'mindmap\n  root((Bench))\n    Same\n    Same', 'mermaid');
    expect(index.lines.get('node_1')?.line).toBeNull();
    expect(index.lines.get('node_2')?.line).toBeNull();
    expect(index.lines.get('node_0')?.line).toBe(2);
  });

  it('keeps a native Mermaid id such as n1 for definition matching', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 400 75" class="flowchart"><g class="node default" id="graphver-1-flowchart-n1-0"><g><text><tspan>Deploy</tspan></text></g></g></svg>';
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const index = indexShapes(
      collectShapes(doc, 'mermaid'),
      'flowchart LR\n  n1[Deploy]\n  Deploy[Ship it]',
      'mermaid',
    );
    expect(index.lines.get('flowchart-n1-0')?.line).toBe(2);
  });

  it('refuses generated labels whose words disagree on the line', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 400 75" class="flowchart"><g class="node default" id="graphver-1-flowchart-n1-1"><g><text><tspan>status: active</tspan></text></g></g></svg>';
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const source = [
      '{',
      '  "left": {"status": "\\u0061ctive"},',
      '  "right": {"status": "pending"},',
      '  "note": "active"',
      '}',
    ].join('\n');
    const index = indexShapes(collectShapes(doc, 'json'), source, 'json');
    expect(index.lines.get('flowchart-n1-1')?.line).toBeNull();
  });

  it('finds a derived tree node by a word from its label', () => {
    const treeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 750 201" class="flowchart">
      <g class="node default" id="graphver-5-flowchart-n0-0"><g><text><tspan>document</tspan></text></g></g>
      <g class="node default" id="graphver-5-flowchart-n1-1"><g><text><tspan>service: billing</tspan></text></g></g>
    </svg>`;
    const doc = new DOMParser().parseFromString(treeSvg, 'image/svg+xml');
    const index = indexShapes(
      collectShapes(doc, 'json'),
      '{\n  "service": "billing",\n  "flags": { "beta": true }\n}',
      'json',
    );
    expect(index.lines.get('flowchart-n1-1')?.line).toBe(2);
    expect(index.lines.get('flowchart-n0-0')?.line).toBeNull();
  });

  it('builds a caret-to-shapes index for the reverse highlight', () => {
    const { index } = analyze(FLOW_SVG, FLOW_SOURCE, 'mermaid');
    // Both nodes are declared on line 2, so the caret lights both.
    expect(index.lineKeys.get(2)).toEqual(['flowchart-alphaNode-0', 'flowchart-betaNode-1']);
    expect(index.lineKeys.get(3)).toEqual(['flowchart-gammaNode-3']);
  });
});

describe('tagShapes', () => {
  it('tags the same keys the analysis produced', () => {
    const doc = new DOMParser().parseFromString(FLOW_SVG, 'image/svg+xml');
    const shapes = collectShapes(doc, 'mermaid');
    const tagged = tagShapes(doc, 'mermaid');
    expect([...tagged.keys()]).toEqual(shapes.map((shape) => shape.key));
    const element = tagged.get('flowchart-alphaNode-0');
    expect(element?.getAttribute('data-gv-key')).toBe('flowchart-alphaNode-0');
    expect(element?.getAttribute('data-gv-selectable')).toBe('true');
  });
});

describe('copy', () => {
  it('names the shape and the line, or admits there is none', () => {
    const { shapes } = analyze(FLOW_SVG, FLOW_SOURCE, 'mermaid');
    expect(selectedCopy(shapes[0], 2)).toBe('Node “Alpha node” — line 2.');
    expect(selectedCopy(shapes[0], null)).toBe('Node “Alpha node” — no exact source line.');
    expect(noLineCopy(shapes[0])).toBe('No exact source line — selected node “Alpha node”.');
  });
});
