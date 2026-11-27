import { describe, expect, it } from 'vitest';
import { detectFormat } from './detect';

describe('detectFormat', () => {
  it('detects named and quoted graph names', () => {
    expect(detectFormat('digraph pipeline { a -> b }')?.id).toBe('graphviz');
    expect(detectFormat('digraph "G" { a -> b }')?.id).toBe('graphviz');
    expect(detectFormat('strict graph { a -- b }')?.id).toBe('graphviz');
  });

  it('does not classify rankdir inside SQL as Graphviz', () => {
    expect(detectFormat("CREATE TABLE settings (value text DEFAULT 'rankdir=LR');")?.id).toBe('sql');
  });

  it('detects JSON before a rankdir-shaped string', () => {
    expect(detectFormat('{"label": "rankdir=LR"}')?.id).toBe('json');
  });

  it('requires a starter boundary for Mermaid', () => {
    expect(detectFormat('pie title Sales')?.id).toBe('mermaid');
    expect(detectFormat('piece,price\n1,2')?.id).toBe('csv');
  });

  it('detects graph TB as Mermaid, not Graphviz', () => {
    expect(detectFormat('graph TB\n  A --> B')?.id).toBe('mermaid');
    expect(detectFormat('digraph pipeline { a -> b }')?.id).toBe('graphviz');
  });

  it('detects versioned Mermaid state diagrams', () => {
    expect(detectFormat('stateDiagram-v2\n  [*] --> Draft')?.id).toBe('mermaid');
  });

  it('detects Go type declarations', () => {
    expect(detectFormat('package main\n\ntype User struct {\n  Name string\n}')?.id).toBe('code');
    expect(detectFormat('type Reader interface{ Read() }')?.id).toBe('code');
  });
});
