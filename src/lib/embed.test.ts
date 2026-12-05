import { describe, expect, it } from 'vitest';
import { buildEmbedCode } from './embed';

const url = 'https://example.test/graphver/#d=uabc';

describe('buildEmbedCode', () => {
  it('identifies Graphver and the diagram for the host page', () => {
    const code = buildEmbedCode(url, { diagramName: 'Checkout flow', formatLabel: 'Mermaid' });

    expect(code).toContain('<iframe');
    expect(code).toContain('src="https://example.test/graphver/#d=uabc"');
    expect(code).toContain('title="Graphver — Checkout flow (Mermaid drawing)"');
  });

  it('still identifies Graphver and the format for an untitled diagram', () => {
    const code = buildEmbedCode(url, { diagramName: null, formatLabel: 'Graphviz' });

    expect(code).toContain('title="Graphver — Graphviz drawing"');
  });

  it('sends no referrer for the embed request', () => {
    expect(buildEmbedCode(url, { diagramName: null, formatLabel: 'Mermaid' })).toContain(
      'referrerpolicy="no-referrer"',
    );
  });

  it('escapes the URL and diagram name instead of injecting markup', () => {
    const code = buildEmbedCode('https://example.test/?a=1&b="2"', {
      diagramName: '"><script>alert(1)</script>',
      formatLabel: 'Mermaid',
    });

    expect(code).not.toContain('<script>');
    expect(code).toContain('&quot;&gt;&lt;script&gt;');
    expect(code).toContain('a=1&amp;b=&quot;2&quot;');
  });
});
