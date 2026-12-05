import { describe, expect, it, vi } from 'vitest';
import { EngineLoadError, isChunkLoadError, lazyModule } from './lazy';

interface FakeEngine {
  render: () => string;
}

const engine: FakeEngine = { render: () => '<svg />' };

describe('lazyModule', () => {
  it('downloads the engine once and shares the module between renders', async () => {
    let settle: (module: FakeEngine) => void = () => {};
    const load = vi.fn(
      () =>
        new Promise<FakeEngine>((resolve) => {
          settle = resolve;
        }),
    );
    const importEngine = lazyModule('Mermaid', load);

    const first = importEngine();
    const second = importEngine();
    settle(engine);

    await expect(first).resolves.toBe(engine);
    await expect(second).resolves.toBe(engine);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed download instead of caching the failure', async () => {
    let attempts = 0;
    const load = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Failed to fetch dynamically imported module: /assets/graphviz.js');
      return engine;
    });
    const importEngine = lazyModule('Graphviz', load);

    await expect(importEngine()).rejects.toBeInstanceOf(EngineLoadError);
    await expect(importEngine()).resolves.toBe(engine);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('names the engine in the message so the sheet can say what failed', async () => {
    const load = vi.fn(async (): Promise<FakeEngine> => {
      throw new Error('Failed to fetch dynamically imported module: /assets/graphviz.js');
    });
    const importEngine = lazyModule('Graphviz', load);

    await expect(importEngine()).rejects.toThrow(/Graphviz.*could not be downloaded/);
    await expect(importEngine()).rejects.toThrow(/try again/i);
  });

  it('treats a module that resolves without loading as a failed download', async () => {
    const load = vi.fn(async () => undefined as unknown as FakeEngine);
    const importEngine = lazyModule('Mermaid', load);

    await expect(importEngine()).rejects.toBeInstanceOf(EngineLoadError);
  });
});

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://graphver.example/assets/mermaid.js',
    'error loading dynamically imported module',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/graphviz.css',
  ])('recognises a browser chunk-load failure: %s', (message) => {
    expect(isChunkLoadError(new Error(message))).toBe(true);
  });

  it('leaves a diagram syntax error alone', () => {
    expect(isChunkLoadError(new Error('Parse error on line 3: expected -->'))).toBe(false);
    expect(isChunkLoadError(new Error('The PlantUML service returned 500.'))).toBe(false);
  });
});
