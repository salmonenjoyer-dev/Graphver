import { describe, expect, it } from 'vitest';
import { treeToMermaid, valueToTree } from './tree';

describe('treeToMermaid', () => {
  it('escapes double quotes as Mermaid entities', () => {
    expect(treeToMermaid({ label: 'say "hi"', children: [] })).toContain('say #quot;hi#quot;');
  });
});

describe('valueToTree', () => {
  it('formats dates as ISO scalars', () => {
    const tree = valueToTree(new Date('2020-01-02T03:04:05.000Z'), 'document', []);
    expect(tree.children[0].label).toContain('2020-01-02T03:04:05.000Z');
  });

  it('reports depth truncation once', () => {
    let value: unknown = 'leaf';
    for (let depth = 0; depth < 30; depth += 1) value = { child: value };
    const notes: string[] = [];
    valueToTree(value, 'document', notes);
    expect(notes.filter((note) => note.includes('depth 24'))).toHaveLength(1);
  });
});
