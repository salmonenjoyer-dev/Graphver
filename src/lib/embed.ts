/**
 * Embed markup for the read-only share view. The iframe title is what names
 * Graphver and the drawing in the host page, and the referrer policy keeps the
 * embedding page's URL off the request.
 */

export interface EmbedOptions {
  /** The saved document name, when the diagram has one. */
  diagramName: string | null;
  formatLabel: string;
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildEmbedCode(url: string, options: EmbedOptions): string {
  const name = options.diagramName?.trim();
  const title = name ? `Graphver — ${name} (${options.formatLabel} drawing)` : `Graphver — ${options.formatLabel} drawing`;
  return [
    `<iframe src="${escapeAttribute(url)}"`,
    ` title="${escapeAttribute(title)}"`,
    ' style="width:100%;height:520px;border:0"',
    ' loading="lazy"',
    ' referrerpolicy="no-referrer"></iframe>',
  ].join('');
}
