import { FORMATS } from './formats';
import type { FormatId } from './types';

export interface SyntaxDoc {
  /** The official reference's own name, used as link text. */
  label: string;
  href: string;
}

const SYNTAX: Record<FormatId, SyntaxDoc> = {
  plantuml: { label: 'PlantUML language guide', href: 'https://plantuml.com/guide' },
  mermaid: { label: 'Mermaid syntax reference', href: 'https://mermaid.js.org/intro/syntax-reference.html' },
  graphviz: { label: 'Graphviz DOT language', href: 'https://graphviz.org/doc/info/lang.html' },
  json: { label: 'JSON specification', href: 'https://www.json.org/json-en.html' },
  yaml: { label: 'YAML 1.2.2 specification', href: 'https://yaml.org/spec/1.2.2/' },
  toml: { label: 'TOML specification', href: 'https://toml.io/en/' },
  xml: { label: 'XML 1.0 specification', href: 'https://www.w3.org/TR/xml/' },
  csv: { label: 'RFC 4180 (CSV)', href: 'https://www.rfc-editor.org/rfc/rfc4180.html' },
  sql: {
    label: 'PostgreSQL CREATE TABLE reference',
    href: 'https://www.postgresql.org/docs/current/sql-createtable.html',
  },
  dbml: { label: 'DBML syntax documentation', href: 'https://dbml.dbdiagram.io/docs/' },
  markdown: { label: 'CommonMark specification', href: 'https://spec.commonmark.org/' },
  code: { label: 'Java Language Specification', href: 'https://docs.oracle.com/javase/specs/jls/se23/html/jls-8.html' },
};

/**
 * The `code` format covers seven languages, so one link would misrepresent the
 * others. The editor knows which language is selected; this map follows it and
 * falls back to the Java reference only for the Java-shaped starter.
 */
const CODE_SYNTAX: Record<string, SyntaxDoc> = {
  java: { label: 'Java Language Specification', href: 'https://docs.oracle.com/javase/specs/jls/se23/html/jls-8.html' },
  typescript: { label: 'TypeScript class reference', href: 'https://www.typescriptlang.org/docs/handbook/2/classes.html' },
  python: { label: 'Python class tutorial', href: 'https://docs.python.org/3/tutorial/classes.html' },
  go: { label: 'Go type declarations', href: 'https://go.dev/ref/spec#Type_declarations' },
  rust: { label: 'Rust struct reference', href: 'https://doc.rust-lang.org/reference/items/structs.html' },
  csharp: { label: 'C# class reference', href: 'https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/classes' },
  kotlin: { label: 'Kotlin class reference', href: 'https://kotlinlang.org/docs/classes.html' },
};

/** The official syntax reference for the selected format and source language. */
export function syntaxDoc(format: FormatId, codeLanguage?: string): SyntaxDoc {
  if (format !== 'code') return SYNTAX[format];
  return (codeLanguage ? CODE_SYNTAX[codeLanguage] : undefined) ?? CODE_SYNTAX.java;
}

/**
 * Where the drawing is rendered, in plain words. A server-backed format says so
 * plainly and names the host; a derived format says that Mermaid drew a
 * conversion, never that the original notation was rendered natively.
 */
export function rendererDisclosure(format: FormatId, serverHost: string | null = null): string {
  const def = FORMATS[format];
  if (def.engine === 'plantuml') {
    return `Drawn by PlantUML at ${serverHost ?? 'the configured server'}; the source is sent to that server.`;
  }
  if (def.engine === 'graphviz') return 'Drawn in your browser by Graphviz compiled to WebAssembly.';
  if (def.engine === 'mermaid') return 'Drawn in your browser by Mermaid.';
  return 'Drawn in your browser by Mermaid, after Graphver converts the source.';
}

/**
 * What the converter actually reads for a derived format, and what it leaves
 * out. These are the readers' documented limits, not a claim of fidelity.
 */
const CONVERSION: Partial<Record<FormatId, string>> = {
  json:
    'Converted to a Mermaid key tree in your browser. Every key, value and list item becomes a branch; the original whitespace and quoting are not drawn.',
  yaml:
    'Converted to a Mermaid key tree in your browser. Keys, values and list items become branches; comments are not drawn.',
  toml:
    'Converted to a Mermaid key tree in your browser. Tables, keys and values become branches; comments are not drawn.',
  xml:
    'Converted to a Mermaid key tree in your browser. Elements, attributes and leaf text become branches; formatting and comments are not drawn.',
  csv:
    'Converted to a Mermaid table tree in your browser. The first row names the columns and each following row is a branch; at most 60 rows are drawn.',
  sql:
    'Read from CREATE TABLE statements in your browser. Tables, columns and REFERENCES relations are drawn; other statements are not.',
  dbml:
    'Read from Table blocks and Ref lines in your browser. Tables, columns and relations are drawn; enum declarations, notes and indexes are not.',
  markdown:
    'Read from headings and list items in your browser. Inline formatting is flattened to plain text; prose, tables and fenced code are not drawn.',
  code:
    'Read heuristically in your browser. Type declarations, fields and method signatures are sketched; method bodies and annotations are not, and no compiler checks the source.',
};

/** The conversion's honest limits, or null when the format is drawn as written. */
export function conversionDisclosure(format: FormatId): string | null {
  return CONVERSION[format] ?? null;
}

export interface DrawingNotice {
  kind: 'renderer' | 'conversion' | 'limit';
  text: string;
}

/**
 * Everything that belongs beside the drawing: who rendered it, what a derived
 * format actually converted, and any non-fatal note the render returned
 * (truncation, row limits). Notes keep their order and wording.
 */
export function drawingNotices(
  format: FormatId,
  { serverHost = null, notes = [] }: { serverHost?: string | null; notes?: string[] },
): DrawingNotice[] {
  const notices: DrawingNotice[] = [{ kind: 'renderer', text: rendererDisclosure(format, serverHost) }];
  const conversion = conversionDisclosure(format);
  if (conversion) notices.push({ kind: 'conversion', text: conversion });
  for (const note of notes) notices.push({ kind: 'limit', text: note });
  return notices;
}
