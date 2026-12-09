import { describe, expect, it } from 'vitest';
import { tidyFlowchartArrows } from './arrowStyle';

const flowchart = `<svg id="graphver-4" xmlns="http://www.w3.org/2000/svg" class="flowchart" viewBox="0 0 100 50"><style>#graphver-4 .flowchart-link{stroke:#5B6761;}</style><defs><marker id="graphver-4_flowchart-v2-pointEnd" class="marker flowchart-v2" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" class="arrowMarkerPath" style="stroke-width: 1; stroke-dasharray: 1, 0;"></path></marker><marker id="graphver-4_flowchart-v2-pointStart" class="marker flowchart-v2" viewBox="0 0 10 10" refX="4.5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 5 L 10 10 L 10 0 z" class="arrowMarkerPath" style="stroke-width: 1; stroke-dasharray: 1, 0;"></path></marker><marker id="graphver-4_flowchart-v2-pointEnd-margin" class="marker flowchart-v2" viewBox="0 0 11.5 14" refX="11.5" refY="7" markerUnits="userSpaceOnUse" markerWidth="10.5" markerHeight="14" orient="auto"><path d="M 0 0 L 11.5 5 L 0 10 z" class="arrowMarkerPath" style="stroke-width: 0;"></path></marker><marker id="graphver-4_flowchart-v2-circleEnd" class="marker flowchart-v2" viewBox="0 0 10 10" refX="11" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto"><circle cx="5" cy="5" r="5" class="arrowMarkerPath"/></marker></defs><g class="edgePaths"><path class="flowchart-link" d="M0 0L40 40"/></g></svg>`;

const sequence = `<svg id="graphver-5" xmlns="http://www.w3.org/2000/svg" class="sequenceDiagram" viewBox="0 0 100 50"><style>#graphver-5 .messageLine0{stroke:#333;}</style><defs><marker id="graphver-5_sequence-pointEnd" class="marker sequence" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" class="arrowMarkerPath" style="stroke-width: 1;"></path></marker></defs></svg>`;

function markerBlock(svg: string, id: string): string {
  const start = svg.indexOf(`<marker id="${id}"`);
  if (start < 0) return '';
  const end = svg.indexOf('</marker>', start);
  return end < 0 ? '' : svg.slice(start, end);
}

describe('tidyFlowchartArrows', () => {
  it('opens the flowchart arrowheads and makes them larger', () => {
    const tidied = tidyFlowchartArrows(flowchart);
    const end = markerBlock(tidied, 'graphver-4_flowchart-v2-pointEnd');
    const start = markerBlock(tidied, 'graphver-4_flowchart-v2-pointStart');
    expect(end).toContain('markerWidth="11"');
    expect(end).toContain('markerHeight="11"');
    expect(start).toContain('markerWidth="11"');
    expect(start).toContain('markerHeight="11"');
    expect(end).toContain('d="M 1.2 1 L 9.4 5 L 1.2 9"');
    expect(start).toContain('d="M 8.8 1 L 0.6 5 L 8.8 9"');
    expect(end).toContain('fill: none');
    expect(end).toContain('stroke-linecap: round');
    expect(end).not.toContain('M 0 0 L 10 5 L 0 10 z');
  });

  it('leaves the invisible margin markers alone', () => {
    const tidied = tidyFlowchartArrows(flowchart);
    const margin = markerBlock(tidied, 'graphver-4_flowchart-v2-pointEnd-margin');
    expect(margin).not.toBe('');
    expect(margin).toContain('M 0 0 L 11.5 5 L 0 10 z');
    expect(margin).toContain('markerWidth="10.5"');
    expect(margin).toContain('markerHeight="14"');
  });

  it('keeps circles and crosses as their renderer drew them', () => {
    const tidied = tidyFlowchartArrows(flowchart);
    expect(tidied).toContain('<circle cx="5" cy="5" r="5"');
  });

  it('scopes the rounded joins to the drawing, after its own rules', () => {
    const tidied = tidyFlowchartArrows(flowchart);
    expect(tidied).toContain(
      '#graphver-4 .flowchart-link, #graphver-4 .edgePaths .path { stroke-linecap: round; stroke-linejoin: round; }',
    );
    expect(tidied.indexOf('stroke-linejoin: round')).toBeGreaterThan(tidied.indexOf('#graphver-4 .flowchart-link{'));
  });

  it('does not touch other diagram types', () => {
    expect(tidyFlowchartArrows(sequence)).toBe(sequence);
  });
});
