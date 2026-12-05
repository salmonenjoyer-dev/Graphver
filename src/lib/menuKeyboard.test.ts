import { describe, expect, it } from 'vitest';
import { FORMATS, FORMAT_ORDER } from './formats';
import {
  TYPE_AHEAD_WINDOW_MS,
  nextEnabledIndex,
  nextTypeAheadState,
  typeAheadIndex,
  type TypeAheadState,
} from './menuKeyboard';

const LABELS = ['PlantUML', 'Mermaid', 'Graphviz', 'JSON', 'YAML', 'TOML', 'XML', 'CSV', 'SQL', 'DBML', 'Markdown', 'Code'];

describe('nextTypeAheadState', () => {
  it('starts a query with a printable character', () => {
    expect(nextTypeAheadState(null, 'm', 1000)).toEqual({ query: 'm', at: 1000 });
  });

  it('ignores keys that are not a single printable character', () => {
    expect(nextTypeAheadState(null, 'Escape', 0)).toBeNull();
    expect(nextTypeAheadState(null, ' ', 0)).toBeNull();
  });

  it('extends the query with a second character typed inside the window', () => {
    expect(nextTypeAheadState({ query: 's', at: 1000 }, 'q', 1200)).toEqual({ query: 'sq', at: 1200 });
  });

  it('drops the old query once the window has passed', () => {
    const at = 1000 + TYPE_AHEAD_WINDOW_MS + 1;
    expect(nextTypeAheadState({ query: 's', at: 1000 }, 'q', at)).toEqual({ query: 'q', at });
  });

  it('keeps a repeated key as a single character so matches can cycle', () => {
    expect(nextTypeAheadState({ query: 'm', at: 1000 }, 'm', 1100)).toEqual({ query: 'm', at: 1100 });
    expect(nextTypeAheadState({ query: 'MM', at: 1000 }, 'm', 1100)).toEqual({ query: 'm', at: 1100 });
  });
});

describe('typeAheadIndex', () => {
  it('moves to the next matching option and wraps around the end', () => {
    expect(typeAheadIndex(LABELS, 'p', 8)).toBe(0);
    expect(typeAheadIndex(LABELS, 'm', 3)).toBe(10);
  });

  it('cycles the matches when the same initial is pressed repeatedly', () => {
    expect(typeAheadIndex(LABELS, 'm', 10)).toBe(1);
    expect(typeAheadIndex(LABELS, 'm', 1)).toBe(10);
  });

  it('matches multiple typed initials', () => {
    expect(typeAheadIndex(LABELS, 'sql', 3)).toBe(8);
    expect(typeAheadIndex(LABELS, 'gr', 0)).toBe(2);
  });

  it('returns null when no option starts with the query', () => {
    expect(typeAheadIndex(LABELS, 'zz', 0)).toBeNull();
  });

  it('starts at the first option when nothing is focused', () => {
    expect(typeAheadIndex(LABELS, 'm', -1)).toBe(1);
  });
});

describe('nextEnabledIndex', () => {
  const all = [true, true, true];

  it('moves down and wraps past the end', () => {
    expect(nextEnabledIndex(all, 0, 'ArrowDown')).toBe(1);
    expect(nextEnabledIndex(all, 2, 'ArrowDown')).toBe(0);
  });

  it('moves up and wraps past the start', () => {
    expect(nextEnabledIndex(all, 0, 'ArrowUp')).toBe(2);
    expect(nextEnabledIndex(all, 2, 'ArrowUp')).toBe(1);
  });

  it('treats left and right as previous and next', () => {
    expect(nextEnabledIndex(all, 1, 'ArrowRight')).toBe(2);
    expect(nextEnabledIndex(all, 1, 'ArrowLeft')).toBe(0);
  });

  it('jumps to the first and last item', () => {
    expect(nextEnabledIndex(all, 1, 'Home')).toBe(0);
    expect(nextEnabledIndex(all, 1, 'End')).toBe(2);
  });

  it('skips disabled items while wrapping', () => {
    const enabled = [true, false, false, true];
    expect(nextEnabledIndex(enabled, 0, 'ArrowDown')).toBe(3);
    expect(nextEnabledIndex(enabled, 3, 'ArrowDown')).toBe(0);
    expect(nextEnabledIndex(enabled, 0, 'ArrowUp')).toBe(3);
  });

  it('starts at an end when no item is focused', () => {
    expect(nextEnabledIndex(all, -1, 'ArrowDown')).toBe(0);
    expect(nextEnabledIndex(all, -1, 'ArrowUp')).toBe(2);
  });

  it('returns null when every item is disabled', () => {
    expect(nextEnabledIndex([false, false], 0, 'ArrowDown')).toBeNull();
    expect(nextEnabledIndex([], 0, 'Home')).toBeNull();
  });
});

describe('format picker keyboard logic', () => {
  const labels = FORMAT_ORDER.map((id) => FORMATS[id].label);

  it('jumps to SQL after typing sql', () => {
    let state: TypeAheadState | null = null;
    let index = 3;
    for (const [offset, key] of ['s', 'q', 'l'].entries()) {
      state = nextTypeAheadState(state, key, offset * 80);
      const next = state === null ? null : typeAheadIndex(labels, state.query, index);
      if (next !== null) index = next;
    }
    expect(index).toBe(8);
  });

  it('cycles the formats that begin with m on repeated presses', () => {
    let state = nextTypeAheadState(null, 'm', 0);
    expect(state?.query).toBe('m');
    const markdown = typeAheadIndex(labels, state?.query ?? '', 3);
    expect(markdown).toBe(10);

    state = nextTypeAheadState(state, 'm', 100);
    expect(state?.query).toBe('m');
    const mermaid = typeAheadIndex(labels, state?.query ?? '', markdown ?? -1);
    expect(mermaid).toBe(1);

    state = nextTypeAheadState(state, 'm', 200);
    expect(typeAheadIndex(labels, state?.query ?? '', mermaid ?? -1)).toBe(10);
  });
});
