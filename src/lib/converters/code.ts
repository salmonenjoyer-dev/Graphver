/**
 * Source code to a Mermaid class diagram.
 *
 * This is a heuristic reader, not a compiler: it looks for type declarations and
 * member lines with regular expressions. It is good enough to sketch a design
 * while reading a file, and it says so in the UI.
 */

export type CodeLanguage = 'java' | 'kotlin' | 'typescript' | 'python' | 'go' | 'rust' | 'csharp' | 'scala';

interface ClassInfo {
  name: string;
  kind: 'class' | 'interface' | 'enum' | 'struct' | 'trait';
  fields: string[];
  methods: string[];
  extends: string[];
  implements: string[];
}

const MAX_CLASSES = 12;
const MAX_MEMBERS = 9;

function stripGenerics(type: string): string {
  return type.replace(/<[^<>]*>/g, '').replace(/[~*&]/g, '').trim();
}

function cleanMember(text: string): string {
  return stripGenerics(text)
    .replace(/[#;{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parameterNames(raw: string): string {
  return raw
    .split(',')
    .map((arg) => arg.trim().replace(/^(?:public|private|protected|readonly|override)\s+/i, ''))
    .filter(Boolean)
    .map((arg) => arg.split(/[:=]/)[0].trim().split(/\s+/).pop() ?? '')
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function bodyOf(source: string, fromIndex: number, nestedComments = false): string {
  const start = source.indexOf('{', fromIndex);
  if (start === -1) return '';
  let depth = 1;
  let i = start + 1;
  let quote: string | null = null;
  for (; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote && source[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      let commentDepth = 1;
      i += 2;
      while (i < source.length && commentDepth > 0) {
        if (nestedComments && source[i] === '/' && source[i + 1] === '*') {
          commentDepth += 1;
          i += 2;
        } else if (source[i] === '*' && source[i + 1] === '/') {
          commentDepth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      i -= 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return source.slice(start + 1, i);
}

/** Replace comment and string contents with spaces so scans see code only. */
function maskCommentsAndStrings(source: string): string {
  let output = '';
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      output += ' ';
      for (i += 1; i < source.length; i += 1) {
        const inner = source[i];
        output += inner === '\n' ? '\n' : ' ';
        // Go raw strings (backticks) treat backslashes literally.
        if (quote !== '`' && inner === '\\' && i + 1 < source.length) {
          output += source[i + 1] === '\n' ? '\n' : ' ';
          i += 1;
        } else if (inner === quote) {
          break;
        }
      }
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') {
        output += ' ';
        i += 1;
      }
      if (i < source.length) output += '\n';
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      output += '  ';
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        output += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < source.length) {
        output += '  ';
        i += 1;
      }
      continue;
    }
    output += ch;
  }
  return output;
}

/**
 * Split a class body into members declared at class-body depth. Code inside
 * method bodies is skipped so `save()` calls are not read as declarations.
 */
function topLevelMembers(body: string): string[] {
  const members: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];

    if (quote) {
      if (depth === 0) current += ch;
      if (ch === '\\' && i + 1 < body.length) {
        if (depth === 0) current += body[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      if (depth === 0) current += ch;
      continue;
    }
    if (ch === '/' && body[i + 1] === '/') {
      while (i < body.length && body[i] !== '\n') i += 1;
      if (depth === 0) {
        members.push(current);
        current = '';
      }
      continue;
    }
    if (ch === '/' && body[i + 1] === '*') {
      i += 2;
      while (i < body.length && !(body[i] === '*' && body[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) {
        members.push(current);
        current = '';
      }
      depth += 1;
      continue;
    }
    if (ch === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) {
      if (ch === ';' || ch === '\n') {
        members.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }

  if (current.trim()) members.push(current);
  return members;
}

const PRIMITIVE_TYPES = new Set([
  'void', 'int', 'long', 'short', 'byte', 'char', 'float', 'double', 'boolean',
  'string', 'bool', 'any', 'number', 'object', 'error', 'self', 'unit', 'never',
  'usize', 'isize', 'u8', 'u16', 'u32', 'u64', 'i8', 'i16', 'i32', 'i64', 'f32', 'f64',
]);

/**
 * A method declaration needs a plausible return type; `items.add(item)` is a call,
 * and its greedy prefix ("items.ad") must not be mistaken for one.
 */
function plausibleReturnType(type: string | undefined): boolean {
  if (!type) return true;
  if (type.includes('.')) return false;
  const base = type.replace(/<[^<>]*>/g, '').replace(/[\[\]]/g, '').trim();
  if (!base) return true;
  return /^[A-Z]/.test(base) || PRIMITIVE_TYPES.has(base.toLowerCase());
}

const JAVA_LIKE = /\b(class|interface|enum|record|struct|trait)\s+([A-Z]\w*)/g;
const SCALA_LIKE = /\b(class|trait|object|enum)\s+([A-Z]\w*)/g;

function javaLike(source: string, lang: CodeLanguage): ClassInfo[] {
  const classes: ClassInfo[] = [];
  const declaration = lang === 'scala' ? SCALA_LIKE : JAVA_LIKE;
  declaration.lastIndex = 0;
  let match: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((match = declaration.exec(source)) && classes.length < MAX_CLASSES) {
    const kindRaw = match[1];
    const name = match[2];
    if (seen.has(name)) continue;
    seen.add(name);
    const kind: ClassInfo['kind'] =
      kindRaw === 'interface' ? 'interface' : kindRaw === 'enum' ? 'enum' : kindRaw === 'trait' ? 'trait' : 'class';

    const headerEnd = source.indexOf('{', match.index + match[0].length);
    const header = source.slice(match.index + match[0].length, headerEnd === -1 ? match.index + 160 : headerEnd);
    const extendsMatch = header.match(/extends\s+([\w.]+)/);
    const implementsMatch = header.match(/implements\s+([\w.,\s]+)/);
    const body = bodyOf(source, match.index + match[0].length - 1, lang === 'rust');

    const info: ClassInfo = {
      name,
      kind,
      fields: [],
      methods: [],
      extends: extendsMatch ? [extendsMatch[1].split('.').pop() as string] : [],
      implements: implementsMatch ? implementsMatch[1].split(',').map((s) => s.trim().split('.').pop() as string) : [],
    };

    const memberLines = topLevelMembers(body);
    for (const rawLine of memberLines) {
      const line = rawLine.trim();
      if (!line || /^(if|for|while|switch|catch|return|new|throw|else|try|finally|package|import|using|namespace)\b/.test(line)) {
        continue;
      }
      const visibility = line.match(/^(public|private|protected|internal|pub)\b/)?.[1];
      const sigil = visibility === 'private' ? '-' : visibility === 'protected' ? '#' : '+';

      // A constructor has no return type; matching it as a typed method would
      // turn `public User()` into a method named `r` with return type `Use`.
      const constructor = line.match(
        new RegExp(
          String.raw`^(?:(?:public|private|protected|internal)\s+)?(?:${escapeRegExp(info.name)}|constructor)\s*\(([^)]*)\)\s*$`,
        ),
      );
      if (constructor) {
        info.methods.push(`${sigil}${info.name}(${parameterNames(constructor[1])})`);
        continue;
      }

      const modifiers =
        /^(?:(?:public|private|protected|internal|static|final|abstract|readonly|async|override|virtual|synchronized|extern|pub|fun|fn|def|function)\s+)*/;

      // A method with an explicit return type: `String save(): void`.
      const typedMethod = line.match(
        new RegExp(
          String.raw`^${modifiers.source}([\w<>\[\],.?]+)\s+(\w+)\s*\(([^)]*)\)\s*(?::\s*([\w<>\[\],.?]+))?$`,
        ),
      );
      if (typedMethod && plausibleReturnType(typedMethod[1])) {
        const returns = typedMethod[4] ? ` ${cleanMember(typedMethod[4])}` : '';
        info.methods.push(`${sigil}${typedMethod[2]}(${parameterNames(typedMethod[3])})${returns}`);
        continue;
      }

      // A method without a leading return type: `save(): void`, `constructor()`.
      const plainMethod = line.match(
        new RegExp(String.raw`^${modifiers.source}(\w+)\s*\(([^)]*)\)\s*(?::\s*([\w<>\[\],.?]+))?$`),
      );
      if (plainMethod) {
        const returns = plainMethod[3] ? ` ${cleanMember(plainMethod[3])}` : '';
        info.methods.push(`${sigil}${plainMethod[1]}(${parameterNames(plainMethod[2])})${returns}`);
        continue;
      }
      if (lang === 'typescript') {
        const tsField = line.match(
          /^(?:(?:public|private|protected|readonly|static|declare|abstract)\s+)*([A-Za-z_]\w*)\??\s*:\s*([\w<>\[\],.?|\s]+)$/,
        );
        if (tsField) {
          const type = cleanMember(tsField[2]);
          if (type) info.fields.push(`${sigil}${type} ${tsField[1]}`);
          continue;
        }
      }
      const field = line.match(
        /^(?:(?:public|private|protected|internal|static|final|readonly|volatile|transient|lateinit|override|open|mut|pub)\s+)*([\w<>\[\],.?]+)\s+([A-Za-z_]\w*)$/,
      );
      if (field && !/^(return|new|this|super)$/.test(field[2])) {
        const type = cleanMember(field[1]);
        if (!type) continue;
        const visibility = line.match(/^(public|private|protected|internal|pub)\b/)?.[1];
        const sigil = visibility === 'private' ? '-' : visibility === 'protected' ? '#' : '+';
        info.fields.push(`${sigil}${type} ${field[2]}`);
      }
    }

    info.fields = info.fields.slice(0, MAX_MEMBERS);
    info.methods = info.methods.slice(0, MAX_MEMBERS);
    classes.push(info);
    void lang;
  }
  return classes;
}

function pythonClasses(source: string): ClassInfo[] {
  const classes: ClassInfo[] = [];
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length && classes.length < MAX_CLASSES; i += 1) {
    const match = lines[i].match(/^class\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:/);
    if (!match) continue;
    const info: ClassInfo = {
      name: match[1],
      kind: 'class',
      fields: [],
      methods: [],
      extends: match[2] ? match[2].split(',').map((s) => s.trim()).filter((s) => s && s !== 'object') : [],
      implements: [],
    };
    const indent = lines[i].match(/^\s*/)?.[0].length ?? 0;
    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j];
      if (!line.trim()) continue;
      const lineIndent = line.match(/^\s*/)?.[0].length ?? 0;
      if (lineIndent <= indent && !/^\s*$/.test(line)) break;
      const method = line.match(/^\s*(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)/);
      if (method) {
        const args = method[2]
          .split(',')
          .map((a) => a.trim())
          .filter((a) => a && a !== 'self' && a !== 'cls')
          .map((a) => a.split(/[:=]/)[0].trim())
          .slice(0, 3)
          .join(', ');
        info.methods.push(`+${method[1]}(${args})`);
        continue;
      }
      const attr = line.match(/^\s*self\.(\w+)\s*(?::\s*([\w\[\], .]+))?\s*=/);
      if (attr) info.fields.push(`${attr[2] ? stripGenerics(attr[2]) : 'any'} ${attr[1]}`);
    }
    info.fields = info.fields.slice(0, MAX_MEMBERS);
    info.methods = info.methods.slice(0, MAX_MEMBERS);
    classes.push(info);
  }
  return classes;
}

function goTypes(source: string): ClassInfo[] {
  const classes: ClassInfo[] = [];
  const re = /type\s+([A-Z]\w*)\s+(struct|interface)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) && classes.length < MAX_CLASSES) {
    const body = bodyOf(source, match.index + match[0].length - 1);
    const info: ClassInfo = {
      name: match[1],
      kind: match[2] === 'struct' ? 'struct' : 'interface',
      fields: [],
      methods: [],
      extends: [],
      implements: [],
    };
    for (const line of body.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const method = trimmed.match(/^([A-Z]?\w+)\s*\(([^)]*)\)\s*([\w.*\[\]]+)?$/);
      if (method && match[2] === 'interface') {
        info.methods.push(`+${method[1]}()`);
        continue;
      }
      const field = trimmed.match(/^([A-Z]?\w+)\s+([\w.*\[\]]+)$/);
      if (field) info.fields.push(`${cleanMember(field[2])} ${field[1]}`);
    }
    info.fields = info.fields.slice(0, MAX_MEMBERS);
    info.methods = info.methods.slice(0, MAX_MEMBERS);
    classes.push(info);
  }

  applyGoReceiverMethods(source, classes);
  applyRustImpls(source, classes);
  return classes;
}

/** Add `func (r *Type) Method()` declarations to the matching Go type. */
function applyGoReceiverMethods(source: string, classes: ClassInfo[]): void {
  const methodRe = /func\s*\(\s*(?:\w+\s+)?(\*?)\s*([A-Za-z_]\w*)\s*\)\s*([A-Za-z_]\w*)\s*\(/g;
  const searchable = maskCommentsAndStrings(source);
  let match: RegExpExecArray | null;
  while ((match = methodRe.exec(searchable))) {
    const target = classes.find((c) => c.name === match![2]);
    if (!target) continue;
    target.methods.push(`+${match[3]}()`);
    target.methods = target.methods.slice(0, MAX_MEMBERS);
  }
}

/** Add `impl Type { fn ... }` methods to matching classes. */
function applyRustImpls(source: string, classes: ClassInfo[]): void {
  const implRe = /impl\s+(\w+)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = implRe.exec(source))) {
    const target = classes.find((c) => c.name === match![1]);
    if (!target) continue;
    const body = bodyOf(source, match.index + match[0].length - 1, true);
    for (const fn of body.matchAll(/fn\s+(\w+)\s*\(([^)]*)\)/g)) {
      if (fn[1] === 'new' || fn[1] === 'default') continue;
      target.methods.push(`+${fn[1]}()`);
    }
    target.methods = target.methods.slice(0, MAX_MEMBERS);
  }
}

export function codeToMermaid(source: string, language?: string): string {
  const lang = (language ?? guessLanguage(source)) as CodeLanguage;
  let classes: ClassInfo[];
  switch (lang) {
    case 'python':
      classes = pythonClasses(source);
      break;
    case 'go':
      classes = goTypes(source);
      break;
    case 'rust':
      classes = goTypes(source);
      if (classes.length === 0) {
        classes = javaLike(source, 'rust');
        applyRustImpls(source, classes);
      }
      break;
    default:
      classes = javaLike(source, lang);
  }

  if (classes.length === 0) {
    throw new Error(
      'No type declarations found. This reader looks for class, interface, struct, enum or trait blocks (and def for Python).',
    );
  }

  const names = new Set(classes.map((c) => c.name));
  const lines = ['classDiagram'];
  for (const info of classes) {
    lines.push(`  class ${info.name} {`);
    if (info.kind === 'interface') lines.push('    <<interface>>');
    if (info.kind === 'enum') lines.push('    <<enumeration>>');
    for (const field of info.fields) lines.push(`    ${field}`);
    for (const method of info.methods) lines.push(`    ${method}`);
    lines.push('  }');
  }
  for (const info of classes) {
    for (const parent of info.extends) {
      if (names.has(parent)) lines.push(`  ${parent} <|-- ${info.name}`);
    }
    for (const iface of info.implements) {
      if (names.has(iface)) lines.push(`  ${iface} <|.. ${info.name}`);
    }
  }
  return lines.join('\n');
}

export function guessLanguage(source: string): CodeLanguage {
  // Language-specific declarations come first: `package main` is also Go, not only Java.
  if (
    /^\s*func\s+\w+\s*\(/m.test(source) ||
    /^\s*type\s+\w+\s+(?:struct|interface)\b/m.test(source)
  ) {
    return 'go';
  }
  if (/^\s*(using\s+System|namespace\s+\w+)/m.test(source)) return 'csharp';
  if (/^\s*(fn\s+\w+|use\s+\w+::|pub\s+struct)/m.test(source)) return 'rust';
  if (/^\s*class\s+\w+(\([^)]*\))?\s*:/m.test(source) && /def\s+\w+\s*\(self/.test(source)) return 'python';
  if (/^\s*(data\s+class|fun\s+\w+\s*\()/m.test(source)) return 'kotlin';
  if (/^\s*object\s+\w+\s*(extends|\{)/m.test(source)) return 'scala';
  if (/^\s*(interface|type)\s+\w+\s*(=|\{)/m.test(source)) return 'typescript';
  if (/^\s*import\s+java\./m.test(source)) return 'java';
  if (/^\s*package\s+\w/m.test(source)) return 'java';
  // A typed class member (`name: string;`) is TypeScript; Java never uses it.
  if (
    /\bclass\s+[A-Za-z_]\w*/.test(source) &&
    /(?:^\s*|[;{]\s*)(?:(?:public|private|protected|readonly|static|declare|abstract)\s+)*[A-Za-z_]\w*\??\s*:\s*[\w<>[\],.| ]+\s*;/m.test(source)
  ) {
    return 'typescript';
  }
  return 'java';
}
