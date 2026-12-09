/**
 * Which parts of a drawing can be picked, and where they come from.
 *
 * Renderers emit different shapes — Mermaid flowcharts use `g.node`, sequence
 * diagrams only text, Graphviz keeps the DOT node name in a `<title>` — and the
 * sanitizer strips every `data-*` attribute, so identity has to be rebuilt from
 * ids and label text after each render. This module is the single place that
 * knows those rules, so the markup analysis and the live shadow-DOM tagging can
 * never disagree about a shape's key.
 *
 * Mapping a shape back to a line is best-effort by design. The studio renders
 * SVG out; it does not keep a parser. A shape gets a line only when a search is
 * unambiguous, and says so in the sheet when it is not. Guessing quietly would
 * move the reader's caret to a line that has nothing to do with the shape.
 */
import { FORMATS } from './formats';
import { positionsBlockRange } from './graphvizLayout';
import type { FormatId } from './types';

export type ShapeKind = 'node' | 'topic' | 'entity' | 'class' | 'actor' | 'message' | 'participant';

export interface PreviewShape {
  key: string;
  label: string;
  kind: ShapeKind;
  /** Search candidates, strongest first. The label is always one of them. */
  hints: string[];
}

export interface ShapeLine {
  line: number | null;
  text: string | null;
}

export interface PreviewShapeIndex {
  shapes: PreviewShape[];
  byKey: Map<string, PreviewShape>;
  lines: Map<string, ShapeLine>;
  /** Every shape that maps to a line, so a caret move can highlight it back. */
  lineKeys: Map<number, string[]>;
}

export interface TaggedShape {
  shape: PreviewShape;
  element: Element;
}

export const EMPTY_SHAPE_INDEX: PreviewShapeIndex = {
  shapes: [],
  byKey: new Map(),
  lines: new Map(),
  lineKeys: new Map(),
};

const GRAPHVER_PREFIX = /^graphver-\d+-/;
const DERIVED_TREE_IDS = /^n\d+$/;

export function normalizeLabel(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function directTitle(element: Element): string | null {
  for (const child of Array.from(element.children)) {
    if (child.tagName.toLowerCase() === 'title') {
      const text = normalizeLabel(child.textContent);
      if (text) return text;
    }
  }
  return null;
}

/** The first rendered text inside the shape, which is its name, not its contents. */
function firstText(element: Element): string {
  const text = element.querySelector('text');
  if (text) {
    const value = normalizeLabel(text.textContent);
    if (value) return value;
  }
  return normalizeLabel(element.textContent);
}

function svgOf(root: ParentNode): Element | null {
  const candidate = root as unknown as Element;
  if (candidate && candidate.nodeType === 1 && candidate.tagName?.toLowerCase() === 'svg') return candidate;
  const found = (root as ParentNode).querySelector?.('svg');
  return found ?? null;
}

interface WorkItem {
  element: Element;
  kind: ShapeKind;
}

/**
 * Pick the elements that read as a named thing rather than as wiring. Connector
 * lines are deliberately excluded: their source line is the least reliable of
 * all, and the sheet already shows them as affordances on hover.
 */
function selectWorkItems(svg: Element, format: FormatId): WorkItem[] {
  const rootClass = svg.getAttribute('class') ?? '';

  if (format === 'plantuml') {
    // PlantUML keeps no stable classes; a participant group is a <g> whose own
    // <title> names the lifeline. Skip wrapper groups that contain another one.
    const groups = Array.from(svg.querySelectorAll('g')).filter((group) => directTitle(group));
    const inner = groups.filter((group) => !groups.some((other) => other !== group && group.contains(other)));
    const items: WorkItem[] = inner.map((element) => ({ element, kind: 'participant' }));
    // Message labels are bare <text> outside the participant groups.
    for (const text of Array.from(svg.querySelectorAll('text'))) {
      const label = normalizeLabel(text.textContent);
      if (!label) continue;
      if (inner.some((group) => group.contains(text))) continue;
      items.push({ element: text, kind: 'message' });
    }
    return items;
  }

  if (format === 'graphviz') {
    return Array.from(svg.querySelectorAll('g.node')).map((element) => ({ element, kind: 'node' }));
  }

  // Mermaid diagrams are told apart by the root class it emits, or by the
  // sequence shapes, which carry no root class.
  if (rootClass.includes('erDiagram')) {
    return Array.from(svg.querySelectorAll('g.node')).map((element) => ({ element, kind: 'entity' }));
  }
  if (rootClass.includes('classDiagram')) {
    return Array.from(svg.querySelectorAll('g.node')).map((element) => ({ element, kind: 'class' }));
  }
  if (rootClass.includes('mindmapDiagram')) {
    return Array.from(svg.querySelectorAll('g.node')).map((element) => ({ element, kind: 'topic' }));
  }
  if (svg.querySelector('text.actor, text.messageText')) {
    const items: WorkItem[] = [];
    for (const element of Array.from(svg.querySelectorAll('text.actor'))) items.push({ element, kind: 'actor' });
    for (const element of Array.from(svg.querySelectorAll('text.messageText'))) items.push({ element, kind: 'message' });
    return items;
  }
  return Array.from(svg.querySelectorAll('g.node')).map((element) => ({ element, kind: 'node' }));
}

function sequenceActorName(element: Element): string | null {
  const group = element.closest('g[id^="root-"]');
  const box = group?.querySelector('rect.actor');
  return box ? normalizeLabel(box.getAttribute('name')) : null;
}

/** The id a renderer used for an element, without the per-render prefix. */
function strippedId(element: Element): string {
  return (element.getAttribute('id') ?? '').replace(GRAPHVER_PREFIX, '');
}

function idToken(element: Element, kind: ShapeKind, format: FormatId): string | null {
  const id = strippedId(element);
  if (!id) return null;
  if (kind === 'entity') {
    const match = /^entity-(.+?)-\d+$/.exec(id);
    return match?.[1] ?? null;
  }
  if (kind === 'class') {
    const match = /^classId-(.+?)-\d+$/.exec(id);
    return match?.[1] ?? null;
  }
  if (kind === 'node') {
    const match = /^flowchart-(.+?)-\d+$/.exec(id);
    const token = match?.[1] ?? null;
    // Derived tree formats render generated ids (n0, n1); they mean nothing to
    // the user's source, so they must not be searched for. A native Mermaid
    // document may legitimately declare `n1[Deploy]`.
    if (format !== 'mermaid' && token && DERIVED_TREE_IDS.test(token)) return null;
    return token;
  }
  return null;
}

function hintsFor(element: Element, kind: ShapeKind, label: string, format: FormatId): string[] {
  const hints: string[] = [];
  const push = (value: string | null | undefined) => {
    const clean = normalizeLabel(value);
    if (clean && !hints.includes(clean)) hints.push(clean);
  };

  if (kind === 'participant') push(directTitle(element));
  if (kind === 'actor') push(sequenceActorName(element));
  // Graphviz keeps the DOT node name in a <title>, not in the id (`node1`).
  if (format === 'graphviz') push(directTitle(element));
  push(idToken(element, kind, format));
  push(label);
  return hints;
}

function shapeKey(element: Element, kind: ShapeKind, index: number): string {
  const id = strippedId(element);
  return id || `${kind}-${index}`;
}

function collect(svg: Element, format: FormatId): TaggedShape[] {
  const items = selectWorkItems(svg, format);
  const used = new Set<string>();
  return items.map((item, index) => {
    const label = firstText(item.element) || directTitle(item.element) || '';
    const baseKey = shapeKey(item.element, item.kind, index);
    let key = baseKey;
    if (used.has(key)) {
      let suffix = 2;
      while (used.has(`${baseKey}~${suffix}`)) suffix += 1;
      key = `${baseKey}~${suffix}`;
    }
    used.add(key);
    return {
      element: item.element,
      shape: {
        key,
        label: label || `Shape ${index + 1}`,
        kind: item.kind,
        hints: hintsFor(item.element, item.kind, label, format),
      },
    };
  });
}

/** Shapes for a parsed SVG document, without touching the live page. */
export function collectShapes(root: ParentNode, format: FormatId): PreviewShape[] {
  const svg = svgOf(root);
  if (!svg) return [];
  return collect(svg, format).map((entry) => entry.shape);
}

/**
 * Tag the live shadow-DOM SVG so the frame can find a shape by key on click.
 * Runs on the same markup the analysis ran on, so the keys agree.
 */
export function tagShapes(root: ParentNode, format: FormatId): Map<string, Element> {
  const tagged = new Map<string, Element>();
  const svg = svgOf(root);
  if (!svg) return tagged;
  for (const { shape, element } of collect(svg, format)) {
    element.setAttribute('data-gv-key', shape.key);
    element.setAttribute('data-gv-selectable', 'true');
    tagged.set(shape.key, element);
  }
  return tagged;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(line: string, token: string): boolean {
  const pattern = new RegExp(`(^|[^A-Za-z0-9_])${escapeRegExp(token)}($|[^A-Za-z0-9_])`);
  return pattern.test(line);
}

type LineMatcher = (line: string, lowerLine: string) => boolean;

/**
 * How this renderer's own definition of a shape looks in the source. These hunt
 * for the line that *declares* the shape — `alphaNode[...]`, `CREATE TABLE`,
 * `class Cart`, `participant A` — before falling back to a plain mention.
 */
function definitionMatcher(kind: ShapeKind, format: FormatId, token: string): LineMatcher | null {
  const tokenPattern = escapeRegExp(token);
  if (kind === 'entity') {
    const pattern = new RegExp(`(create\\s+(table|view)|table)\\s+["'\`]?${tokenPattern}`, 'i');
    return (line) => pattern.test(line);
  }
  if (kind === 'class') {
    const pattern = new RegExp(`\\b(class|interface|enum|record|struct|object|trait)\\s+${tokenPattern}\\b`, 'i');
    return (line) => pattern.test(line);
  }
  if (kind === 'actor') {
    const pattern = new RegExp(`\\b(participant|actor)\\s+${tokenPattern}\\b`, 'i');
    return (line) => pattern.test(line);
  }
  if (kind === 'participant') {
    const pattern = new RegExp(
      `\\b(participant|actor|boundary|control|entity|database|collections|queue)\\b[^\\n]*\\b${tokenPattern}\\b`,
      'i',
    );
    return (line) => pattern.test(line);
  }
  if (kind === 'node') {
    if (format === 'mermaid') {
      // `alphaNode[Alpha node]`, `alphaNode>...]`, `alphaNode(...)`.
      const pattern = new RegExp(`(^|[^A-Za-z0-9_-])${tokenPattern}\\s*[\\[({>]`);
      return (line) => pattern.test(line);
    }
    if (format === 'graphviz') {
      // `alpha [label="Alpha node"]`
      const pattern = new RegExp(`^\\s*["']?${tokenPattern}["']?\\s*\\[`);
      return (line) => pattern.test(line);
    }
  }
  return null;
}

const LABEL_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'document',
  'for',
  'from',
  'in',
  'is',
  'item',
  'items',
  'node',
  'of',
  'on',
  'or',
  'root',
  'shape',
  'the',
  'to',
  'with',
]);

function labelWords(label: string): string[] {
  return label
    .split(/[^A-Za-z0-9_]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !LABEL_STOP_WORDS.has(word.toLowerCase()));
}

function firstUniqueLine(lines: string[], lowerLines: string[], matcher: LineMatcher): ShapeLine | null {
  let found = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (!matcher(lines[index], lowerLines[index])) continue;
    if (found >= 0) return null;
    found = index;
  }
  return found >= 0 ? { line: found + 1, text: lines[found] } : null;
}

function matchShape(shape: PreviewShape, lines: string[], lowerLines: string[], format: FormatId): ShapeLine {
  // 1. The renderer's own definition of this shape, searched for each strong hint.
  for (const hint of shape.hints) {
    const matcher = definitionMatcher(shape.kind, format, hint);
    if (!matcher) continue;
    const found = firstUniqueLine(lines, lowerLines, matcher);
    if (found) return found;
  }

  // 2. The visible label exactly as drawn.
  if (shape.label) {
    const needle = shape.label.toLowerCase();
    const found = firstUniqueLine(lines, lowerLines, (_line, lowerLine) => lowerLine.includes(needle));
    if (found) return found;
  }

  // 3. An identifier that only appears once.
  for (const hint of shape.hints) {
    if (hint === shape.label) continue;
    if (hint.length < 2) continue;
    const found = firstUniqueLine(lines, lowerLines, (_line, lowerLine) => hasWord(lowerLine, hint.toLowerCase()));
    if (found) return found;
  }

  // 4. Last resort for generated labels ("service: billing"): the label's words
  // must agree on one line. A word that points at several lines is evidence
  // against, not evidence to be discarded — otherwise another word could win by
  // accident and navigate to an unrelated part of the document.
  const words = labelWords(shape.label);
  let agreed: Set<number> | null = null;
  for (const word of words) {
    const hits: Set<number> = new Set();
    for (let index = 0; index < lines.length; index += 1) {
      if (hasWord(lowerLines[index], word.toLowerCase())) hits.add(index + 1);
    }
    if (hits.size === 0) continue;
    const narrowed: Set<number> =
      agreed === null ? hits : new Set(Array.from(agreed).filter((candidate) => hits.has(candidate)));
    agreed = narrowed;
    if (agreed.size === 0) break;
  }
  if (agreed !== null && agreed.size === 1) {
    const [line] = agreed;
    return { line, text: lines[line - 1] };
  }
  return { line: null, text: null };
}

/**
 * The source's lines with the studio's own positions block blanked out.
 *
 * An arranged Graphviz drawing repeats every node's id in that block, so a node
 * called `customer` would otherwise appear twice and the line search would call
 * its own source ambiguous. Only a real generated block counts, found by the
 * same lexical scan that writes it, so a label or a comment that quotes the
 * markers is not hidden. The lines stay in place — masked, not removed — so the
 * reported line numbers stay the editor's.
 */
function lineIndexAt(source: string, offset: number): number {
  let line = 0;
  for (let index = 0; index < offset && index < source.length; index += 1) {
    if (source[index] === '\n') line += 1;
  }
  return line;
}

function searchableLines(source: string, format: FormatId): string[] {
  const lines = source.split(/\r?\n/);
  if (format !== 'graphviz') return lines;
  const span = positionsBlockRange(source);
  if (!span) return lines;
  const first = lineIndexAt(source, span.from);
  const last = lineIndexAt(source, span.to);
  for (let index = first; index <= last && index < lines.length; index += 1) lines[index] = '';
  return lines;
}

export function shapeLine(shape: PreviewShape, source: string, format: FormatId): ShapeLine {
  if (!source) return { line: null, text: null };
  const lines = searchableLines(source, format);
  return matchShape(shape, lines, lines.map((line) => line.toLowerCase()), format);
}

/** Attach a source line to every shape, and build the caret-to-shape index. */
export function indexShapes(shapes: PreviewShape[], source: string, format: FormatId): PreviewShapeIndex {
  if (shapes.length === 0 || !source) return { ...EMPTY_SHAPE_INDEX, shapes, byKey: mapByKey(shapes) };
  const lines = searchableLines(source, format);
  const lowerLines = lines.map((line) => line.toLowerCase());
  const map = mapByKey(shapes);
  const shapeLines = new Map<string, ShapeLine>();
  const lineKeys = new Map<number, string[]>();
  for (const shape of shapes) {
    const found = matchShape(shape, lines, lowerLines, format);
    shapeLines.set(shape.key, found);
    if (found.line === null) continue;
    const existing = lineKeys.get(found.line) ?? [];
    existing.push(shape.key);
    lineKeys.set(found.line, existing);
  }
  return { shapes, byKey: map, lines: shapeLines, lineKeys };
}

function mapByKey(shapes: PreviewShape[]): Map<string, PreviewShape> {
  const map = new Map<string, PreviewShape>();
  for (const shape of shapes) map.set(shape.key, shape);
  return map;
}

/** The noun used in announcements and the sheet note. */
export function shapeNoun(kind: ShapeKind): string {
  switch (kind) {
    case 'entity':
      return 'Table';
    case 'class':
      return 'Class';
    case 'topic':
      return 'Topic';
    case 'actor':
      return 'Actor';
    case 'message':
      return 'Message';
    case 'participant':
      return 'Lifeline';
    default:
      return 'Node';
  }
}

export function selectedCopy(shape: PreviewShape, line: number | null): string {
  const noun = shapeNoun(shape.kind);
  return line === null ? `${noun} “${shape.label}” — no exact source line.` : `${noun} “${shape.label}” — line ${line}.`;
}

export function noLineCopy(shape: PreviewShape): string {
  return `No exact source line — selected ${shapeNoun(shape.kind).toLowerCase()} “${shape.label}”.`;
}

/** A format whose drawing is generated from the source, not drawn from it. */
export function isDerivedFormat(format: FormatId): boolean {
  return Boolean(FORMATS[format]?.engine === 'derived');
}
