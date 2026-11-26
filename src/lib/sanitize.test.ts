import { describe, expect, it } from 'vitest';
import { sanitizeSvg } from './sanitize';

const wrap = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;

describe('sanitizeSvg', () => {
  it('keeps ordinary diagram markup and embedded styles', () => {
    const markup = '<style>.node{fill:#f3ecdc}</style><g class="node"><rect width="10" height="10"/><text>Hi</text></g>';
    const output = sanitizeSvg(wrap(markup));
    expect(output).toContain('<style>');
    expect(output).toContain('class="node"');
    expect(output).toContain('>Hi</text>');
  });

  it.each([
    ['a spaced event handler', '<g onload = "alert(1)"></g>', 'onload'],
    ['an unquoted event handler', '<g onload=alert(1)></g>', 'onload'],
    ['a script element', '<script>alert(1)</script>', 'script'],
    ['a foreignObject', '<foreignObject><iframe src="https://example.com"></iframe></foreignObject>', 'foreignobject'],
    ['a javascript URL split by a tab', '<a xlink:href="java\tscript:alert(1)"><text>x</text></a>', 'javascript'],
    ['a javascript URL split by a newline', '<a xlink:href="java\nscript:alert(1)"><text>x</text></a>', 'javascript'],
  ])('removes %s', (_label, markup, forbidden) => {
    expect(sanitizeSvg(wrap(markup)).toLowerCase()).not.toContain(forbidden);
  });
});
