import { instance } from '@viz-js/viz';
import { hasPositions } from '../graphvizLayout';
import { PAPER_BACKGROUND } from './paper';

interface VizLike {
  renderString(source: string, options?: { format?: string; engine?: string }): string;
}

let vizPromise: Promise<VizLike> | null = null;

function getViz(): Promise<VizLike> {
  if (!vizPromise) {
    vizPromise = instance() as unknown as Promise<VizLike>;
  }
  return vizPromise;
}

/** Graphviz lays out the DOT source in WebAssembly; nothing leaves the browser. */
export async function renderGraphviz(source: string): Promise<string> {
  const viz = await getViz();
  let svg: string;
  try {
    // `dot` computes the ranks and ignores coordinates. Once the studio has
    // written pinned positions into the source, `neato` is the engine that
    // honours them while still routing the edges around the moved nodes.
    svg = viz.renderString(source, { format: 'svg', engine: hasPositions(source) ? 'neato' : 'dot' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.split('\n').slice(0, 3).join(' '));
  }
  return svg
    .replace(/font-family="Times,serif"/g, 'font-family="Archivo, ui-sans-serif, system-ui, sans-serif"')
    .replace(/font-family="times,serif"/g, 'font-family="Archivo, ui-sans-serif, system-ui, sans-serif"')
    // Graphviz draws an opaque white plate behind the graph. On the vellum sheet
    // that reads as a bright block around the drawing, so the plate takes the
    // sheet's own paper colour — the same one Mermaid paints.
    .replace(/fill="white" stroke="none"/g, `fill="${PAPER_BACKGROUND}" stroke="none"`);
}
