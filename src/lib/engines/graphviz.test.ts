import { describe, expect, it } from 'vitest';
import { renderGraphviz } from './graphviz';

/**
 * The arranging feature switches a positioned drawing from `dot` to `neato`,
 * because only `neato` honours `pos`. These checks hold the drawing's structure
 * to what `dot` drew: clusters keep their boxes, and record fields keep the
 * orientation `rankdir=LR` gives them, so a drag does not silently redraw the
 * diagram around the moved node.
 */

const CLUSTER = `digraph G {
  rankdir=LR;
  subgraph cluster_shop {
    label="Shop";
    customer [label="Customer"];
    order [label="Order"];
  }
  customer -> order;
}`;

const RECORD = `digraph G {
  rankdir=LR;
  r [shape=record, label="{left|right}"];
  s [label="S"];
  r -> s;
}`;

function withPositions(source: string, block: string): string {
  return `${source.replace(/\n}\s*$/, '')}\n${block}}`;
}

function recordSize(svg: string, title: string): { width: number; height: number } | null {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  for (const node of Array.from(doc.querySelectorAll('g.node'))) {
    if (node.querySelector('title')?.textContent !== title) continue;
    const points = node.querySelector('polygon')?.getAttribute('points') ?? '';
    const pairs = points
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(',').map(Number));
    if (pairs.length === 0) return null;
    const xs = pairs.map(([x]) => x);
    const ys = pairs.map(([, y]) => y);
    return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }
  return null;
}

describe('renderGraphviz', () => {
  it('keeps cluster boxes when pinned positions select neato', async () => {
    const plain = await renderGraphviz(CLUSTER);
    expect(plain.match(/class="cluster"/g) ?? []).toHaveLength(1);

    const arranged = await renderGraphviz(
      withPositions(
        CLUSTER,
        '  graph [inputscale=72];\n  customer [pos="0,0!", pin=true];\n  order [pos="100,0!", pin=true];\n',
      ),
    );
    expect(arranged.match(/class="cluster"/g) ?? []).toHaveLength(1);
  });

  it('keeps record field orientation when pinned positions select neato', async () => {
    const plain = await renderGraphviz(RECORD);
    const arranged = await renderGraphviz(
      withPositions(
        RECORD,
        '  graph [inputscale=72];\n  r [pos="0,0!", pin=true];\n  s [pos="100,0!", pin=true];\n',
      ),
    );

    const before = recordSize(plain, 'r');
    const after = recordSize(arranged, 'r');
    expect(before).not.toBeNull();
    expect(after).not.toBeNull();
    expect(before!.width).toBeGreaterThan(before!.height);
    expect(after!.width).toBeGreaterThan(after!.height);
    expect(Math.abs(after!.width - before!.width)).toBeLessThan(10);
  });
});
