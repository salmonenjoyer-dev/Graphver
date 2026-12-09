/**
 * Where a dragged Graphviz node lives in the source.
 *
 * `dot` computes a layout and ignores coordinates; `neato` honours `pos`, and a
 * node with `pin=true` stays exactly where it is put. So arranging a drawing is
 * a source edit: the studio appends a block of pinned positions and renders it
 * with neato from then on. The block is delimited by comments, replaced whole
 * on the next drag, and deleted by hand to hand layout back to Graphviz.
 *
 * `inputscale=72` keeps the numbers in points. Without it neato would read the
 * same numbers as inches and scatter the drawing across tens of thousands of
 * units. Positions are relative, so a global offset changes nothing: neato
 * normalises the graph to its own bounding box.
 */

export interface NodePosition {
  id: string;
  x: number;
  y: number;
}

export interface SourceEdit {
  from: number;
  to: number;
  text: string;
}

export interface PositionedSource {
  source: string;
  edit: SourceEdit;
}

const BEGIN = 'graphver:positions begin';
const END = 'graphver:positions end';
const BEGIN_LINE = `// ${BEGIN}`;
const END_LINE = `// ${END}`;
/** DOT reads these case-insensitively, so they must be quoted as node names. */
const DOT_KEYWORDS = new Set(['strict', 'graph', 'digraph', 'node', 'edge', 'subgraph']);

/** Whether a whole source line is one of the studio's own block markers. */
export function positionsMarker(line: string): 'begin' | 'end' | null {
  const text = line.trim();
  if (text === BEGIN_LINE) return 'begin';
  if (text === END_LINE) return 'end';
  return null;
}

export function hasPositions(source: string): boolean {
  return source.split(/\r?\n/).some((line) => positionsMarker(line) === 'begin');
}

/** A DOT identifier, quoted only when Graphviz would read it as anything else. */
export function dotIdentifier(name: string): string {
  const bare = /^[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*$/.test(name);
  const numeral = /^-?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)$/.test(name);
  if ((bare || numeral) && !DOT_KEYWORDS.has(name.toLowerCase())) return name;
  // Only the double quote needs escaping in a DOT id; a backslash is literal,
  // so doubling it would pin a node with a different name.
  return `"${name.replace(/"/g, '\\"')}"`;
}

function coordinate(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : '0.0';
}

/** The whole tail block, already indented for where it will be inserted. */
export function positionsBlock(positions: readonly NodePosition[], indent = ''): string {
  const lines = [
    `${indent}// ${BEGIN}`,
    `${indent}// Dragging a shape writes its place here. Delete this block to let`,
    `${indent}// Graphviz lay the drawing out again.`,
    `${indent}graph [inputscale=72];`,
  ];
  for (const position of [...positions].sort((a, b) => a.id.localeCompare(b.id))) {
    const id = dotIdentifier(position.id);
    lines.push(`${indent}${id} [pos="${coordinate(position.x)},${coordinate(position.y)}!", pin=true];`);
  }
  lines.push(`${indent}// ${END}`);
  return lines.join('\n');
}

/**
 * The index of the graph's closing brace, skipping braces inside quoted ids,
 * HTML labels and comments. Returns `null` when the source has no closing brace
 * (a broken draft has nowhere to put the block, and pretending otherwise would
 * corrupt it).
 */
export function lastGraphBrace(source: string): number | null {
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;
  let htmlDepth = 0;
  let last = -1;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (inLineComment) {
      if (char === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    // An HTML string is a label body, not DOT: `//`, `#` and braces inside it
    // are text. Track nested tags so the outer closing `>` is the one that
    // returns to DOT.
    if (htmlDepth > 0) {
      if (char === '<') htmlDepth += 1;
      else if (char === '>') htmlDepth -= 1;
      continue;
    }
    if (char === '<') {
      htmlDepth = 1;
      continue;
    }
    if (char === '/' && next === '/') {
      inLineComment = true;
      index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      index += 1;
      continue;
    }
    // DOT's own line comments only count at the start of a line, so a colour
    // value like #1A2B3C is never mistaken for one.
    if (char === '#' && (index === 0 || source[index - 1] === '\n')) {
      inLineComment = true;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '}') last = index;
  }
  return last >= 0 ? last : null;
}

/** The character range of an existing generated block, if the source has one. */
function positionsSpan(source: string): { from: number; to: number } | null {
  let from = -1;
  let offset = 0;
  for (const line of source.split('\n')) {
    if (from < 0) {
      if (positionsMarker(line) === 'begin') from = offset;
    } else if (positionsMarker(line) === 'end') {
      return { from, to: offset + line.length };
    }
    offset += line.length + 1;
  }
  return null;
}

/**
 * Rewrite `source` so each node carries its place. An existing block is
 * replaced in place; otherwise the block is inserted before the graph's closing
 * brace. The returned edit lets a live editor apply just the changed range and
 * keep the caret where the reader left it.
 */
export function writePositions(source: string, positions: readonly NodePosition[]): PositionedSource | null {
  if (positions.length === 0) return null;

  const span = positionsSpan(source);
  if (span) {
    const indent = /^[ \t]*/.exec(source.slice(span.from))?.[0] ?? '';
    const text = positionsBlock(positions, indent);
    return {
      source: source.slice(0, span.from) + text + source.slice(span.to),
      edit: { from: span.from, to: span.to, text },
    };
  }

  const brace = lastGraphBrace(source);
  if (brace === null) return null;
  const lineStart = source.lastIndexOf('\n', brace - 1) + 1;
  const beforeBrace = source.slice(lineStart, brace);
  const soleIndent = /^[ \t]*$/.test(beforeBrace) ? beforeBrace : null;

  if (soleIndent !== null) {
    // The brace keeps its own line; the block sits above it, one level in.
    const text = `${positionsBlock(positions, `${soleIndent}  `)}\n`;
    return {
      source: source.slice(0, lineStart) + text + source.slice(lineStart),
      edit: { from: lineStart, to: lineStart, text },
    };
  }

  // A one-line graph: break the line, then put the brace back on its own.
  const text = `\n${positionsBlock(positions, '  ')}\n`;
  return {
    source: source.slice(0, brace) + text + source.slice(brace),
    edit: { from: brace, to: brace, text },
  };
}

export interface NodeSpot {
  /** The DOT node name, as the renderer's `<title>` reports it. */
  id: string;
  /** The key the preview tagged the shape with, so a drag can tell which is which. */
  key: string;
  element: Element;
  /** Centre in Graphviz coordinates (y grows upwards). */
  x: number;
  y: number;
}

/**
 * Read every node's centre out of the live drawing, in the graph's own
 * coordinates. Positions are taken from the geometry, so they agree with what
 * the reader sees rather than with whatever the source happens to say.
 */
export function readNodeSpots(root: ParentNode): NodeSpot[] {
  const svg = root.querySelector?.('svg') ?? null;
  if (!svg) return [];
  const graph = (svg.querySelector('g.graph') ?? svg) as SVGGraphicsElement;
  const graphMatrix = typeof graph.getCTM === 'function' ? graph.getCTM() : null;
  const inverse = graphMatrix ? graphMatrix.inverse() : null;
  const spots: NodeSpot[] = [];

  for (const element of Array.from(svg.querySelectorAll('g.node'))) {
    const key = element.getAttribute('data-gv-key');
    if (!key) continue;
    const titleElement = Array.from(element.children).find((child) => child.tagName.toLowerCase() === 'title');
    // Read the name verbatim: a quoted DOT id may lead or trail with spaces,
    // and trimming would pin a differently named node.
    const title = titleElement?.textContent;
    if (!title) continue;
    const graphics = element as unknown as SVGGraphicsElement;
    if (typeof graphics.getBBox !== 'function') continue;
    const box = graphics.getBBox();
    if (!box || !(box.width > 0) || !(box.height > 0)) continue;

    let x = box.x + box.width / 2;
    let y = box.y + box.height / 2;
    const elementMatrix = typeof graphics.getCTM === 'function' ? graphics.getCTM() : null;
    if (inverse && elementMatrix) {
      const matrix = inverse.multiply(elementMatrix);
      const mapped = {
        x: matrix.a * x + matrix.c * y + matrix.e,
        y: matrix.b * x + matrix.d * y + matrix.f,
      };
      x = mapped.x;
      y = mapped.y;
    }
    // Graphviz's SVG local axes grow downwards; `pos` grows upwards.
    spots.push({ id: title, key, element, x, y: -y });
  }
  return spots;
}
