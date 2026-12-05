/** One key, so a first run is remembered without a telemetry call of any kind. */
export const FIRST_RUN_STORAGE_KEY = 'graphver.firstrun.v1';

/**
 * Whether the three-task first run was dismissed before. Any stored record
 * counts: a browser that cannot parse our own value is not worth nagging.
 * A denied store reads as not dismissed; the guide simply shows again.
 */
export function firstRunDismissed(): boolean {
  try {
    return localStorage.getItem(FIRST_RUN_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Remember the dismissal locally. Returns false when the browser refused the
 * write; the caller still hides the guide for this visit, it is just not
 * remembered, which is the honest outcome when storage is denied.
 */
export function dismissFirstRunGuide(now = Date.now()): boolean {
  try {
    localStorage.setItem(FIRST_RUN_STORAGE_KEY, JSON.stringify({ dismissedAt: now }));
    return true;
  } catch {
    return false;
  }
}

export interface FirstRunState {
  /** A saved drawing exists, so the Library has work to reopen. */
  hasSavedDocs: boolean;
  /** A recovery draft was restored, which is the work to continue. */
  hasRecoveredSession: boolean;
  /** The guide was dismissed on an earlier visit. */
  dismissed: boolean;
}

/** The guide belongs to the first run only: no saved work, no recovered draft. */
export function shouldShowFirstRun({ hasSavedDocs, hasRecoveredSession, dismissed }: FirstRunState): boolean {
  return !hasSavedDocs && !hasRecoveredSession && !dismissed;
}
