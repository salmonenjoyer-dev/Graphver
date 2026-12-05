import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_PLANTUML_SVG_BYTES, mapServiceLine, renderPlantuml, withSheetSkin } from './plantuml';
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

function stalledFetch() {
  const signals: AbortSignal[] = [];
  const fetchStub = vi.fn((_url: string, init?: RequestInit) => {
    const signal = init?.signal;
    if (!signal) throw new Error('the request must carry an abort signal');
    signals.push(signal);
    return new Promise<Response>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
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

  it('turns a stalled request into a retryable timeout', async () => {
    const { fetchStub } = stalledFetch();
    vi.stubGlobal('fetch', fetchStub);

    const failure: unknown = await renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example', {
      timeoutMs: 20,
    }).then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(RenderError);
    expect((failure as RenderError).retryable).toBe(true);
    expect((failure as RenderError).message).toMatch(/did not answer within/);
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });
});

describe('renderPlantuml response bounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stops reading an oversized response at the byte limit', async () => {
    const chunk = new Uint8Array(256 * 1024).fill(65);
    const chunks = 12;
    let pulls = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(stream) {
        pulls += 1;
        if (pulls < chunks) stream.enqueue(chunk);
        else stream.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'image/svg+xml' } })),
    );

    const failure: unknown = await renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example').then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(RenderError);
    expect((failure as RenderError).retryable).toBe(true);
    expect((failure as RenderError).message).toMatch(/larger than/);
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThan(chunks);
    expect(pulls).toBeLessThanOrEqual(Math.ceil(MAX_PLANTUML_SVG_BYTES / chunk.byteLength) + 2);
  });

  it('stops reading a body when the request is cancelled', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull() {
        // A stalled body: nothing arrives until the request is cancelled.
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'image/svg+xml' } })),
    );

    const controller = new AbortController();
    const pending = renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example', {
      signal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    controller.abort();

    const outcome: unknown = await Promise.race([
      pending.then(
        () => 'resolved',
        (error: unknown) => error,
      ),
      new Promise((resolve) => setTimeout(() => resolve('still reading'), 100)),
    ]);

    expect(outcome).not.toBe('still reading');
    expect(isAbortError(outcome)).toBe(true);
    expect(cancelled).toBe(true);
  });

  it('refuses an HTML page without reading the whole body', async () => {
    let cancelled = false;
    let pulls = 0;
    const html = new TextEncoder().encode('<html>this is not a drawing</html>');
    const body = new ReadableStream<Uint8Array>({
      pull(stream) {
        pulls += 1;
        if (pulls < 4) stream.enqueue(html);
        else stream.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })),
    );

    const failure: unknown = await renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example').then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(RenderError);
    expect((failure as RenderError).retryable).toBe(true);
    expect((failure as RenderError).message).toMatch(/HTML page instead of an SVG/);
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThan(4);
  });

  it('reports a wrong status with a retryable message and keeps the detail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream exploded', { status: 503, headers: { 'content-type': 'text/plain' } })),
    );

    const failure: unknown = await renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example').then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(RenderError);
    expect((failure as RenderError).retryable).toBe(true);
    expect((failure as RenderError).message).toContain('503');
    expect((failure as RenderError).message).toContain('upstream exploded');
  });

  it('refuses a body without an SVG element', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('A -> B', { status: 200, headers: { 'content-type': 'text/plain' } })),
    );

    const failure: unknown = await renderPlantuml('@startuml\nA -> B\n@enduml', 'https://plantuml.example').then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(RenderError);
    expect((failure as RenderError).retryable).toBe(true);
    expect((failure as RenderError).message).toMatch(/did not return an SVG drawing/);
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
