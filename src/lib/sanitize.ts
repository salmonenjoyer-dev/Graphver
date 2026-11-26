import DOMPurify, { type Config } from 'dompurify';

/**
 * Renderer output is third-party markup: PlantUML comes from a remote service,
 * and Graphviz/Mermaid documents can carry links from the source. Sanitize with
 * an SVG-aware allowlist before the markup is inserted into the page or saved
 * as a standalone SVG. A regex filter cannot do this safely.
 */
const SANITIZE_CONFIG: Config = {
  USE_PROFILES: { svg: true, svgFilters: true },
  FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
  FORBID_ATTR: ['formaction'],
  ALLOW_DATA_ATTR: false,
};

export function sanitizeSvg(svg: string): string {
  if (!svg.includes('<svg')) return '';
  return DOMPurify.sanitize(svg, SANITIZE_CONFIG);
}
