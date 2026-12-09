/**
 * The sheet's paper, shared by the renderers that paint their own background.
 * Mermaid fills its drawing with it; Graphviz emits a white polygon behind the
 * graph, which would otherwise show as a bright block on the vellum.
 */
export const PAPER_BACKGROUND = '#FAFAF4';
