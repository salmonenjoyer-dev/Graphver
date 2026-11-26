import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker';

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === 'json') return new jsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
    if (label === 'typescript' || label === 'javascript') return new tsWorker();
    return new editorWorker();
  },
};

const INK = '#ede6d6';
const VERMILION = '#d9502f';
const OCHRE = '#c9a227';
const SAGE = '#8fa878';
const CLAY = '#c08457';
const MUTED = '#6f6754';

monaco.editor.defineTheme('graphver-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: INK.replace('#', '') },
    { token: 'comment', foreground: MUTED.replace('#', ''), fontStyle: 'italic' },
    { token: 'keyword', foreground: OCHRE.replace('#', '') },
    { token: 'string', foreground: SAGE.replace('#', '') },
    { token: 'number', foreground: CLAY.replace('#', '') },
    { token: 'type', foreground: 'b8c4ce' },
    { token: 'tag', foreground: VERMILION.replace('#', '') },
    { token: 'attribute.name', foreground: 'd8c9a6' },
    { token: 'attribute.value', foreground: SAGE.replace('#', '') },
    { token: 'variable', foreground: INK.replace('#', '') },
    { token: 'operator', foreground: 'a8a08c' },
  ],
  colors: {
    'editor.background': '#17150f',
    'editor.foreground': INK,
    'editorLineNumber.foreground': '#4d4736',
    'editorLineNumber.activeForeground': '#a69c87',
    'editor.lineHighlightBackground': '#1d1a13',
    'editor.selectionBackground': '#3a3426',
    'editorCursor.foreground': VERMILION,
    'editorIndentGuide.background1': '#242019',
    'editorIndentGuide.activeBackground1': '#3a3426',
    'editorWidget.background': '#1d1a13',
    'editorWidget.border': '#322c21',
    'editorSuggestWidget.background': '#1d1a13',
    'editorSuggestWidget.selectedBackground': '#2a2519',
    'scrollbarSlider.background': '#322c2188',
    'scrollbarSlider.hoverBackground': '#4a422f88',
    'editorOverviewRuler.border': '#00000000',
  },
});

monaco.editor.defineTheme('graphver-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: '', foreground: '2a2620' },
    { token: 'comment', foreground: '8a8069', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'a8482c' },
    { token: 'string', foreground: '5e7a4a' },
    { token: 'number', foreground: 'a05c2e' },
    { token: 'type', foreground: '4a5b6a' },
    { token: 'tag', foreground: 'a8482c' },
    { token: 'attribute.name', foreground: '6b5a33' },
    { token: 'attribute.value', foreground: '5e7a4a' },
  ],
  colors: {
    'editor.background': '#f6f1e4',
    'editor.foreground': '#2a2620',
    'editorLineNumber.foreground': '#b3a992',
    'editorLineNumber.activeForeground': '#6f6754',
    'editor.lineHighlightBackground': '#efe8d8',
    'editor.selectionBackground': '#e2d5b4',
    'editorCursor.foreground': '#a8482c',
    'editorIndentGuide.background1': '#e4dbc7',
    'editorIndentGuide.activeBackground1': '#cbbfa4',
    'editorWidget.background': '#fbf8ef',
    'editorWidget.border': '#d9d2c2',
    'scrollbarSlider.background': '#cbbfa488',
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
