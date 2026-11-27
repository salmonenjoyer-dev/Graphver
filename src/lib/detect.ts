import type { FormatId } from './types';

export interface Detection {
  id: FormatId;
  confidence: 'high' | 'medium' | 'low';
}

const MERMAID_STARTERS = [
  'flowchart',
  'graph tb',
  'graph td',
  'graph lr',
  'graph rl',
  'graph bt',
  'sequencediagram',
  'classdiagram',
  'statediagram',
  'statediagram-v2',
  'erdiagram',
  'gantt',
  'pie',
  'mindmap',
  'timeline',
  'journey',
  'gitgraph',
  'quadrantchart',
  'xychart',
  'sankey',
  'block-beta',
  'architecture-beta',
  'packet-beta',
  'kanban',
  'c4context',
  'c4container',
  'requirementdiagram',
];

const PLANTUML_STARTERS = [
  '@startuml',
  '@startmindmap',
  '@startgantt',
  '@startwbs',
  '@startsalt',
  '@startchen',
  '@startjson',
  '@startyaml',
  '@startditaa',
  '@startjcckit',
];

/**
 * Guess the format of a source string. Deliberately conservative: an ambiguous
 * document keeps the format the user already selected rather than jumping.
 */
export function detectFormat(raw: string): Detection | null {
  const text = raw.replace(/^\uFEFF/, '');
  const trimmed = text.trim();
  if (!trimmed) return null;

  const head = trimmed.slice(0, 200).toLowerCase();

  if (PLANTUML_STARTERS.some((s) => head.startsWith(s))) {
    return { id: 'plantuml', confidence: 'high' };
  }

  if (/^(@start|<)/.test(head)) {
    if (head.startsWith('<')) {
      const looksXml = /^<(!doctype|html|\?xml|[a-z][\w:-]*[\s/>])/.test(trimmed);
      if (looksXml) return { id: 'xml', confidence: 'high' };
    }
  }

  if (
    MERMAID_STARTERS.some(
      (s) => head.startsWith(s) && (head.length === s.length || /[\s{;]/.test(head.charAt(s.length))),
    )
  ) {
    return { id: 'mermaid', confidence: 'high' };
  }

  if (/^[[{]/.test(trimmed)) {
    try {
      JSON.parse(trimmed);
      return { id: 'json', confidence: 'high' };
    } catch {
      /* not json */
    }
  }

  if (/^(strict\s+)?(di)?graph\s+(?:\w|\{|\s*$|")/i.test(trimmed)) {
    return { id: 'graphviz', confidence: 'high' };
  }

  if (/^\s*<[a-zA-Z!?]/.test(trimmed)) {
    return { id: 'xml', confidence: 'medium' };
  }

  if (/^\s*\[[^\]\n]+\]\s*$/m.test(trimmed) && /=\s*[^=\n]+/m.test(trimmed)) {
    return { id: 'toml', confidence: 'medium' };
  }

  const hasCreateTable = /\bcreate\s+(or\s+replace\s+)?table\b/i.test(trimmed);
  if (hasCreateTable || /^\s*(select|insert|update|alter)\b/i.test(trimmed)) {
    return { id: 'sql', confidence: hasCreateTable ? 'high' : 'medium' };
  }

  if (/\btable\s+"?[\w.]+"?\s*\{/i.test(trimmed) && /\bref\s*:/i.test(trimmed)) {
    return { id: 'dbml', confidence: 'high' };
  }
  if (/\btable\s+"?[\w.]+"?\s*\{/i.test(trimmed)) {
    return { id: 'dbml', confidence: 'medium' };
  }

  if (/^#{1,6}\s/m.test(trimmed) && !/[;{}]/.test(trimmed.slice(0, 120))) {
    return { id: 'markdown', confidence: 'medium' };
  }

  if (looksLikeCode(trimmed)) {
    return { id: 'code', confidence: 'medium' };
  }

  const yamlish = /^[\w"'][\w ."-]*:\s*(\S.*)?$/m.test(trimmed) && !/[{}]/.test(trimmed.slice(0, 80));
  if (yamlish) return { id: 'yaml', confidence: 'medium' };

  if (trimmed.includes(',') && /^[^,\n]+,/.test(trimmed)) {
    return { id: 'csv', confidence: 'low' };
  }

  return null;
}

function looksLikeCode(text: string): boolean {
  if (/\b(class|interface|struct|enum|record|trait|impl)\s+\w+/.test(text)) return true;
  // Go declares named struct/interface types as `type Name struct { ... }`.
  if (/\btype\s+\w+\s+(?:struct|interface)\b/.test(text)) return true;
  if (/^\s*(public|private|protected)\s+/m.test(text) && /[;{}]/.test(text)) return true;
  if (/^\s*def\s+\w+\s*\(/m.test(text)) return true;
  if (/^\s*func\s+\w+\s*\(/m.test(text)) return true;
  return false;
}
