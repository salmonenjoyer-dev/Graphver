import { describe, expect, it } from 'vitest';
import { FORMATS, FORMAT_ORDER } from './formats';
import { FORMAT_IDS } from './types';
import {
  conversionDisclosure,
  drawingNotices,
  rendererDisclosure,
  syntaxDoc,
} from './disclosure';

describe('syntax documentation', () => {
  it('links every format to its official syntax reference', () => {
    for (const id of FORMAT_IDS) {
      const doc = syntaxDoc(id);
      expect(doc.href, id).toMatch(/^https:\/\//);
      expect(doc.label.length, id).toBeGreaterThan(0);
    }
    expect(syntaxDoc('plantuml')).toEqual({
      label: 'PlantUML language guide',
      href: 'https://plantuml.com/guide',
    });
    expect(syntaxDoc('mermaid').href).toBe('https://mermaid.js.org/intro/syntax-reference.html');
    expect(syntaxDoc('graphviz').href).toBe('https://graphviz.org/doc/info/lang.html');
  });

  it('uses the selected source language for code', () => {
    expect(syntaxDoc('code', 'python').href).toBe('https://docs.python.org/3/tutorial/classes.html');
    expect(syntaxDoc('code', 'typescript').href).toBe(
      'https://www.typescriptlang.org/docs/handbook/2/classes.html',
    );
    // The starter is Java, and an unknown language must still link somewhere honest.
    expect(syntaxDoc('code')).toEqual(syntaxDoc('code', 'java'));
    expect(syntaxDoc('code', 'cobol')).toEqual(syntaxDoc('code', 'java'));
  });

  it('gives each format a distinct reference label', () => {
    const labels = FORMAT_ORDER.map((id) => syntaxDoc(id, FORMATS[id].codeLanguage).label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('renderer disclosure', () => {
  it('says a PlantUML drawing is sent to a server', () => {
    expect(rendererDisclosure('plantuml', 'plantuml.com')).toBe(
      'Drawn by PlantUML at plantuml.com; the source is sent to that server.',
    );
  });

  it('does not claim a host it does not know', () => {
    expect(rendererDisclosure('plantuml', null)).toBe(
      'Drawn by PlantUML at the configured server; the source is sent to that server.',
    );
  });

  it('names the in-browser renderer for local formats', () => {
    expect(rendererDisclosure('mermaid')).toBe('Drawn in your browser by Mermaid.');
    expect(rendererDisclosure('graphviz')).toBe(
      'Drawn in your browser by Graphviz compiled to WebAssembly.',
    );
    expect(rendererDisclosure('json')).toBe(
      'Drawn in your browser by Mermaid, after Graphver converts the source.',
    );
  });
});

describe('conversion disclosure', () => {
  it('is absent for formats that are drawn as written', () => {
    expect(conversionDisclosure('plantuml')).toBeNull();
    expect(conversionDisclosure('mermaid')).toBeNull();
    expect(conversionDisclosure('graphviz')).toBeNull();
  });

  it('states the limits of every derived format without claiming fidelity', () => {
    for (const id of FORMAT_IDS) {
      if (FORMATS[id].engine !== 'derived') continue;
      expect(conversionDisclosure(id), id).toBeTruthy();
    }
    expect(conversionDisclosure('csv')).toContain('at most 60 rows');
    expect(conversionDisclosure('sql')).toContain('CREATE TABLE');
    expect(conversionDisclosure('dbml')).toContain('Ref');
    expect(conversionDisclosure('markdown')).toContain('headings and list items');
    expect(conversionDisclosure('code')).toContain('heuristic');
  });
});

describe('drawing notices', () => {
  it('puts the renderer, the conversion and the render notes in reading order', () => {
    const notices = drawingNotices('sql', {
      serverHost: null,
      notes: ['Showing the first 24 of 30 tables.'],
    });
    expect(notices).toEqual([
      { kind: 'renderer', text: 'Drawn in your browser by Mermaid, after Graphver converts the source.' },
      {
        kind: 'conversion',
        text: 'Read from CREATE TABLE statements in your browser. Tables, columns and REFERENCES relations are drawn; other statements are not.',
      },
      { kind: 'limit', text: 'Showing the first 24 of 30 tables.' },
    ]);
  });

  it('keeps every non-fatal render note as its own readable line', () => {
    const notes = ['Tree stopped at 240 nodes; the rest of the document is not drawn.', 'Showing the first 60 of 90 rows.'];
    expect(drawingNotices('json', { notes }).filter((notice) => notice.kind === 'limit').map((notice) => notice.text)).toEqual(
      notes,
    );
  });
});
