/**
 * Render engines are downloaded only when a document needs one. Browsers cache
 * a rejected dynamic import for the life of the page, so the loader keeps its
 * own cache and drops it on failure; that is what makes the sheet's "Try again"
 * action able to fetch the chunk again.
 */

export class EngineLoadError extends Error {
  readonly engine: string;

  constructor(engine: string, cause: unknown) {
    super(`The ${engine} renderer could not be downloaded. Check your connection, then try again.`);
    this.name = 'EngineLoadError';
    this.engine = engine;
    this.cause = cause;
  }
}

/** Load one engine module, on first use, and reuse it for later renders. */
export function lazyModule<T>(engine: string, load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;

  return () => {
    if (pending) return pending;

    const attempt = load().then((module) => {
      if (!module) throw new Error('The module resolved without loading.');
      return module;
    });
    pending = attempt.catch((cause: unknown) => {
      pending = null;
      throw cause instanceof EngineLoadError ? cause : new EngineLoadError(engine, cause);
    });
    return pending;
  };
}

const CHUNK_LOAD = /dynamically imported module|module script failed|unable to preload/i;

/**
 * Browsers word a failed chunk download differently. A renderer's own syntax
 * errors must stay ordinary errors so the sheet keeps its line diagnostics.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return CHUNK_LOAD.test(message);
}
