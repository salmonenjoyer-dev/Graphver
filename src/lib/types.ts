export const FORMAT_IDS = [
  'plantuml',
  'mermaid',
  'graphviz',
  'json',
  'yaml',
  'toml',
  'xml',
  'csv',
  'sql',
  'dbml',
  'markdown',
  'code',
] as const;

export type FormatId = (typeof FORMAT_IDS)[number];

export function isFormatId(value: unknown): value is FormatId {
  return typeof value === 'string' && (FORMAT_IDS as readonly string[]).includes(value);
}

export type FormatGroup = 'Diagrams' | 'Data' | 'Schemas' | 'Code';

export type Engine = 'mermaid' | 'graphviz' | 'plantuml' | 'derived';

export type DerivedKind = 'tree' | 'erd' | 'mindmap' | 'class';

export interface Example {
  title: string;
  blurb: string;
  source: string;
  /** Source language for `code` examples. */
  language?: string;
}

export interface FormatDef {
  id: FormatId;
  label: string;
  group: FormatGroup;
  /** One sentence: what the input is and what the drawing shows. */
  hint: string;
  extensions: string[];
  /** Monaco language id used for highlighting. */
  monaco: string;
  engine: Engine;
  derived?: DerivedKind;
  /** Secondary language for the "code" format. */
  codeLanguage?: string;
  starter: string;
  examples: Example[];
}

export interface DiagramAccessibility {
  /** Short text alternative announced for the drawing. */
  name: string;
  /** Long text alternative shown beside the drawing. */
  description: string;
  nameSource: 'author' | 'generated';
  descriptionSource: 'author' | 'generated';
}

export interface RenderedDiagram {
  svg: string;
  nodes: number;
  edges: number;
  engine: 'local' | 'server';
  ms: number;
  /** Non-fatal notes, e.g. "tree truncated at 180 nodes". */
  notes: string[];
  /** Exact source that produced this drawing; the disclosure shows this, not a newer draft. */
  source: string;
  /** Short and long text alternatives that travel with the SVG. */
  accessibility: DiagramAccessibility;
}

export interface SavedDoc {
  id: string;
  name: string;
  format: FormatId;
  code: string;
  codeLanguage?: string;
  updatedAt: number;
}

export interface ShareState {
  v: 1;
  f: FormatId;
  c: string;
  /** The document title, when the drawing had one. */
  n?: string;
  /** Source language for `code` documents. */
  l?: string;
}
