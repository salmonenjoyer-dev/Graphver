import { describe, expect, it } from 'vitest';
import { sanitizeSvg } from './sanitize';

const wrap = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;

function parse(svg: string): Document {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

describe('sanitizeSvg', () => {
  it('keeps ordinary diagram markup and embedded styles', () => {
    const markup = '<style>.node{fill:#f3ecdc}</style><g class="node"><rect width="10" height="10"/><text>Hi</text></g>';
    const output = sanitizeSvg(wrap(markup));
    expect(output).toContain('<style>');
    expect(output).toContain('class="node"');
    expect(output).toContain('>Hi</text>');
  });

  it.each(['<g onload = "alert(1)"></g>', '<g onload=alert(1)></g>'])(
    'removes event handlers in %s',
    (markup) => {
      const output = sanitizeSvg(wrap(markup));
      expect(parse(output).querySelectorAll('[onload]')).toHaveLength(0);
      expect(output.toLowerCase()).not.toContain('onload');
    },
  );

  it('serializes valid XML while keeping non-breaking spaces', () => {
    const output = sanitizeSvg(wrap('<text>a\u00a0b</text>'));
    const doc = parse(output);
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.textContent).toContain('a\u00a0b');
    expect(output).not.toContain('&nbsp;');
  });

  it('removes script and foreignObject elements', () => {
    const output = sanitizeSvg(
      wrap('<script>alert(1)</script><foreignObject><iframe src="https://example.com"></iframe></foreignObject>'),
    );
    const doc = parse(output);
    expect(doc.querySelector('script')).toBeNull();
    expect(doc.querySelector('foreignObject')).toBeNull();
    expect(doc.querySelector('iframe')).toBeNull();
  });

  it.each([
    ['a tab', 'java\tscript:alert(1)'],
    ['a newline', 'java\nscript:alert(1)'],
  ])('removes a javascript URL split by %s', (_label, url) => {
    const output = sanitizeSvg(wrap(`<a xlink:href="${url}"><text>x</text></a>`));
    const link = parse(output).querySelector('a');
    // Returning the payload unchanged would leave one of these attributes set.
    expect(link?.getAttribute('xlink:href') ?? null).toBeNull();
    expect(link?.getAttribute('href') ?? null).toBeNull();
  });
});
