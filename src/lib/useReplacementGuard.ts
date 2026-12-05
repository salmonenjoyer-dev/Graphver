import { useCallback, useEffect, useRef, useState } from 'react';

/** One source-replacing action waiting for the user's decision. */
export interface ReplacementRequest {
  /** Named in the prompt: an example title, a saved drawing, or a share link. */
  target: string;
  /** Swap the source. Runs only when the user allows the replacement. */
  open: () => void;
  /** Undo what the request itself displaced while it waited, e.g. restore a URL. */
  abandon?: () => void;
}

export interface ReplacementGuard {
  /** The replacement that is asking right now, if any. */
  pending: ReplacementRequest | null;
  /** Open now when the bench is clean, otherwise ask before opening. */
  request: (request: ReplacementRequest) => void;
  /** The user chose discard (or saved first): run the pending replacement. */
  proceed: () => void;
  /** The user chose cancel: drop the request and leave the bench untouched. */
  cancel: () => void;
}

/**
 * The one gate every source-replacing action goes through. The decision itself
 * lives with the caller (see replacementAsks); this hook only holds the pending
 * action so a prompt cannot run a path that a clean bench would run directly.
 */
export function useReplacementGuard(asks: boolean): ReplacementGuard {
  const [pending, setPending] = useState<ReplacementRequest | null>(null);
  const pendingRef = useRef<ReplacementRequest | null>(null);
  const asksRef = useRef(asks);

  useEffect(() => {
    asksRef.current = asks;
  }, [asks]);

  const request = useCallback((next: ReplacementRequest) => {
    if (!asksRef.current) {
      next.open();
      return;
    }
    pendingRef.current = next;
    setPending(next);
  }, []);

  const proceed = useCallback(() => {
    const next = pendingRef.current;
    if (!next) return;
    pendingRef.current = null;
    setPending(null);
    next.open();
  }, []);

  const cancel = useCallback(() => {
    const next = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    next?.abandon?.();
  }, []);

  return { pending, request, proceed, cancel };
}
