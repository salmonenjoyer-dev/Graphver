import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  loaded: [] as string[],
  failure: null as 'mermaid' | 'graphviz' | 'plantuml' | null,
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g class="node"><title>a</title></g><path class="flowchart-link" d="M0 0L1 1"/></svg>',
}));

/**
 * The engine modules are mocked so the test can see which dynamic imports a
 * render actually starts. `doMock` plus `resetModules` gives every test a fresh
 * module graph, so "the engine was already loaded" does not leak between tests.
 */
beforeEach(() => {
  vi.resetModules();
  state.loaded.length = 0;
  state.failure = null;

  vi.doMock('./mermaid', () => {
    if (state.failure === 'mermaid') throw new Error('Failed to fetch dynamically imported module: /assets/mermaid.js');
    state.loaded.push('mermaid');
    return { renderMermaid: async () => state.svg };
  });
  vi.doMock('./graphviz', () => {
    if (state.failure === 'graphviz') throw new Error('Failed to fetch dynamically imported module: /assets/graphviz.js');
    state.loaded.push('graphviz');
    return { renderGraphviz: async () => state.svg };
  });
  vi.doMock('./plantuml', () => {
    if (state.failure === 'plantuml') throw new Error('Failed to fetch dynamically imported module: /assets/plantuml.js');
    state.loaded.push('plantuml');
    return { renderPlantuml: async () => ({ svg: state.svg, server: 'https://www.plantuml.com/plantuml' }) };
  });
});

describe('renderDiagram engine loading', () => {
  it('downloads only Mermaid for a Mermaid document', async () => {
    const { renderDiagram } = await import('./index');

    const result = await renderDiagram('mermaid', 'flowchart LR\n  A --> B');

    expect(state.loaded).toEqual(['mermaid']);
    expect(result.svg).toContain('<svg');
    expect(result.engine).toBe('local');
  });

  it('downloads only Graphviz for a DOT document', async () => {
    const { renderDiagram } = await import('./index');

    await renderDiagram('graphviz', 'digraph { a -> b }');

    expect(state.loaded).toEqual(['graphviz']);
  });

  it('downloads only the server helper for a PlantUML document, no local engine', async () => {
    const { renderDiagram } = await import('./index');

    const result = await renderDiagram('plantuml', '@startuml\nA -> B\n@enduml');

    expect(state.loaded).toEqual(['plantuml']);
    expect(result.engine).toBe('server');
  });

  it('uses Mermaid for derived formats and leaves Graphviz alone', async () => {
    const { renderDiagram } = await import('./index');

    await renderDiagram('json', '{"service":"billing"}');

    expect(state.loaded).toEqual(['mermaid']);
  });

  it('does not download an engine that is already loaded', async () => {
    const { renderDiagram } = await import('./index');

    await renderDiagram('mermaid', 'flowchart LR\n  A --> B');
    await renderDiagram('mermaid', 'flowchart LR\n  B --> C');

    expect(state.loaded).toEqual(['mermaid']);
  });

  it('turns a failed renderer download into a retryable sheet error', async () => {
    state.failure = 'graphviz';
    const { renderDiagram, RenderError } = await import('./index');

    const failure = await renderDiagram('graphviz', 'digraph { a -> b }').catch((cause: unknown) => cause);

    expect(failure).toBeInstanceOf(RenderError);
    expect(failure).toMatchObject({ format: 'graphviz', line: null, retryable: true });
    expect((failure as Error).message).toMatch(/Graphviz.*could not be downloaded/);
  });
});
