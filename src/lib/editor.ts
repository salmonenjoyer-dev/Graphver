import * as monaco from 'monaco-editor';

/**
 * A language worker is fetched only when a model in that language needs one.
 * Mermaid, DOT and the data formats get by with the default editor worker, so
 * they never download the TypeScript, JSON, CSS or HTML workers.
 */
function createWorker(label: string): Promise<Worker> {
  if (label === 'json') {
    return import('monaco-editor/language/json/json.worker?worker').then(({ default: JsonWorker }) => new JsonWorker());
  }
  if (label === 'css' || label === 'scss' || label === 'less') {
    return import('monaco-editor/language/css/css.worker?worker').then(({ default: CssWorker }) => new CssWorker());
  }
  if (label === 'html' || label === 'handlebars' || label === 'razor') {
    return import('monaco-editor/language/html/html.worker?worker').then(({ default: HtmlWorker }) => new HtmlWorker());
  }
  if (label === 'typescript' || label === 'javascript') {
    return import('monaco-editor/language/typescript/ts.worker?worker').then(
      ({ default: TsWorker }) => new TsWorker(),
    );
  }
  return import('monaco-editor/editor/editor.worker?worker').then(({ default: EditorWorker }) => new EditorWorker());
}

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    return createWorker(label);
  },
};

/**
 * Monaco is retuned to the Brass & Ink bench: the source well is one step deeper
 * than the bench, brass marks the pen (cursor, keywords, numbers), and the rest
 * of the syntax stays in the ink scale so the editor never fights the drawing.
 */
const DARK_INK = '#E9EEE8';
const DARK_INK_2 = '#A7B3AC';
const DARK_INK_3 = '#7B8881';
const DARK_BRASS = '#D3AE5C';
const DARK_WELL = '#0A0F0D';

const LIGHT_INK = '#141A18';
const LIGHT_INK_2 = '#4A5551';
const LIGHT_INK_3 = '#4F5A55';
const LIGHT_BRASS = '#6E5210';
const LIGHT_WELL = '#F7F7EF';

monaco.editor.defineTheme('graphver-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: DARK_INK.replace('#', '') },
    { token: 'comment', foreground: DARK_INK_3.replace('#', ''), fontStyle: 'italic' },
    { token: 'keyword', foreground: DARK_BRASS.replace('#', '') },
    { token: 'string', foreground: DARK_INK_2.replace('#', '') },
    { token: 'number', foreground: DARK_BRASS.replace('#', '') },
    { token: 'type', foreground: DARK_INK_2.replace('#', '') },
    { token: 'tag', foreground: DARK_BRASS.replace('#', '') },
    { token: 'attribute.name', foreground: DARK_INK_2.replace('#', '') },
    { token: 'attribute.value', foreground: DARK_INK.replace('#', '') },
    { token: 'variable', foreground: DARK_INK.replace('#', '') },
    { token: 'operator', foreground: DARK_INK_3.replace('#', '') },
  ],
  colors: {
    'editor.background': DARK_WELL,
    'editor.foreground': DARK_INK,
    'editorLineNumber.foreground': '#707E77',
    'editorLineNumber.activeForeground': DARK_INK_2,
    'editor.lineHighlightBackground': '#111816',
    'editor.selectionBackground': '#2B3A33',
    'editorCursor.foreground': DARK_BRASS,
    'editorIndentGuide.background1': '#1A2320',
    'editorIndentGuide.activeBackground1': '#2B3A34',
    'editorWidget.background': '#141B18',
    'editorWidget.border': '#232E2A',
    'editorSuggestWidget.background': '#141B18',
    'editorSuggestWidget.selectedBackground': '#1B2420',
    'scrollbarSlider.background': '#232E2A88',
    'scrollbarSlider.hoverBackground': '#3A4A4388',
    'editorOverviewRuler.border': '#00000000',
  },
});

monaco.editor.defineTheme('graphver-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: '', foreground: LIGHT_INK.replace('#', '') },
    { token: 'comment', foreground: '#6A736C', fontStyle: 'italic' },
    { token: 'keyword', foreground: LIGHT_BRASS.replace('#', '') },
    { token: 'string', foreground: LIGHT_INK_2.replace('#', '') },
    { token: 'number', foreground: LIGHT_BRASS.replace('#', '') },
    { token: 'type', foreground: LIGHT_INK_2.replace('#', '') },
    { token: 'tag', foreground: LIGHT_BRASS.replace('#', '') },
    { token: 'attribute.name', foreground: LIGHT_INK_2.replace('#', '') },
    { token: 'attribute.value', foreground: LIGHT_INK.replace('#', '') },
    { token: 'operator', foreground: LIGHT_INK_3.replace('#', '') },
  ],
  colors: {
    'editor.background': LIGHT_WELL,
    'editor.foreground': LIGHT_INK,
    'editorLineNumber.foreground': '#5C6660',
    'editorLineNumber.activeForeground': LIGHT_INK_3,
    'editor.lineHighlightBackground': '#ECEDE3',
    'editor.selectionBackground': '#DCDECD',
    'editorCursor.foreground': LIGHT_BRASS,
    'editorIndentGuide.background1': '#E2E4D8',
    'editorIndentGuide.activeBackground1': '#C6CBBC',
    'editorWidget.background': '#FFFFFF',
    'editorWidget.border': '#BFC4B5',
    'scrollbarSlider.background': '#BFC4B588',
    'scrollbarSlider.hoverBackground': '#A4AA9B88',
  },
});

function keyword(words: string[]) {
  return new RegExp(`(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w-])`, 'i');
}

monaco.languages.register({ id: 'plantuml', extensions: ['.puml', '.wsd', '.iuml'], aliases: ['PlantUML', 'plantuml'] });
monaco.languages.setMonarchTokensProvider('plantuml', {
  defaultToken: '',
  tokenizer: {
    root: [
      [/@(start|end)\w+/, 'keyword'],
      [/'/, 'comment', '@comment'],
      [/\/'/, 'comment', '@blockComment'],
      [/"[^"]*"/, 'string'],
      [/[<>.\-|=*o{}]+/, 'operator'],
      [/#\w{3,8}/, 'number'],
      [
        keyword([
          'actor', 'participant', 'boundary', 'control', 'entity', 'database', 'collections', 'queue', 'note',
          'title', 'skinparam', 'package', 'namespace', 'class', 'interface', 'enum', 'abstract', 'state', 'usecase',
          'component', 'node', 'folder', 'artifact', 'card', 'cloud', 'rectangle', 'legend', 'alt', 'else', 'end',
          'opt', 'loop', 'par', 'group', 'break', 'critical', 'return', 'activate', 'deactivate', 'destroy', 'create',
          'autonumber', 'hide', 'show', 'together', 'as', 'is', 'of', 'on', 'link', 'include', 'includeurl',
          'newpage', 'start', 'stop', 'if', 'then', 'elseif', 'endif', 'while', 'endwhile', 'repeat', 'fork', 'split',
          'left', 'right', 'top', 'bottom', 'over', 'across',
        ]),
        'keyword',
      ],
      [/[A-Za-z_][\w-]*/, 'identifier'],
    ],
    comment: [
      [/[^']+/, 'comment'],
      [/$/, 'comment', '@pop'],
      [/'/, 'comment', '@pop'],
    ],
    blockComment: [
      [/[^']+/, 'comment'],
      [/'/, 'comment', '@pop'],
    ],
  },
} as monaco.languages.IMonarchLanguage);

monaco.languages.setLanguageConfiguration('plantuml', {
  comments: { lineComment: "'" },
  brackets: [
    ['{', '}'],
    ['[', ']'],
    ['(', ')'],
  ],
});

monaco.languages.register({ id: 'mermaid', extensions: ['.mmd', '.mermaid'], aliases: ['Mermaid', 'mermaid'] });
monaco.languages.setMonarchTokensProvider('mermaid', {
  defaultToken: '',
  tokenizer: {
    root: [
      [/%%\{[\s\S]*?\}%%/, 'comment'],
      [/%%[^\n]*/, 'comment'],
      [/"[^"]*"/, 'string'],
      [/--?>|===>|---|\.\.\.>|--x|--o/, 'operator'],
      [/\|[^|\n]*\|/, 'string'],
      [/#\w{3,8}/, 'number'],
      [
        keyword([
          'flowchart', 'graph', 'sequenceDiagram', 'classDiagram', 'stateDiagram-v2', 'stateDiagram', 'erDiagram',
          'gantt', 'pie', 'mindmap', 'journey', 'gitGraph', 'timeline', 'quadrantChart', 'xychart-beta', 'sankey-beta',
          'block-beta', 'participant', 'actor', 'note', 'loop', 'alt', 'else', 'opt', 'par', 'and', 'end', 'subgraph',
          'direction', 'click', 'style', 'classDef', 'linkStyle', 'section', 'title', 'dateFormat', 'axisFormat',
          'autonumber', 'activate', 'deactivate', 'rect', 'critical', 'break', 'option', 'class', 'namespace',
        ]),
        'keyword',
      ],
      [/[A-Za-z_][\w-]*(?=[\s[{(-])/, 'identifier'],
    ],
  },
} as monaco.languages.IMonarchLanguage);

monaco.languages.register({ id: 'graphviz', extensions: ['.dot', '.gv'], aliases: ['Graphviz', 'DOT'] });
monaco.languages.setMonarchTokensProvider('graphviz', {
  defaultToken: '',
  tokenizer: {
    root: [
      [/#[^\n]*/, 'comment'],
      [/\/\/[^\n]*/, 'comment'],
      [/\/\*/, 'comment', '@block'],
      [/"[^"]*"/, 'string'],
      [/[<>{}[\];=,]/, 'operator'],
      [
        keyword([
          'strict', 'digraph', 'graph', 'subgraph', 'node', 'edge', 'rankdir', 'rank', 'label', 'shape', 'style',
          'fillcolor', 'color', 'fontname', 'fontsize', 'dir', 'arrowhead', 'arrowtail', 'penwidth', 'cluster',
          'constraint', 'splines', 'nodesep', 'ranksep',
        ]),
        'keyword',
      ],
      [/[A-Za-z_][\w-]*/, 'identifier'],
    ],
    block: [
      [/[^*/]+/, 'comment'],
      [/\*\//, 'comment', '@pop'],
      [/./, 'comment'],
    ],
  },
} as monaco.languages.IMonarchLanguage);

monaco.languages.register({ id: 'dbml', extensions: ['.dbml'], aliases: ['DBML'] });
monaco.languages.setMonarchTokensProvider('dbml', {
  defaultToken: '',
  tokenizer: {
    root: [
      [/\/\/[^\n]*/, 'comment'],
      [/"[^"]*"/, 'string'],
      [/\[[^\]]*\]/, 'attribute.value'],
      [/#\w{3,8}/, 'number'],
      [keyword(['Table', 'Ref', 'enum', 'Project', 'Note', 'indexes', 'pk', 'ref', 'not', 'null', 'default', 'unique']), 'keyword'],
      [/[A-Za-z_][\w]*/, 'identifier'],
    ],
  },
} as monaco.languages.IMonarchLanguage);

export { monaco };
