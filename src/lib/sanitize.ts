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
  // The SVG profile does not carry the HTML allowlist's `role`, and both the
  // renderers and Graphver's injected <title>/<desc> rely on it.
  ADD_ATTR: ['role'],
};

export function sanitizeSvg(svg: string): string {
  if (!svg.includes('<svg')) return '';
  const clean = DOMPurify.sanitize(svg, SANITIZE_CONFIG);
  // DOMPurify may serialize NBSP as an HTML entity, which is not defined in XML.
  // Re-serialize as XML so the result can be inserted into the shadow root and
  // exported as a valid SVG.
  const xmlReady = clean.replace(/&nbsp;/gi, '\u00a0');
  const doc = new DOMParser().parseFromString(xmlReady, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName === 'parsererror') return xmlReady;
  return new XMLSerializer().serializeToString(root);
}
