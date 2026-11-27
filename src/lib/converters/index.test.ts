import { describe, expect, it } from 'vitest';
import { parseCsv } from './index';

describe('parseCsv', () => {
  it('detects the delimiter after a quoted newline', () => {
    const rows = parseCsv('"first\nlast";age\nDoe;42');
    expect(rows[0]).toEqual(['first\nlast', 'age']);
    expect(rows[1]).toEqual(['Doe', '42']);
  });

  it('keeps comma-delimited documents working', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});
