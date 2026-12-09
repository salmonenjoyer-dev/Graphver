/**
 * Mermaid's flowchart arrowheads are small solid triangles. At the sheet's
 * normal zoom they read as heavy dots at the end of a hairline, and at high zoom
 * the blur the camera used to have made them worse. This turns them into larger
 * open chevrons, the way a technical pen draws an arrow, and rounds the corners
 * where connectors meet.
 *
 * It runs on the rendered SVG string, before sanitizing, so the preview, the
 * export and the clipboard all carry the same drawing. Only flowcharts are
 * touched: ER crow's feet, class-diagram triangles and sequence heads are
 * different marks with their own meaning, and keep their renderer's form.
 */
export function tidyFlowchartArrows(svg: string): string {
  const rootTag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
  if (!/\bclass="[^"]*\bflowchart\b[^"]*"/.test(rootTag)) return svg;

  const id = /\bid="([^"]+)"/.exec(rootTag)?.[1] ?? '';
  let styled = svg.replace(/<marker\b[^>]*>[\s\S]*?<\/marker>/gi, (block) => {
    const markerId = /\bid="([^"]+)"/.exec(block)?.[1] ?? '';
    if (!/-(?:pointEnd|pointStart)$/.test(markerId)) return block;
    const isEnd = markerId.endsWith('-pointEnd');
    const triangle = isEnd ? 'M 0 0 L 10 5 L 0 10 z' : 'M 0 5 L 10 10 L 10 0 z';
    if (!block.includes(triangle)) return block;

    const chevron = isEnd ? 'M 1.2 1 L 9.4 5 L 1.2 9' : 'M 8.8 1 L 0.6 5 L 8.8 9';
    const replacement =
      `<path d="${chevron}" class="arrowMarkerPath" ` +
      'style="fill: none; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round;"></path>';
    return block
      .replace(/\bmarkerWidth="[\d.]+"/, 'markerWidth="11"')
      .replace(/\bmarkerHeight="[\d.]+"/, 'markerHeight="11"')
      .replace(new RegExp(`<path\\b[^>]*\\bd="${triangle}"[^>]*>(?:</path>)?`), replacement);
  });

  if (id) {
    // Scoped exactly like Mermaid's own rules, and later in the same sheet, so
    // the joins win without a specificity fight.
    styled = styled.replace(
      '</style>',
      `\n#${id} .flowchart-link, #${id} .edgePaths .path { stroke-linecap: round; stroke-linejoin: round; }\n</style>`,
    );
  }
  return styled;
}
