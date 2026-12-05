import { FORMATS } from './formats';
import type { DiagramAccessibility, FormatId } from './types';

export type { DiagramAccessibility } from './types';

/** Collapse authored whitespace so the name is one clean announcement. */
function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * A drawing's short text alternative. The document title and the format are
 * both present so a screen-reader user hears what the image is and which
 * notation produced it, even before opening the long description.
 */
export function accessibleName(docName: string | null | undefined, format: FormatId): string {
  const title = clean(docName);
  const label = FORMATS[format].label;
  return title ? `${title} — ${label} drawing` : `Untitled ${label} drawing`;
}

export interface MermaidAccessibility {
  title: string | null;
  description: string | null;
}

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function unquote(value: string): string {
  const trimmed = value.trim();
  const quote = trimmed[0];
  if (trimmed.length >= 2 && (quote === '"' || quote === "'") && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function readKey(lines: string[], key: 'accTitle' | 'accDescr'): string | null {
  const pattern = new RegExp(`^\\s*${key}\\s*:\\s*(.*)$`);
  for (const line of lines) {
    const match = line.match(pattern);
    if (match) {
      const value = clean(unquote(match[1]));
      if (value) return value;
    }
  }
  return null;
}

/** `accDescr { ... }` spans lines; mermaid folds them into one description. */
function readDescriptionBlock(lines: string[]): string | null {
  const start = lines.findIndex((line) => /^\s*accDescr\s*\{\s*$/.test(line));
  if (start === -1) return null;
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*\}\s*$/.test(line)) break;
    collected.push(line.trim());
  }
  const value = clean(collected.join(' '));
  return value || null;
}

/**
 * Read the author's accessibility fields. Mermaid 12 honours this metadata when
 * it appears as a diagram directive but silently drops the documented YAML
 * frontmatter form, so Graphver reads both and re-attaches what the renderer
 * missed. Values are text, never markup.
 */
export function mermaidAccessibility(source: string): MermaidAccessibility {
  const frontmatter = source.match(FRONTMATTER);
  const frontLines = frontmatter ? frontmatter[1].split(/\r?\n/) : [];
  const body = (frontmatter ? source.slice(frontmatter[0].length) : source).split(/\r?\n/);

  return {
    title: readKey(frontLines, 'accTitle') ?? readKey(body, 'accTitle'),
    description:
      readKey(frontLines, 'accDescr') ?? readKey(body, 'accDescr') ?? readDescriptionBlock(body),
  };
}

export interface DescribeDiagramOptions {
  docName: string | null | undefined;
  format: FormatId;
  source: string;
  nodes: number;
  edges: number;
}

function rootOf(svg: string): Element | null {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName === 'parsererror') return null;
  return root;
}

function directChild(root: Element, tag: 'title' | 'desc'): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.tagName.toLowerCase() === tag) return child;
  }
  return null;
}

/**
 * Only a root-level <title>/<desc> names the whole drawing. Graphviz puts
 * <title> elements inside node groups as tooltips; those must not be mistaken
 * for the image's accessible name.
 */
function directText(root: Element | null, tag: 'title' | 'desc'): string | null {
  if (!root) return null;
  const child = directChild(root, tag);
  const value = child ? clean(child.textContent) : '';
  return value || null;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Honest structural counts, never an invented reading of the content. */
function contentSummary(format: FormatId, nodes: number, edges: number): string | null {
  if (nodes === 0 && edges === 0) return null;
  const derived = FORMATS[format].derived;
  if (derived === 'erd') {
    return [nodes > 0 ? plural(nodes, 'table', 'tables') : '', edges > 0 ? plural(edges, 'relation', 'relations') : '']
      .filter(Boolean)
      .join(' and ');
  }
  if (derived === 'class') {
    return [nodes > 0 ? plural(nodes, 'class', 'classes') : '', edges > 0 ? plural(edges, 'relation', 'relations') : '']
      .filter(Boolean)
      .join(' and ');
  }
  if (derived === 'tree') return nodes > 0 ? plural(nodes, 'node', 'nodes') : null;
  if (derived === 'mindmap') return nodes > 0 ? plural(nodes, 'topic', 'topics') : null;
  return [nodes > 0 ? plural(nodes, 'shape', 'shapes') : '', edges > 0 ? plural(edges, 'link', 'links') : '']
    .filter(Boolean)
    .join(' and ');
}

function generatedDescription(options: DescribeDiagramOptions): string {
  const title = clean(options.docName);
  const label = FORMATS[options.format].label;
  const subject = title ? `A ${label} drawing titled "${title}"` : `An untitled ${label} drawing`;
  const contents = contentSummary(options.format, options.nodes, options.edges);
  return `${subject}${contents ? ` with ${contents}` : ''}.`;
}

/**
 * Give a drawing a short name and a long description. Author-provided metadata
 * wins: it is either already in the renderer's root <title>/<desc> or, for
 * Mermaid's YAML frontmatter, read from the source because mermaid 12 drops it.
 * Graphver only fills the gaps, so author content is never overwritten.
 */
export function describeDiagram(rawSvg: string, options: DescribeDiagramOptions): DiagramAccessibility {
  const root = rootOf(rawSvg);
  const renderedTitle = directText(root, 'title');
  const renderedDescription = directText(root, 'desc');
  const authored = options.format === 'mermaid' ? mermaidAccessibility(options.source) : { title: null, description: null };

  const authorName = renderedTitle ?? authored.title;
  const authorDescription = renderedDescription ?? authored.description;

  return {
    name: authorName ?? accessibleName(options.docName, options.format),
    description: authorDescription ?? generatedDescription(options),
    nameSource: authorName ? 'author' : 'generated',
    descriptionSource: authorDescription ? 'author' : 'generated',
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function ensureAccessibleElement(
  doc: Document,
  root: Element,
  tag: 'title' | 'desc',
  value: string,
  id: string,
): Element {
  let element = directChild(root, tag);
  if (!element) {
    element = doc.createElementNS(SVG_NS, tag);
    const anchor = tag === 'desc' ? directChild(root, 'title') : null;
    root.insertBefore(element, anchor ? anchor.nextSibling : root.firstChild);
  }
  if (!clean(element.textContent)) element.textContent = value;
  if (!element.getAttribute('id')?.trim()) element.setAttribute('id', id);
  return element;
}

/**
 * Attach the name and description to the SVG itself so the drawing keeps them
 * when it is moved into the preview's shadow root or exported as a file. The
 * title/desc are written as text, so authored markup cannot break out of them.
 */
export function applyDiagramAccessibility(svg: string, accessibility: DiagramAccessibility): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName === 'parsererror') return svg;

  const title = ensureAccessibleElement(doc, root, 'title', accessibility.name, 'graphver-title');
  const desc = ensureAccessibleElement(doc, root, 'desc', accessibility.description, 'graphver-desc');

  if (!root.getAttribute('role')) root.setAttribute('role', 'img');
  const titleId = title.getAttribute('id');
  const descId = desc.getAttribute('id');
  if (!root.getAttribute('aria-labelledby') && titleId) root.setAttribute('aria-labelledby', titleId);
  if (!root.getAttribute('aria-describedby') && descId) root.setAttribute('aria-describedby', descId);

  return new XMLSerializer().serializeToString(root);
}
