import { describe, expect, it } from 'vitest';
import { hasUnsavedSource, replacementAsks, type BenchSource } from './replacement';

const savedDocument: BenchSource = {
  code: 'graph TD\n  A --> B',
  format: 'mermaid',
  codeLanguage: 'java',
};

describe('source replacement guard', () => {
  it('replaces a clean source without asking', () => {
    expect(replacementAsks(savedDocument, savedDocument, false)).toBe(false);
  });

  it('asks before a dirty example is replaced', () => {
    const editedExample: BenchSource = {
      code: 'graph TD\n  A --> C',
      format: 'mermaid',
      codeLanguage: 'java',
    };
    expect(hasUnsavedSource(editedExample, savedDocument)).toBe(true);
    expect(replacementAsks(editedExample, savedDocument, false)).toBe(true);
  });

  it('asks before a dirty saved document is replaced', () => {
    const editedDocument: BenchSource = { ...savedDocument, code: 'graph TD\n  A --> C' };
    expect(replacementAsks(editedDocument, savedDocument, false)).toBe(true);
  });

  it('asks for recovered work even while it still matches the text that was loaded', () => {
    expect(hasUnsavedSource(savedDocument, savedDocument)).toBe(false);
    expect(replacementAsks(savedDocument, savedDocument, true)).toBe(true);
  });

  it('counts a changed format as unsaved work', () => {
    expect(replacementAsks({ ...savedDocument, format: 'graphviz' }, savedDocument, false)).toBe(true);
  });

  it('counts a changed source language only while the code format is active', () => {
    const codeDocument: BenchSource = { code: 'const answer = 42', format: 'code', codeLanguage: 'java' };
    expect(replacementAsks({ ...codeDocument, codeLanguage: 'python' }, codeDocument, false)).toBe(true);
    expect(replacementAsks({ ...savedDocument, codeLanguage: 'python' }, savedDocument, false)).toBe(false);
  });
});
