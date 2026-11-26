export type FormatId =
  | 'plantuml'
  | 'mermaid'
  | 'graphviz'
  | 'json'
  | 'yaml'
  | 'toml'
  | 'xml'
  | 'csv'
  | 'sql'
  | 'dbml'
  | 'markdown'
  | 'code';

export type FormatGroup = 'Diagrams' | 'Data' | 'Schemas' | 'Prose' | 'Code';

export type Engine = 'mermaid' | 'graphviz' | 'plantuml' | 'derived';

export type DerivedKind = 'tree' | 'erd' | 'mindmap' | 'class';

export interface Example {
  title: string;
  blurb: string;
  source: string;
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

export interface RenderedDiagram {
  svg: string;
  nodes: number;
  edges: number;
  engine: 'local' | 'server';
  ms: number;
  /** Non-fatal notes, e.g. "tree truncated at 180 nodes". */
  notes: string[];
}

export interface SavedDoc {
  id: string;
  name: string;
  format: FormatId;
  code: string;
  updatedAt: number;
}

export interface ShareState {
  v: 1;
  f: FormatId;
  c: string;
}
