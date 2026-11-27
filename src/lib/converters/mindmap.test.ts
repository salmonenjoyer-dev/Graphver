import { describe, expect, it } from 'vitest';
import { markdownToMermaid } from './mindmap';

function bodyLines(source: string): string[] {
  return markdownToMermaid(source).split('\n').slice(2);
}

describe('markdownToMermaid', () => {
  it('keeps equally indented bullets as siblings', () => {
    const lines = bodyLines('# Root\n- A\n- B');
    expect(lines).toEqual(['    n1[A]', '    n2[B]']);
  });

  it('keeps a section heading under the root after a list item', () => {
    const lines = bodyLines('# Root\n- Intro\n## Section');
    expect(lines).toEqual(['    n1[Intro]', '    n2[Section]']);
  });

  it('nests deeper headings under the preceding deeper heading', () => {
    const lines = bodyLines('# Root\n## Section\n### Subsection');
    expect(lines).toEqual(['    n1[Section]', '      n2[Subsection]']);
  });

  it('recovers the right depth after skipped heading levels', () => {
    const lines = bodyLines('# Root\n### Deep\n## Section\n#### Deeper');
    expect(lines.map((line) => line.indexOf(line.trim()))).toEqual([4, 4, 6]);
  });

  it('keeps sibling sections siblings after a subsection', () => {
    const lines = bodyLines('# Root\n## A\n### B\n## C');
    expect(lines.map((line) => line.indexOf(line.trim()))).toEqual([4, 6, 4]);
  });

  it('renders reserved words as labels instead of a new diagram', () => {
    const text = markdownToMermaid('# Root\n- mindmap');
    expect(text).toBe('mindmap\n  n0((Root))\n    n1[mindmap]');
  });

  it('skips fenced code blocks when building the outline', () => {
    const lines = bodyLines('# Root\n```\n# Fake\n- Hidden\n```\n## Real\n- A\n~~~\n- Also hidden\n~~~\n- B');
    expect(lines).toEqual(['    n1[Real]', '      n2[A]', '      n3[B]']);
  });

  it('does not treat inline code as a fence opener', () => {
    const lines = bodyLines('# Root\n```inline```\n## Visible');
    expect(lines).toEqual(['    n1[Visible]']);
  });

  it('does not close a fence on a marker with trailing text', () => {
    const lines = bodyLines('# Root\n```text\n```not-close\n# Hidden\n```\n## Visible');
    expect(lines).toEqual(['    n1[Visible]']);
  });

  it('recognizes a fenced block opened after a list marker', () => {
    const lines = bodyLines('# Root\n- ```ts\n  x\n  ```\n## Next');
    expect(lines).toEqual(['    n1[Next]']);
  });

  it('ends a list-contained fence when the list item ends', () => {
    const lines = bodyLines('# Root\n- Example\n  ```text\n  sample\n\n# Next');
    expect(lines).toEqual(['    n1[Example]', '    n2[Next]']);
  });

  it('does not treat a tab-indented line as a fence opener', () => {
    const lines = bodyLines('# Root\n\n\t```\n\n## Next');
    expect(lines).toEqual(['    n1[Next]']);
  });

  it('limits top-level closing fence indentation', () => {
    const lines = bodyLines('# Root\n```\n    ```\n# Example\n```\n# Actual');
    expect(lines).toEqual(['    n1[Actual]']);
  });

  it('ends a list fence at a sibling list item', () => {
    const lines = bodyLines('# Root\n- ```\n  code\n - Visible\n# Tail');
    expect(lines).toEqual(['    n1[Visible]', '    n2[Tail]']);
  });
});
