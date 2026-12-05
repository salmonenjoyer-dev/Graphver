import type { FormatId } from '../types';

/**
 * A failure the sheet can explain. `retryable` is true only when asking the
 * same source to render again could plausibly succeed: a timeout, a dropped
 * connection, an unexpected status or a response that was not the drawing.
 * Parse errors in the user's own source are not retryable.
 */
export class RenderError extends Error {
  line: number | null;
  format: FormatId;
  retryable: boolean;

  constructor(message: string, format: FormatId, line: number | null = null, retryable = false) {
    super(message);
    this.name = 'RenderError';
    this.format = format;
    this.line = line;
    this.retryable = retryable;
  }
}

/**
 * Cancellation is not a failure. A render that is superseded, unapproved or
 * unmounted rejects with an abort, and the sheet stays quiet instead of
 * flashing an error the user has already typed past.
 */
export function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

/** Reject a render that was cancelled before (or during) its engine work. */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  throw abortReason(signal);
}

/** The reason an aborted signal should reject with, always an Error. */
export function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new DOMException('The render was cancelled.', 'AbortError');
}
