import { describe, expect, it } from 'vitest';
import { cursorAt, editorModeFor, offsetAt } from './sourceEditor';

const FLOW = 'flowchart LR\n  A --> B\n  B --> C';

describe('choosing the source editor', () => {
  it('starts a phone-sized screen on the native textarea', () => {
    expect(editorModeFor({ narrow: true, coarsePointer: false })).toBe('plain');
  });

  it('starts a touch screen on the native textarea at any width', () => {
    expect(editorModeFor({ narrow: false, coarsePointer: true })).toBe('plain');
  });

  it('starts a mouse-and-keyboard desktop on Monaco', () => {
    expect(editorModeFor({ narrow: false, coarsePointer: false })).toBe('monaco');
  });
});

describe('placing a cursor in a plain text value', () => {
  it('counts lines and columns from one', () => {
    expect(cursorAt('', 0)).toEqual({ line: 1, column: 1 });
    expect(cursorAt('abc', 0)).toEqual({ line: 1, column: 1 });
    expect(cursorAt('abc', 2)).toEqual({ line: 1, column: 3 });
    expect(cursorAt('abc', 3)).toEqual({ line: 1, column: 4 });
  });

  it('starts each new line at column one', () => {
    expect(cursorAt('a\nb', 2)).toEqual({ line: 2, column: 1 });
    expect(cursorAt(FLOW, 13)).toEqual({ line: 2, column: 1 });
    expect(cursorAt(FLOW, 23)).toEqual({ line: 3, column: 1 });
  });

  it('does not count a carriage return as a column', () => {
    expect(cursorAt('a\r\nb', 3)).toEqual({ line: 2, column: 1 });
    expect(cursorAt('a\r\nb', 2)).toEqual({ line: 1, column: 2 });
  });

  it('clamps a caret past the end of the text to the last position', () => {
    expect(cursorAt(FLOW, 999)).toEqual({ line: 3, column: 10 });
    expect(cursorAt('abc', -4)).toEqual({ line: 1, column: 1 });
  });
});

describe('turning a plain text cursor into an offset', () => {
  it('maps the first position to the start of the text', () => {
    expect(offsetAt('abc', { line: 1, column: 1 })).toBe(0);
    expect(offsetAt('', { line: 1, column: 1 })).toBe(0);
  });

  it('adds each earlier line and its break', () => {
    expect(offsetAt(FLOW, { line: 2, column: 1 })).toBe(13);
    expect(offsetAt(FLOW, { line: 2, column: 3 })).toBe(15);
    expect(offsetAt(FLOW, { line: 3, column: 10 })).toBe(32);
  });

  it('treats a carriage return as part of the line break', () => {
    expect(offsetAt('a\r\nb', { line: 2, column: 1 })).toBe(3);
    expect(offsetAt('a\r\nb', { line: 1, column: 2 })).toBe(1);
  });

  it('stops at the end of a line when the column is past it', () => {
    expect(offsetAt(FLOW, { line: 2, column: 99 })).toBe(22);
    expect(offsetAt('a\n\nb', { line: 2, column: 5 })).toBe(2);
  });

  it('stops at the end of the text when the line is past it', () => {
    expect(offsetAt(FLOW, { line: 99, column: 1 })).toBe(32);
    expect(offsetAt(FLOW, { line: 0, column: 4 })).toBe(3);
  });
});

describe('round trips between cursor and offset', () => {
  it('returns the same offset for every caret position in a multi-line value', () => {
    for (let offset = 0; offset <= FLOW.length; offset += 1) {
      expect(offsetAt(FLOW, cursorAt(FLOW, offset))).toBe(offset);
    }
  });
});
