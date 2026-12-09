import { describe, expect, it } from 'vitest';
import {
  dotIdentifier,
  hasPositions,
  lastGraphBrace,
  positionsBlock,
  writePositions,
  type NodePosition,
} from './graphvizLayout';

const positions: NodePosition[] = [
  { id: 'beta', x: 130.01, y: 14 },
  { id: 'alpha', x: 30.6, y: 14 },
];

describe('lastGraphBrace', () => {
  it('finds the graph closing brace', () => {
    const source = 'digraph {\n  a -> b;\n}\n';
    expect(source[lastGraphBrace(source) as number]).toBe('}');
  });

  it('ignores braces inside quoted labels, comments and HTML labels', () => {
    const source = [
      'digraph {',
      '  // a comment with } in it',
      '  /* and a block } here */',
      '  a [label="a } brace"];',
      '  b [label=<{html}>];',
      '  a -> b;',
      '}',
    ].join('\n');
    expect(lastGraphBrace(source)).toBe(source.length - 1);
  });

  it('does not treat a colour value as a comment', () => {
    const source = 'graph {\n  a [color="#ff0000"];\n}';
    expect(lastGraphBrace(source)).toBe(source.length - 1);
  });

  it('ignores a trailing # comment that contains a brace', () => {
    const source = 'digraph {\n  a; # a } note\n  b [label="x"];\n}';
    expect(lastGraphBrace(source)).toBe(source.length - 1);
  });

  it('keeps comment tokens and braces inside an HTML label as text', () => {
    const source = 'digraph {\n  a [label=<<B>a // b { not a brace }</B>>];\n  a -> b;\n}';
    expect(lastGraphBrace(source)).toBe(source.length - 1);
  });

  it('returns null when the draft has no closing brace', () => {
    expect(lastGraphBrace('digraph {\n  a -> b;')).toBeNull();
    expect(lastGraphBrace('')).toBeNull();
  });
});

describe('dotIdentifier', () => {
  it('leaves plain and numeric ids alone', () => {
    expect(dotIdentifier('alphaNode')).toBe('alphaNode');
    expect(dotIdentifier('_a1')).toBe('_a1');
    expect(dotIdentifier('42')).toBe('42');
    expect(dotIdentifier('-1.5')).toBe('-1.5');
  });

  it('quotes anything Graphviz would read as an operator or a break', () => {
    expect(dotIdentifier('hello world')).toBe('"hello world"');
    expect(dotIdentifier('a-b')).toBe('"a-b"');
    expect(dotIdentifier('say "hi"')).toBe('"say \\"hi\\""');
    // DOT keeps a backslash as written (only \" is an escape), so a name with
    // one backslash is not the same node as a name with two.
    expect(dotIdentifier('a\\b')).toBe('"a\\b"');
  });

  it('quotes DOT keywords, which are case-insensitive and cannot be bare ids', () => {
    for (const word of ['strict', 'graph', 'digraph', 'node', 'edge', 'subgraph', 'Node']) {
      expect(dotIdentifier(word)).toBe(`"${word}"`);
    }
    expect(dotIdentifier('nodes')).toBe('nodes');
  });
});

describe('positionsBlock', () => {
  it('pins every node in a stable order and keeps values in points', () => {
    const block = positionsBlock(positions);
    expect(block).toContain('graph [inputscale=72];');
    const alpha = block.indexOf('alpha [pos="30.6,14.0!", pin=true];');
    const beta = block.indexOf('beta [pos="130.0,14.0!", pin=true];');
    expect(alpha).toBeGreaterThan(-1);
    expect(beta).toBeGreaterThan(alpha);
  });

  it('indents every line for the insertion point', () => {
    const block = positionsBlock([{ id: 'a', x: 1, y: 2 }], '    ');
    for (const line of block.split('\n')) expect(line.startsWith('    ')).toBe(true);
  });
});

describe('writePositions', () => {
  it('inserts the block above the closing brace, indented with it', () => {
    const source = 'digraph {\n  a -> b;\n}\n';
    const written = writePositions(source, positions);
    expect(written).not.toBeNull();
    const next = written!.source;
    expect(next.startsWith('digraph {\n  a -> b;\n')).toBe(true);
    expect(next).toContain('  // graphver:positions begin');
    expect(next.trimEnd().endsWith('}')).toBe(true);
    expect(written!.edit.from).toBe(written!.edit.to);
    expect(next.slice(0, written!.edit.from) + written!.edit.text + source.slice(written!.edit.from)).toBe(next);
  });

  it('replaces an existing block instead of stacking another', () => {
    const first = writePositions('digraph {\n  a;\n}', positions)!.source;
    const moved = writePositions(first, [{ id: 'beta', x: 200, y: 40 }])!.source;
    expect(moved.match(/graphver:positions begin/g)).toHaveLength(1);
    expect(moved).not.toContain('alpha [pos=');
    expect(moved).toContain('beta [pos="200.0,40.0!", pin=true];');
    expect(moved.startsWith('digraph {\n  a;\n')).toBe(true);
  });

  it('keeps the edit range on the block so a live editor can patch only it', () => {
    const first = writePositions('digraph {\n  a;\n}', positions)!.source;
    const written = writePositions(first, [{ id: 'beta', x: 200, y: 40 }])!;
    expect(first.slice(written.edit.from, written.edit.to)).toContain('graphver:positions begin');
    expect(first.slice(written.edit.from, written.edit.to)).toContain('graphver:positions end');
  });

  it('handles a one-line graph without swallowing the brace', () => {
    const written = writePositions('digraph { a -> b; }', positions);
    expect(written).not.toBeNull();
    expect(written!.source).toContain('graphver:positions end');
    expect(written!.source.trimEnd().endsWith('}')).toBe(true);
    expect(lastGraphBrace(written!.source)).not.toBeNull();
  });

  it('refuses a draft with nowhere to put the block', () => {
    expect(writePositions('digraph { a -> b;', positions)).toBeNull();
    expect(writePositions('digraph {}', [])).toBeNull();
  });

  it('marks the source as positioned, so the engine can pick neato', () => {
    expect(hasPositions('digraph { a; }')).toBe(false);
    expect(hasPositions(writePositions('digraph { a; }', positions)!.source)).toBe(true);
  });

  it('does not mistake marker text in a label for a generated block', () => {
    const source = 'digraph {\n  a [label="graphver:positions begin"];\n}';
    expect(hasPositions(source)).toBe(false);
    const written = writePositions(source, [{ id: 'a', x: 1, y: 2 }])!;
    expect(written.source).toContain('graphver:positions begin');
    const markers = written.source.split('\n').filter((line) => line.trim() === '// graphver:positions begin');
    expect(markers).toHaveLength(1);
  });

  it('does not mistake a documented example inside a block comment for a block', () => {
    const source = [
      'digraph {',
      '  /*',
      '  // graphver:positions begin',
      '  // graphver:positions end',
      '  */',
      '  a;',
      '}',
    ].join('\n');
    expect(hasPositions(source)).toBe(false);
    const written = writePositions(source, [{ id: 'a', x: 1, y: 2 }])!;
    // The documentation stays, and one real block is added.
    expect(written.source).toContain('  // graphver:positions begin\n  // graphver:positions end');
    const markers = written.source.split('\n').filter((line) => line.trim() === '// graphver:positions begin');
    expect(markers).toHaveLength(2);
  });

  it('skips an indented # comment that happens to contain a quote', () => {
    const source = [
      'digraph {',
      '  a;',
      '  # note: 5" pipe }',
      '  // graphver:positions begin',
      '  a [pos="1.0,2.0!", pin=true];',
      '  // graphver:positions end',
      '}',
    ].join('\n');
    expect(hasPositions(source)).toBe(true);
    expect(writePositions(source, [{ id: 'a', x: 3, y: 4 }])!.source.match(/graphver:positions begin/g)).toHaveLength(1);
  });
});
