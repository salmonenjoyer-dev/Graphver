/**
 * Markdown outline to a Mermaid mind map.
 * Headings become levels; list items hang off the heading they follow.
 */

interface Node {
  text: string;
  depth: number;
}

function clean(text: string): string {
  const stripped = text
    .replace(/[*_`~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[()[\]{}"'<>=|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return 'untitled';
  return stripped.length > 58 ? `${stripped.slice(0, 57)}…` : stripped;
}

export function markdownToMermaid(source: string): string {
  const nodes: Node[] = [];
  let sawRoot = false;
  // A real heading root occupies depth 0; a synthetic document root sits above it.
  let levelOffset: number | null = null;
  let lastHeadingDepth = 0;

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/\t/g, '  ');
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const text = clean(heading[2]);
      if (!sawRoot) {
        nodes.push({ text, depth: 0 });
        sawRoot = true;
        levelOffset = level;
        lastHeadingDepth = 0;
      } else {
        if (levelOffset === null) levelOffset = level - 1;
        const relative = Math.max(1, level - levelOffset);
        const depth = Math.min(relative, lastHeadingDepth + 1, 6);
        nodes.push({ text, depth });
        lastHeadingDepth = depth;
      }
      continue;
    }
    const bullet = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      if (!sawRoot) {
        nodes.push({ text: 'document', depth: 0 });
        sawRoot = true;
        lastHeadingDepth = 0;
      }
      const indent = Math.floor((line.match(/^\s*/)?.[0].length ?? 0) / 2);
      const depth = Math.min(lastHeadingDepth + 1 + indent, 6);
      nodes.push({ text: clean(bullet[1]), depth });
    }
  }

  if (nodes.length === 0) {
    throw new Error('This document has no headings or list items to draw.');
  }
  if (nodes.length > 160) {
    nodes.length = 160;
  }

  const lines = ['mindmap', `  root((${nodes[0].text}))`];
  for (const node of nodes.slice(1)) {
    lines.push(`${'  '.repeat(node.depth + 1)}${node.text}`);
  }
  return lines.join('\n');
}
