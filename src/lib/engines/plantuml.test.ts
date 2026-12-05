import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapServiceLine, renderPlantuml, withSheetSkin } from './plantuml';
import { isAbortError, RenderError } from './errors';

async function until(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100 && !check(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function pendingFetch() {
  const signals: AbortSignal[] = [];
  const fetchStub = vi.fn((_url: string, init?: RequestInit) => {
    const signal = init?.signal;
    if (!signal) throw new Error('the request must carry an abort signal');
    signals.push(signal);
    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          resolve(
            new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', {
              headers: { 'content-type': 'image/svg+xml' },
            }),
          ),
        20,
      );
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    });
  });
  return { fetchStub, signals };
}

describe('renderPlantuml cancellation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('aborts the superseded request and lets the current one finish', async () => {
    const superseded = new AbortController();
    const current = new AbortController();
    const { fetchStub, signals } = pendingFetch();
    vi.stubGlobal('fetch', fetchStub);

    const stale = renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example', {
      signal: superseded.signal,
    });
    const fresh = renderPlantuml('@startuml\nA -> C\n@enduml', 'https://plantuml.example', {
      signal: current.signal,
    });
    await until(() => signals.length === 2);

    superseded.abort();
    const staleFailure: unknown = await stale.then(
      () => null,
      (error: unknown) => error,
    );
    await expect(fresh).resolves.toMatchObject({ server: 'https://plantuml.example' });

    expect(isAbortError(staleFailure)).toBe(true);
    expect(staleFailure).not.toBeInstanceOf(RenderError);
    expect(signals.filter((signal) => signal.aborted)).toHaveLength(1);
  });

  it('rejects with the caller signal when only one request is cancelled', async () => {
    const controller = new AbortController();
    const { fetchStub, signals } = pendingFetch();
    vi.stubGlobal('fetch', fetchStub);

    const pending = renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example', {
      signal: controller.signal,
    });
    await until(() => signals.length === 1);
    controller.abort();

    const failure: unknown = await pending.then(
      () => null,
      (error: unknown) => error,
    );
    expect(isAbortError(failure)).toBe(true);
  });
});

describe('mapServiceLine', () => {
  it('maps service lines back below the inserted skin', () => {
    const source = '@startuml\ntitle X\nA -> B\n@enduml';
    const serviceLine = withSheetSkin(source).split('\n').indexOf('A -> B') + 1;
    expect(mapServiceLine(source, serviceLine)).toBe(3);
  });

  it('leaves lines before the skin unchanged', () => {
    const source = '@startuml\ntitle X\nA -> B\n@enduml';
    expect(mapServiceLine(source, 1)).toBe(1);
  });

  it('maps a source without @start after the prepended skin', () => {
    const source = 'A -> B';
    const serviceLine = withSheetSkin(source).split('\n').indexOf('A -> B') + 1;
    expect(mapServiceLine(source, serviceLine)).toBe(1);
  });
});
