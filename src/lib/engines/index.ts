import { FORMATS } from '../formats';
import { deriveMermaid } from '../converters';
import type { FormatId, RenderedDiagram } from '../types';
import { renderMermaid, extractLine } from './mermaid';
import { renderGraphviz } from './graphviz';
import { renderPlantuml, DEFAULT_PLANTUML_SERVER } from './plantuml';
import { sanitizeSvg } from '../sanitize';
import { applyDiagramAccessibility, describeDiagram } from '../a11y';
import { isAbortError, RenderError, throwIfAborted } from './errors';

export { RenderError, isAbortError } from './errors';

export interface RenderOptions {
  plantumlServer?: string;
  codeLanguage?: string;
  /** Cancels a render the sheet no longer wants. */
  signal?: AbortSignal;
  /** Document title used for the drawing's text alternatives. */
  docName?: string | null;
}

function countShapes(svg: string): { nodes: number; edges: number } {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName === 'parsererror') return { nodes: 0, edges: 0 };

  const count = (selectors: string[]): number => {
    for (const selector of selectors) {
      const found = root.querySelectorAll(selector).length;
      if (found > 0) return found;
    }
    return 0;
  };

  return {
    nodes: count(['g.node', 'g.entity', 'g.nodeBox', 'g.basic.label']),
    edges: count([
      'path.flowchart-link',
      'g.edgePath',
      'path.relationshipLine',
      'path.relation',
      'path.edge-pattern-solid',
      'g.edge',
      'path.link',
    ]),
  };
}

/** Render any supported source to an SVG string. */
export async function renderDiagram(
  format: FormatId,
  source: string,
  options: RenderOptions = {},
): Promise<RenderedDiagram> {
  const def = FORMATS[format];
  if (!def) throw new RenderError(`Unknown format: ${format}`, format);
  if (!source.trim()) throw new RenderError('There is nothing to draw yet.', format);
  throwIfAborted(options.signal);

  const notes: string[] = [];
  const started = performance.now();
  let svg = '';
  let engine: 'local' | 'server' = 'local';
  let line: number | null = null;

  try {
    switch (def.engine) {
      case 'plantuml': {
        const server = options.plantumlServer ?? DEFAULT_PLANTUML_SERVER;
        const result = await renderPlantuml(source, server, { signal: options.signal });
        svg = result.svg;
        engine = 'server';
        break;
      }
      case 'graphviz':
        svg = await renderGraphviz(source);
        break;
      case 'mermaid':
        svg = await renderMermaid(source);
        break;
      case 'derived': {
        const mermaidSource = deriveMermaid(format, source, notes, options.codeLanguage);
        svg = await renderMermaid(mermaidSource);
        break;
      }
      default:
        throw new RenderError(`Unsupported engine for ${format}.`, format);
    }
  } catch (error) {
    if (error instanceof RenderError) throw error;
    if (isAbortError(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    line = extractLine(message);
    // A derived format draws generated Mermaid, so the line the renderer reports
    // points into that generated source, not into what the user typed. Keep the
    // message but do not offer to jump to a line that does not exist.
    if (def.engine === 'derived') line = null;
    throw new RenderError(message, format, line);
  }

  throwIfAborted(options.signal);

  const ms = Math.round(performance.now() - started);
  const { nodes, edges } = countShapes(svg);
  // Attach the text alternatives before sanitization so authored markup inside
  // title/desc is subject to the same allowlist as the rest of the drawing.
  const accessibility = describeDiagram(svg, {
    docName: options.docName,
    format,
    source,
    nodes,
    edges,
  });
  const safeSvg = sanitizeSvg(applyDiagramAccessibility(svg, accessibility));
  if (!safeSvg) {
    throw new RenderError('The drawing could not be read safely, so it was not shown.', format);
  }
  return { svg: safeSvg, nodes, edges, engine, ms, notes, source, accessibility };
}
