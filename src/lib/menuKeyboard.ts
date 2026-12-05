/**
 * Keyboard rules shared by the format listbox and the export menu.
 *
 * The components own focus and rendering; these functions own the decisions so
 * the WAI-ARIA APG behaviour can be tested without a DOM.
 */

/** APG listboxes >7 options recommend type-ahead; a pause starts a new query. */
export const TYPE_AHEAD_WINDOW_MS = 600;

export interface TypeAheadState {
  query: string;
  at: number;
}

export type NavigationKey = 'ArrowDown' | 'ArrowUp' | 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End';

export const NAVIGATION_KEYS: readonly NavigationKey[] = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];

export function isNavigationKey(key: string): key is NavigationKey {
  return (NAVIGATION_KEYS as readonly string[]).includes(key);
}

/**
 * Extend or start a type-ahead query. Returns null for keys that are not
 * printable characters — Space selects in both popovers, so it never searches.
 * A repeated character collapses to one letter so it cycles the matches
 * instead of building a query like "mm" that can never match.
 */
export function nextTypeAheadState(previous: TypeAheadState | null, key: string, now: number): TypeAheadState | null {
  if (key.length !== 1 || key.trim() === '') return null;
  if (!previous || now - previous.at > TYPE_AHEAD_WINDOW_MS) return { query: key, at: now };
  const repeated = [...previous.query].every((character) => character.toLowerCase() === key.toLowerCase());
  return { query: repeated ? key : previous.query + key, at: now };
}

/**
 * Index of the next option whose label starts with the query, searching after
 * `currentIndex` and wrapping. Starting after the current option is what makes
 * repeated presses cycle the matches.
 */
export function typeAheadIndex(labels: readonly string[], query: string, currentIndex: number): number | null {
  if (labels.length === 0 || query === '') return null;
  const needle = query.toLowerCase();
  for (let offset = 1; offset <= labels.length; offset += 1) {
    const index = (currentIndex + offset + labels.length) % labels.length;
    if (labels[index].toLowerCase().startsWith(needle)) return index;
  }
  return null;
}

/**
 * Index of the next enabled item for an APG navigation key, skipping disabled
 * items and wrapping at both ends. A current index of -1 means nothing is
 * focused yet, so Down/Right start at the first item and Up/Left at the last.
 */
export function nextEnabledIndex(enabled: readonly boolean[], currentIndex: number, key: NavigationKey): number | null {
  const total = enabled.length;
  const first = enabled.indexOf(true);
  if (first === -1) return null;
  const last = enabled.lastIndexOf(true);
  if (key === 'Home') return first;
  if (key === 'End') return last;
  const forward = key === 'ArrowDown' || key === 'ArrowRight';
  if (currentIndex < 0 || currentIndex >= total) return forward ? first : last;
  let index = currentIndex;
  for (let step = 0; step < total; step += 1) {
    index = (index + (forward ? 1 : -1) + total) % total;
    if (enabled[index]) return index;
  }
  return null;
}
