/**
 * Markdown outline to a Mermaid mind map.
 * Headings become levels; list items hang off the heading they follow.
 */

interface Node {
  text: string;
  depth: number;
}

function escapeLabel(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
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

/** Expand tabs to Markdown's four-column tab stops. */
function expandTabs(text: string): string {
  let output = '';
  let column = 0;
  for (const ch of text) {
    if (ch === '\t') {
      const width = 4 - (column % 4);
      output += ' '.repeat(width);
      column += width;
    } else {
      output += ch;
      column += 1;
    }
  }
  return output;
}

interface ListContext {
  markerIndent: number;
  contentIndent: number;
}

interface Fence {
  char: string;
  length: number;
  /** Containing list, or null for a top-level fence. */
  list: ListContext | null;
}

function fenceOpener(expanded: string, activeList: ListContext | null): Fence | null {
  const indent = expanded.match(/^ */)?.[0].length ?? 0;
  const rest = expanded.slice(indent);
  const list = rest.match(/^(?:[-*+]|\d+[.)])\s+/);
  let body = rest;
  let context: ListContext | null;

  if (list) {
    body = rest.slice(list[0].length);
    context = { markerIndent: indent, contentIndent: indent + list[0].length };
  } else if (activeList && indent > activeList.markerIndent) {
    context = activeList;
  } else if (indent <= 3) {
    context = null;
  } else {
    return null;
  }

  const marker = body.match(/^(`{3,}|~{3,})(.*)$/);
  if (!marker) return null;
  // A backtick opener's info string cannot contain a backtick (CommonMark);
  // otherwise `inline` spans would be mistaken for fences.
  if (marker[1][0] === '`' && marker[2].includes('`')) return null;
  return { char: marker[1][0], length: marker[1].length, list: context };
}

export function markdownToMermaid(source: string): string {
  const nodes: Node[] = [];
  let sawRoot = false;
  // Active heading ancestry: heading level and the depth it was drawn at.
  const headings: Array<{ level: number; depth: number }> = [];
  // Fenced code is not part of the outline; ignore everything between fences.
  let fence: Fence | null = null;
  // The list item that may contain following indented blocks.
  let activeList: ListContext | null = null;

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/\t/g, '  ');
    const expanded = expandTabs(rawLine);
    const indent = expanded.match(/^ */)?.[0].length ?? 0;

    if (fence) {
      const close = expanded.match(/^( *)(`{3,}|~{3,}) *$/);
      if (
        close &&
        close[2][0] === fence.char &&
        close[2].length >= fence.length &&
        (fence.list !== null || close[1].length <= 3)
      ) {
        fence = null;
        continue;
      }
      if (fence.list !== null && expanded.trim() !== '' && indent < fence.list.contentIndent) {
        // The list item ended before the fence closed.
        fence = null;
        activeList = null;
      } else {
        continue;
      }
    }

    const opener = fenceOpener(expanded, activeList);
    if (opener) {
      fence = opener;
      activeList = opener.list;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    const bullet = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (line.trim() && !bullet && activeList && indent <= activeList.markerIndent) {
      activeList = null;
    }
    if (heading) {
      const level = heading[1].length;
      const text = clean(heading[2]);
      if (!sawRoot) {
        nodes.push({ text, depth: 0 });
        sawRoot = true;
        headings.push({ level, depth: 0 });
      } else {
        while (headings.length > 1 && headings[headings.length - 1].level >= level) headings.pop();
        const parentDepth = headings[headings.length - 1]?.depth ?? 0;
        const depth = Math.min(parentDepth + 1, 6);
        nodes.push({ text, depth });
        headings.push({ level, depth });
      }
      continue;
    }
    if (bullet) {
      const bulletMarker = expanded.match(/^( *)(?:[-*+]|\d+[.)])( +)/);
      if (bulletMarker) {
        activeList = {
          markerIndent: bulletMarker[1].length,
          contentIndent: bulletMarker[0].length,
        };
      }
      if (!sawRoot) {
        nodes.push({ text: 'document', depth: 0 });
        sawRoot = true;
        headings.push({ level: 0, depth: 0 });
      }
      const bulletIndent = Math.floor((line.match(/^\s*/)?.[0].length ?? 0) / 2);
      const parentDepth = headings[headings.length - 1]?.depth ?? 0;
      const depth = Math.min(parentDepth + 1 + bulletIndent, 6);
      nodes.push({ text: clean(bullet[1]), depth });
    }
  }

  if (nodes.length === 0) {
    throw new Error('This document has no headings or list items to draw.');
  }
  if (nodes.length > 160) {
    nodes.length = 160;
  }

  const lines = ['mindmap', `  n0((${escapeLabel(nodes[0].text)}))`];
  for (const [index, node] of nodes.slice(1).entries()) {
    // An explicit id keeps a label such as "mindmap" from parsing as a new diagram.
    lines.push(`${'  '.repeat(node.depth + 1)}n${index + 1}[${escapeLabel(node.text)}]`);
  }
  return lines.join('\n');
}
