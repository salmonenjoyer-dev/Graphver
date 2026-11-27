/**
 * SQL DDL and DBML to Mermaid entity-relationship diagrams.
 * A hand-written scanner, not a SQL parser: it understands CREATE TABLE,
 * column types, PRIMARY KEY and REFERENCES, and leaves the rest alone.
 */

export interface Column {
  name: string;
  type: string;
  pk: boolean;
  fk: boolean;
}

export interface Table {
  name: string;
  columns: Column[];
}

export interface Relation {
  from: string;
  to: string;
  label: string;
  /** many-to-one (FK on "from") when true, one-to-many when false. */
  many: boolean;
  /** true for a DBML one-to-one (`-`) reference. */
  one?: boolean;
}

const IDENT = String.raw`[A-Za-z_][\w$]*|"[^"]+"|\[[^\]]+\]|\`[^\`]+\``;
/** A dotted, optionally schema-qualified name: `public.users`. */
const QUALIFIED = String.raw`(?:${IDENT})(?:\s*\.\s*(?:${IDENT}))*`;

export function stripSqlComments(sql: string): string {
  let output = '';
  let quote: string | null = null;
  let bracket = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];

    if (quote) {
      output += ch;
      if (ch === '\\' && i + 1 < sql.length) {
        output += sql[i + 1];
        i += 1;
      } else if (ch === quote) {
        if (sql[i + 1] === quote) {
          output += sql[i + 1];
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (bracket) {
      output += ch;
      if (ch === ']') {
        if (sql[i + 1] === ']') {
          output += sql[i + 1];
          i += 1;
        } else {
          bracket = false;
        }
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      output += ch;
      continue;
    }
    if (ch === '[') {
      bracket = true;
      output += ch;
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      output += '\n';
      continue;
    }
    if (ch === '/' && sql[i + 1] === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1;
      i += 1;
      output += ' ';
      continue;
    }

    output += ch;
  }

  return output;
}

/** Split a qualified name on dots that are not inside a quoted component. */
function splitQualifiedName(raw: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  let bracket = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < raw.length) {
        current += raw[i + 1];
        i += 1;
      } else if (ch === quote) {
        if (raw[i + 1] === quote) {
          current += raw[i + 1];
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (bracket) {
      current += ch;
      if (ch === ']') {
        if (raw[i + 1] === ']') {
          current += raw[i + 1];
          i += 1;
        } else {
          bracket = false;
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '[') {
      bracket = true;
      current += ch;
      continue;
    }
    if (ch === '.') {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }

  parts.push(current);
  return parts;
}

function normalizeIdent(raw: string): string {
  return splitQualifiedName(raw)
    .map((part) =>
      part
        .trim()
        .replace(/^["'`\[]|["'`\]]$/g, '')
        .replace(/[^\w$]/g, '_')
        .replace(/^(\d)/, '_$1'),
    )
    .join('_');
}

function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let bracket = false;
  let current = '';

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];

    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < body.length) {
        current += body[i + 1];
        i += 1;
      } else if (ch === quote) {
        if (body[i + 1] === quote) {
          current += body[i + 1];
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (bracket) {
      current += ch;
      if (ch === ']') {
        if (body[i + 1] === ']') {
          current += body[i + 1];
          i += 1;
        } else {
          bracket = false;
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '[') {
      bracket = true;
      current += ch;
      continue;
    }
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }

  if (current.trim()) parts.push(current);
  return parts;
}

function typeOf(definition: string): string {
  const match = definition.match(new RegExp(String.raw`^\s*(?:${IDENT})\s+([\w.]+(?:\s*\([^)]*\))?)`, 'i'));
  const raw = match ? match[1] : 'text';
  const base = raw.replace(/\([^)]*\)/g, '').replace(/\(.*$/, '');
  const cleaned = base.split(/\s+/).pop() ?? 'text';
  return normalizeIdent(cleaned).toLowerCase() || 'text';
}

/** True when the character at `index` belongs to a quoted value or identifier. */
function isQuotedAt(text: string, index: number): boolean {
  let quote: string | null = null;
  let bracket = false;
  for (let i = 0; i < index; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\' && i + 1 < index) i += 1;
      else if (ch === quote) {
        if (text[i + 1] === quote) i += 1;
        else quote = null;
      }
      continue;
    }
    if (bracket) {
      if (ch === ']') {
        if (text[i + 1] === ']') i += 1;
        else bracket = false;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '[') bracket = true;
  }
  return quote !== null || bracket;
}

/** First match of `pattern` that is not inside a quoted SQL value or identifier. */
function keywordOutsideQuotes(text: string, pattern: RegExp): RegExpExecArray | null {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const search = new RegExp(pattern.source, flags);
  let match: RegExpExecArray | null;
  while ((match = search.exec(text))) {
    if (!isQuotedAt(text, match.index)) return match;
  }
  return null;
}

/** Blank out quoted values while keeping the length, so settings can be scanned. */
function maskQuotedValues(text: string): string {
  let output = '';

  for (let i = 0; i < text.length; i += 1) {
    const quote = text[i];
    if ((quote === "'" || quote === '"') && text.startsWith(quote.repeat(3), i)) {
      const end = text.indexOf(quote.repeat(3), i + 3);
      const stop = end === -1 ? text.length : end + 3;
      output += ' '.repeat(stop - i);
      i = stop - 1;
      continue;
    }
    if (quote !== "'" && quote !== '"' && quote !== '`') {
      output += quote;
      continue;
    }
    output += ' ';
    for (i += 1; i < text.length; i += 1) {
      const ch = text[i];
      output += ' ';
      if (ch === '\\' && i + 1 < text.length) {
        output += ' ';
        i += 1;
      } else if (ch === quote) {
        if (text[i + 1] === quote) {
          output += ' ';
          i += 1;
        } else {
          break;
        }
      }
    }
  }

  return output;
}

/** True when `index` falls inside a quoted string (brackets are not quoted here). */
function isInsideQuotedValue(text: string, index: number): boolean {
  let quote: string | null = null;

  for (let i = 0; i < index; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\' && i + 1 < index) i += 1;
      else if (ch === quote) {
        if (text[i + 1] === quote) i += 1;
        else quote = null;
      }
      continue;
    }
    if ((ch === "'" || ch === '"') && text.startsWith(ch.repeat(3), i)) {
      const end = text.indexOf(ch.repeat(3), i + 3);
      if (end === -1 || end + 3 > index) return true;
      i = end + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
  }

  return quote !== null;
}

function referenceTarget(definition: string): string | null {
  const match = keywordOutsideQuotes(definition, new RegExp(String.raw`references\s+`, 'i'));
  if (!match) return null;
  const tail = definition.slice(match.index + match[0].length);
  const target = tail.match(new RegExp(String.raw`^\s*(${QUALIFIED})`, 'i'));
  return target ? normalizeIdent(target[1].replace(/\s+/g, '')) : null;
}

/** Parse the column list and target of a table-level FOREIGN KEY constraint. */
function foreignKeyConstraint(segment: string): { columns: string[]; target: string } | null {
  const keyword = keywordOutsideQuotes(segment, /\bforeign\s+key\s*\(/gi);
  if (!keyword) return null;
  const rest = segment.slice(keyword.index + keyword[0].length);
  const close = rest.indexOf(')');
  if (close === -1) return null;
  const columns = splitTopLevel(rest.slice(0, close))
    .map((raw) => normalizeIdent(raw.trim()))
    .filter(Boolean);
  const target = referenceTarget(rest.slice(close + 1));
  if (!target || columns.length === 0) return null;
  return { columns, target };
}

function primaryKeyConstraint(segment: string): string[] {
  const keyword = keywordOutsideQuotes(segment, /\bprimary\s+key\s*\(/gi);
  if (!keyword) return [];
  const rest = segment.slice(keyword.index + keyword[0].length);
  const close = rest.indexOf(')');
  const list = close === -1 ? rest : rest.slice(0, close);
  return splitTopLevel(list)
    .map((raw) => normalizeIdent(raw.trim()))
    .filter(Boolean);
}

export function sqlToTables(sql: string): { tables: Table[]; relations: Relation[] } {
  const text = stripSqlComments(sql);
  const tables: Table[] = [];
  const relations: Relation[] = [];
  const createRe = new RegExp(
    String.raw`create\s+(?:or\s+replace\s+)?table\s+(?:if\s+not\s+exists\s+)?(${QUALIFIED})\s*\(`,
    'gi',
  );

  let match: RegExpExecArray | null;
  while ((match = createRe.exec(text))) {
    const tableName = normalizeIdent(match[1].replace(/\s+/g, ''));
    const bodyStart = createRe.lastIndex;
    let depth = 1;
    let i = bodyStart;
    let quote: string | null = null;
    let bracket = false;
    for (; i < text.length; i += 1) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\' && i + 1 < text.length) i += 1;
        else if (ch === quote) {
          if (text[i + 1] === quote) i += 1;
          else quote = null;
        }
        continue;
      }
      if (bracket) {
        if (ch === ']') {
          if (text[i + 1] === ']') i += 1;
          else bracket = false;
        }
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '[') {
        bracket = true;
        continue;
      }
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = text.slice(bodyStart, i);
    createRe.lastIndex = i + 1;

    const table: Table = { name: tableName, columns: [] };
    const pendingPrimaryKeys: string[] = [];
    const pendingForeignKeys: string[] = [];
    for (const segment of splitTopLevel(body)) {
      const trimmed = segment.trim();
      if (!trimmed) continue;
      if (
        /^constraint\b/i.test(trimmed) ||
        /^primary\s+key\s*\(/i.test(trimmed) ||
        /^foreign\s+key\b/i.test(trimmed) ||
        /^(unique|check|index)\b/i.test(trimmed)
      ) {
        for (const column of primaryKeyConstraint(trimmed)) {
          pendingPrimaryKeys.push(column);
          const existing = table.columns.find((c) => c.name === column);
          if (existing) existing.pk = true;
        }
        const foreignKey = foreignKeyConstraint(trimmed);
        if (foreignKey) {
          pendingForeignKeys.push(...foreignKey.columns);
          relations.push({
            from: tableName,
            to: foreignKey.target,
            label: foreignKey.columns[0],
            many: true,
          });
        }
        continue;
      }

      const nameMatch = trimmed.match(new RegExp(String.raw`^(${IDENT})`, 'i'));
      if (!nameMatch) continue;
      const column: Column = {
        name: normalizeIdent(nameMatch[1]),
        type: typeOf(trimmed),
        pk: Boolean(keywordOutsideQuotes(trimmed, /\bprimary\s+key\b/gi)),
        fk: Boolean(keywordOutsideQuotes(trimmed, /\breferences\b/gi)),
      };
      table.columns.push(column);
      const target = referenceTarget(trimmed);
      if (target) relations.push({ from: tableName, to: target, label: column.name, many: true });
    }

    for (const name of [...pendingPrimaryKeys, ...pendingForeignKeys]) {
      const column = table.columns.find((c) => c.name === name);
      if (!column) continue;
      if (pendingPrimaryKeys.includes(name)) column.pk = true;
      if (pendingForeignKeys.includes(name)) column.fk = true;
    }

    if (table.columns.length > 0) tables.push(table);
  }

  return { tables, relations };
}

function stripDbmlComments(dbml: string): string {
  let output = '';

  for (let i = 0; i < dbml.length; i += 1) {
    const ch = dbml[i];

    if ((ch === "'" || ch === '"') && dbml.startsWith(ch.repeat(3), i)) {
      const end = dbml.indexOf(ch.repeat(3), i + 3);
      if (end === -1) return output + dbml.slice(i);
      output += dbml.slice(i, end + 3);
      i = end + 2;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      output += ch;
      for (i += 1; i < dbml.length; i += 1) {
        const inner = dbml[i];
        output += inner;
        if (inner === '\\' && i + 1 < dbml.length) {
          output += dbml[i + 1];
          i += 1;
        } else if (inner === quote) {
          if (dbml[i + 1] === quote) {
            output += dbml[i + 1];
            i += 1;
          } else {
            break;
          }
        }
      }
      continue;
    }

    if (ch === '/' && dbml[i + 1] === '/') {
      while (i < dbml.length && dbml[i] !== '\n') i += 1;
      output += '\n';
      continue;
    }

    output += ch;
  }

  return output;
}

export function dbmlToTables(dbml: string): { tables: Table[]; relations: Relation[] } {
  const text = stripDbmlComments(dbml);
  const tables: Table[] = [];
  const relations: Relation[] = [];
  const tableRe = new RegExp(String.raw`table\s+(${QUALIFIED})(?:\s+as\s+(${IDENT}))?\s*\{`, 'gi');

  let match: RegExpExecArray | null;
  while ((match = tableRe.exec(text))) {
    const tableName = normalizeIdent(match[2] ?? match[1]);
    const bodyStart = tableRe.lastIndex;
    let depth = 1;
    let i = bodyStart;
    let quote: string | null = null;
    for (; i < text.length; i += 1) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\' && i + 1 < text.length) {
          i += 1;
        } else if (ch === quote) {
          if (text[i + 1] === quote) i += 1;
          else quote = null;
        }
        continue;
      }
      if ((ch === "'" || ch === '"') && text.startsWith(ch.repeat(3), i)) {
        const end = text.indexOf(ch.repeat(3), i + 3);
        if (end === -1) break;
        i = end + 2;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = text.slice(bodyStart, i);
    tableRe.lastIndex = i + 1;

    const table: Table = { name: tableName, columns: [] };
    for (const line of body.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || /^note\s*:/i.test(trimmed) || /^indexes\s*(\{|$)/i.test(trimmed)) continue;
      const columnMatch = trimmed.match(new RegExp(String.raw`^(${IDENT})\s+([\w.]+(?:\([^)]*\))?)`, 'i'));
      if (!columnMatch) continue;
      const settings = trimmed.slice(columnMatch[0].length);
      const bareSettings = maskQuotedValues(settings);
      const refKeyword = /\bref\b/i.exec(bareSettings);
      const column: Column = {
        name: normalizeIdent(columnMatch[1]),
        type: normalizeIdent(columnMatch[2].replace(/\([^)]*\)/g, '')).toLowerCase(),
        pk: /\[[^\]]*\b(?:pk|primary\s+key)\b/i.test(bareSettings),
        fk: Boolean(refKeyword),
      };
      table.columns.push(column);
      const refMatch = refKeyword
        ? new RegExp(String.raw`^\s*ref\s*:\s*([<>-])\s*(${QUALIFIED})\s*\.\s*(${IDENT})`, 'i').exec(
            settings.slice(refKeyword.index),
          )
        : null;
      if (refMatch) {
        relations.push({
          from: tableName,
          to: normalizeIdent(refMatch[2]),
          label: column.name,
          many: refMatch[1] === '>',
          one: refMatch[1] === '-',
        });
      }
    }
    if (table.columns.length > 0) tables.push(table);
  }

  const refRe = new RegExp(
    String.raw`ref\s*(?:[\w]+\s*)?:\s*(${QUALIFIED})\s*\.\s*(${IDENT})\s*([<>-])\s*(${QUALIFIED})\s*\.\s*(${IDENT})`,
    'gi',
  );
  let ref: RegExpExecArray | null;
  while ((ref = refRe.exec(text))) {
    if (isInsideQuotedValue(text, ref.index)) continue;
    relations.push({
      from: normalizeIdent(ref[1]),
      to: normalizeIdent(ref[4]),
      label: normalizeIdent(ref[2]),
      many: ref[3] === '>',
      one: ref[3] === '-',
    });
  }

  return { tables, relations };
}

function mermaidType(type: string): string {
  if (!type) return 'text';
  if (/^(int|integer|bigint|smallint|serial|bigserial|int2|int4|int8)$/i.test(type)) return 'integer';
  if (/^(varchar|char|character|text|string|nvarchar|nchar|clob)$/i.test(type)) return 'string';
  if (/^(bool|boolean)$/i.test(type)) return 'boolean';
  if (/^(float|double|real|numeric|decimal|money)$/i.test(type)) return 'decimal';
  if (/^(date|datetime|timestamp|timestamptz|time)$/i.test(type)) return 'timestamp';
  if (/^(uuid|guid|json|jsonb|bytea|blob)$/i.test(type)) return type.toLowerCase();
  return type.replace(/[^\w]/g, '') || 'text';
}

export function tablesToMermaid(tables: Table[], relations: Relation[], notes: string[]): string {
  if (tables.length === 0) {
    throw new Error('No CREATE TABLE (SQL) or Table (DBML) blocks were found in this document.');
  }
  if (tables.length > 24) {
    notes.push(`Showing the first 24 of ${tables.length} tables.`);
  }
  const shown = tables.slice(0, 24);
  const names = new Set(shown.map((t) => t.name));
  const lines: string[] = ['erDiagram'];

  for (const table of shown) {
    lines.push(`  ${table.name} {`);
    for (const column of table.columns.slice(0, 18)) {
      const flags = [column.pk ? 'PK' : '', column.fk ? 'FK' : ''].filter(Boolean).join(', ');
      lines.push(`    ${mermaidType(column.type)} ${column.name}${flags ? ` ${flags}` : ''}`);
    }
    lines.push('  }');
  }

  for (const relation of relations) {
    if (!names.has(relation.from) || !names.has(relation.to)) continue;
    const label = relation.label.replace(/"/g, '');
    if (relation.one) {
      lines.push(`  ${relation.from} ||--|| ${relation.to} : "${label}"`);
    } else {
      lines.push(
        relation.many
          ? `  ${relation.to} ||--o{ ${relation.from} : "${label}"`
          : `  ${relation.from} ||--o{ ${relation.to} : "${label}"`,
      );
    }
  }

  return lines.join('\n');
}
