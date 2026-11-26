import { instance } from '@viz-js/viz';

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
    svg = viz.renderString(source, { format: 'svg', engine: 'dot' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.split('\n').slice(0, 3).join(' '));
  }
  return svg
    .replace(/font-family="Times,serif"/g, 'font-family="Instrument Sans, ui-sans-serif, system-ui, sans-serif"')
    .replace(/font-family="times,serif"/g, 'font-family="Instrument Sans, ui-sans-serif, system-ui, sans-serif"');
}
