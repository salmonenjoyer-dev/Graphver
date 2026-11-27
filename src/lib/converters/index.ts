import { loadAll as loadAllYaml } from 'js-yaml';
import { parse as parseToml } from 'smol-toml';
import type { FormatId } from '../types';
import { clip, createNodeBudget, valueToTree, treeToMermaid, type TreeNode } from '../tree';
import { sqlToTables, dbmlToTables, tablesToMermaid } from './erd';
import { markdownToMermaid } from './mindmap';
import { codeToMermaid } from './code';

const MAX_ROWS = 60;

function describeError(prefix: string, error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`${prefix}: ${message.split('\n')[0]}`);
}

function countDelimiter(line: string, delimiter: string): number {
  let count = 0;
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') i += 1;
      else quoted = !quoted;
    } else if (!quoted && ch === delimiter) {
      count += 1;
    }
  }
  return count;
}

/** The first CSV record, which may span newlines inside quoted fields. */
function csvHeaderRecord(text: string): string {
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') i += 1;
      else quoted = !quoted;
    } else if (!quoted && (ch === '\n' || ch === '\r')) {
      return text.slice(0, i);
    }
  }
  return text;
}

export function parseCsv(text: string, forced?: string): string[][] {
  const firstLine = csvHeaderRecord(text);
  const delimiter =
    forced ??
    ([',', ';', '\t', '|'] as const)
      .map((d) => ({ d, count: countDelimiter(firstLine, d) }))
      .sort((a, b) => b.count - a.count)[0]?.d ??
    ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function csvToTree(text: string, notes: string[]): TreeNode {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new Error('CSV: the document is empty.');
  const header = rows[0].map((cell, index) => clip(cell.trim() || `column ${index + 1}`));
  const body = rows.slice(1, MAX_ROWS + 1);
  const dropped = Math.max(0, rows.length - 1 - body.length);
  if (dropped > 0) notes.push(`Showing the first ${body.length} of ${rows.length - 1} rows.`);

  const budget = createNodeBudget(notes);
  const children: TreeNode[] = [];
  for (const [index, row] of body.entries()) {
    if (!budget()) break;
    const cells: TreeNode[] = [];
    for (const [cellIndex, cell] of row.slice(1).entries()) {
      if (!budget()) break;
      const label = `${header[cellIndex + 1] ?? `column ${cellIndex + 2}`}: ${cell.trim() || '""'}`;
      cells.push({ label: clip(label), children: [] });
    }
    children.push({ label: clip(row[0]?.trim() || `row ${index + 1}`), children: cells });
  }

  return { label: `rows (${body.length}${dropped > 0 ? ` of ${rows.length - 1}` : ''})`, children };
}

function xmlToTree(text: string, notes: string[]): TreeNode {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  const failure = doc.querySelector('parsererror');
  if (failure) throw new Error(`XML: ${(failure.textContent ?? 'not well-formed').trim().split('\n')[0]}`);

  const budget = createNodeBudget(notes);
  const walk = (element: Element): TreeNode | null => {
    if (!budget()) return null;
    const attributes = Array.from(element.attributes)
      .map((attr) => `${attr.name}=${attr.value}`)
      .join(' ');
    const children = Array.from(element.children)
      .map(walk)
      .filter((child): child is TreeNode => child !== null);
    const textContent = (element.textContent ?? '').trim();
    const base = attributes ? `${element.tagName} ${attributes}` : element.tagName;
    const label = children.length === 0 && textContent ? `${base}: ${textContent.slice(0, 40)}` : base;
    return { label: clip(label), children };
  };

  const root = walk(doc.documentElement);
  if (!root) throw new Error('XML: the document is empty.');
  return root;
}

/** Convert a non-diagram document into Mermaid source. */
export function deriveMermaid(format: FormatId, source: string, notes: string[], codeLanguage?: string): string {
  switch (format) {
    case 'json': {
      let value: unknown;
      try {
        value = JSON.parse(source);
      } catch (error) {
        throw describeError('JSON', error);
      }
      return treeToMermaid(valueToTree(value, 'document', notes));
    }
    case 'yaml': {
      let documents: unknown[];
      try {
        documents = loadAllYaml(source);
      } catch (error) {
        throw describeError('YAML', error);
      }
      if (documents.length === 0) throw new Error('YAML: the document is empty.');
      if (documents.length === 1) return treeToMermaid(valueToTree(documents[0], 'document', notes));
      return treeToMermaid(valueToTree(documents, 'documents', notes));
    }
    case 'toml': {
      let value: unknown;
      try {
        value = parseToml(source);
      } catch (error) {
        throw describeError('TOML', error);
      }
      return treeToMermaid(valueToTree(value, 'document', notes));
    }
    case 'xml':
      return treeToMermaid(xmlToTree(source, notes));
    case 'csv':
      return treeToMermaid(csvToTree(source, notes));
    case 'sql': {
      const { tables, relations } = sqlToTables(source);
      return tablesToMermaid(tables, relations, notes);
    }
    case 'dbml': {
      const { tables, relations } = dbmlToTables(source);
      return tablesToMermaid(tables, relations, notes);
    }
    case 'markdown':
      return markdownToMermaid(source);
    case 'code':
      return codeToMermaid(source, codeLanguage);
    default:
      throw new Error(`No converter for ${format}.`);
  }
}
