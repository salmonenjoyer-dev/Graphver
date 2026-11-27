import { describe, expect, it } from 'vitest';
import { markdownToMermaid } from './mindmap';

function bodyLines(source: string): string[] {
  return markdownToMermaid(source).split('\n').slice(2);
}

describe('markdownToMermaid', () => {
  it('keeps equally indented bullets as siblings', () => {
    const lines = bodyLines('# Root\n- A\n- B');
    expect(lines).toHaveLength(2);
    expect(lines[0].indexOf('A')).toBe(4);
    expect(lines[1].indexOf('B')).toBe(4);
  });

  it('keeps a section heading under the root after a list item', () => {
    const lines = bodyLines('# Root\n- Intro\n## Section');
    expect(lines).toHaveLength(2);
    expect(lines[0].trim()).toBe('Intro');
    expect(lines[1].trim()).toBe('Section');
    expect(lines[0].indexOf('Intro')).toBe(4);
    expect(lines[1].indexOf('Section')).toBe(4);
  });

  it('nests deeper headings under the preceding deeper heading', () => {
    const lines = bodyLines('# Root\n## Section\n### Subsection');
    expect(lines[0].trim()).toBe('Section');
    expect(lines[0].indexOf('Section')).toBe(4);
    expect(lines[1].trim()).toBe('Subsection');
    expect(lines[1].indexOf('Subsection')).toBe(6);
  });

  it('recovers the right depth after skipped heading levels', () => {
    const lines = bodyLines('# Root\n### Deep\n## Section\n#### Deeper');
    expect(lines.map((line) => line.indexOf(line.trim()))).toEqual([4, 4, 6]);
  });

  it('keeps sibling sections siblings after a subsection', () => {
    const lines = bodyLines('# Root\n## A\n### B\n## C');
    expect(lines.map((line) => line.indexOf(line.trim()))).toEqual([4, 6, 4]);
  });
});
