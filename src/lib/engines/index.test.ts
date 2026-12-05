import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAbortError, RenderError, renderDiagram } from './index';

describe('renderDiagram cancellation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects a cancelled render as an abort, not as a drawing failure', async () => {
    const controller = new AbortController();
    controller.abort();

    const failure: unknown = await renderDiagram('plantuml', 'A -> B', { signal: controller.signal }).then(
      () => null,
      (error: unknown) => error,
    );

    expect(isAbortError(failure)).toBe(true);
    expect(failure).not.toBeInstanceOf(RenderError);
  });

  it('does not fetch for a render that was cancelled before it started', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    const controller = new AbortController();
    controller.abort();

    await renderDiagram('plantuml', 'A -> B', { signal: controller.signal }).catch(() => undefined);

    expect(fetchStub).not.toHaveBeenCalled();
  });
});
