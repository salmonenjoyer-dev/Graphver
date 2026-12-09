/**
 * Which parts of a drawing carry flow, for the play control.
 *
 * A drawing is made of shapes and wiring, and every renderer names its wiring
 * differently. This is the one place that knows those names: the sheet asks it
 * which paths to animate, and the live preview asks it the same question, so
 * the button and the animation can never disagree.
 *
 * Only connectors are listed. A node's own outline is a path too, and animating
 * it would read as a selection, not as flow.
 */
import type { FormatId } from './types';

/** Mermaid connectors across the diagram types the studio draws. */
const MERMAID_EDGES = [
  'path.flowchart-link',
  'g.edgePath path',
  'path.relation',
  'path.relationshipLine',
  'path.edge-pattern-solid',
  'path.edge-pattern-dashed',
  'path.edge-pattern-dotted',
  'line.messageLine0',
  'line.messageLine1',
];

const GRAPHVIZ_EDGES = ['g.edge path', 'g.edge polyline'];

function svgOf(root: ParentNode): Element | null {
  const candidate = root as unknown as Element;
  if (candidate?.nodeType === 1 && candidate.tagName?.toLowerCase() === 'svg') return candidate;
  return (root as ParentNode).querySelector?.('svg') ?? null;
}

/** Every connector in a rendered drawing, de-duplicated and in document order. */
export function flowElements(root: ParentNode, format: FormatId): Element[] {
  const svg = svgOf(root);
  if (!svg) return [];
  // PlantUML's SVG has no stable connector classes, so the studio does not offer
  // a flow run for a drawing it cannot recognise; the button is simply absent.
  const selectors =
    format === 'graphviz' ? GRAPHVIZ_EDGES : format === 'plantuml' ? [] : MERMAID_EDGES;
  // One combined selector keeps the drawing's document order and de-duplicates
  // a connector that matches more than one entry, which per-selector queries
  // would not.
  if (selectors.length === 0) return [];
  return Array.from(svg.querySelectorAll(selectors.join(', ')));
}

export function canFlow(root: ParentNode, format: FormatId): boolean {
  return flowElements(root, format).length > 0;
}

/** Whether an SVG string has anything to run along (the button's visibility). */
export function hasFlowableEdges(svg: string, format: FormatId): boolean {
  if (!svg) return false;
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (!doc.documentElement || doc.documentElement.tagName === 'parsererror') return false;
  return canFlow(doc, format);
}

/** Mark the connectors; the shadow sheet's stylesheet animates the marked ones. */
export function markFlow(root: ParentNode, format: FormatId): number {
  const edges = flowElements(root, format);
  for (const element of edges) element.setAttribute('data-gv-flow', 'true');
  return edges.length;
}

/** Stop the flow: the connectors go back to the drawing's own line style. */
export function clearFlow(root: ParentNode): void {
  for (const element of Array.from(root.querySelectorAll('[data-gv-flow]'))) {
    element.removeAttribute('data-gv-flow');
  }
}
