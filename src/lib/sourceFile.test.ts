import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMATS, FORMAT_ORDER } from './formats';
import {
  downloadSourceFile,
  encodeSource,
  formatForExtension,
  MAX_SOURCE_BYTES,
  readSourceFile,
  SourceFileError,
  sourceFileName,
  type SourceFileInput,
} from './sourceFile';
import { useReplacementGuard } from './useReplacementGuard';

function textFile(name: string, text: string): SourceFileInput {
  const bytes = encodeSource(text);
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer as ArrayBuffer,
  };
}

function bytesFile(name: string, bytes: Uint8Array): SourceFileInput {
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
  };
}

describe('source file extension hints', () => {
  it('maps every supported extension back to its own format, whatever its case', () => {
    for (const format of FORMAT_ORDER) {
      for (const extension of FORMATS[format].extensions) {
        expect(formatForExtension(`drawing${extension.toUpperCase()}`), extension).toBe(format);
      }
    }
  });

  it('opens every supported format from its own extension, source intact', async () => {
    for (const format of FORMAT_ORDER) {
      const extension = FORMATS[format].extensions[0];
      const opened = await readSourceFile(textFile(`drawing${extension}`, FORMATS[format].starter));
      expect(opened.format, format).toBe(format);
      expect(opened.source, format).toBe(FORMATS[format].starter);
      if (format === 'code') expect(opened.codeLanguage).toBe('java');
    }
  });

  it('treats an unknown or missing extension as no hint', () => {
    expect(formatForExtension('notes.txt')).toBeNull();
    expect(formatForExtension('Makefile')).toBeNull();
    expect(formatForExtension('.env')).toBeNull();
  });

  it('follows a known extension over text that looks like another format', async () => {
    const opened = await readSourceFile(textFile('deploy.puml', FORMATS.mermaid.starter));
    expect(opened.format).toBe('plantuml');
    expect(opened.source).toBe(FORMATS.mermaid.starter);
  });

  it('lets an explicit format override the extension hint', async () => {
    const opened = await readSourceFile(textFile('deploy.puml', FORMATS.mermaid.starter), {
      format: 'mermaid',
    });
    expect(opened.format).toBe('mermaid');
    expect(opened.source).toBe(FORMATS.mermaid.starter);
  });

  it('reads an extensionless file by its content, then by the current format', async () => {
    const byContent = await readSourceFile(textFile('diagram', '@startuml\nA -> B\n@enduml'));
    expect(byContent.format).toBe('plantuml');

    const byFallback = await readSourceFile(textFile('diagram', 'just some words'), {
      fallbackFormat: 'sql',
    });
    expect(byFallback.format).toBe('sql');
  });

  it('adopts the drawing name and the code language the file implies', async () => {
    const opened = await readSourceFile(textFile('path/to/Service.ts', 'interface Shape { x: number }'));
    expect(opened.name).toBe('Service');
    expect(opened.format).toBe('code');
    expect(opened.codeLanguage).toBe('typescript');

    const guessed = await readSourceFile(textFile('notes.txt', 'public class Cart {}'), {
      format: 'code',
    });
    expect(guessed.codeLanguage).toBe('java');
  });
});

describe('exact source round trip', () => {
  it('decodes and re-encodes the same bytes, accents, CRLF and trailing newline included', async () => {
    const text = 'digraph "café" {\r\n  a -> b;\r\n}\r\n';
    const bytes = encodeSource(text);

    const opened = await readSourceFile(bytesFile('stack.gv', bytes));

    expect(opened.source).toBe(text);
    expect(Array.from(encodeSource(opened.source))).toEqual(Array.from(bytes));
    expect(opened.format).toBe('graphviz');
  });

  it('keeps a UTF-8 byte-order mark so a download matches the opened file', async () => {
    const text = '@startuml\nA -> B\n@enduml\n';
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...encodeSource(text)]);

    const opened = await readSourceFile(bytesFile('bom.puml', bytes));

    expect(opened.source.startsWith('\uFEFF')).toBe(true);
    expect(Array.from(encodeSource(opened.source))).toEqual(Array.from(bytes));
  });

  it('downloads the exact source bytes under the delivered filename', async () => {
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:source';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL;
    let downloadedAs = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedAs = this.download;
    });

    try {
      const text = '@startuml\r\nA -> B: café\r\n@enduml\r\n';
      downloadSourceFile(text, 'deploy.puml');

      expect(downloadedAs).toBe('deploy.puml');
      expect(blobs).toHaveLength(1);
      expect(await blobs[0].text()).toBe(text);
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      click.mockRestore();
    }
  });
});

describe('refusing files that are not source text', () => {
  it('refuses a file above the source limit before reading it', async () => {
    const read = vi.fn(async () => new ArrayBuffer(0));
    const oversized: SourceFileInput = {
      name: 'huge.mmd',
      size: MAX_SOURCE_BYTES + 1,
      arrayBuffer: read,
    };

    await expect(readSourceFile(oversized)).rejects.toMatchObject({ reason: 'oversized' });
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses binary and undecodable files with their own reasons', async () => {
    expect(MAX_SOURCE_BYTES).toBeGreaterThan(0);
    await expect(
      readSourceFile(bytesFile('logo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 1]))),
    ).rejects.toMatchObject({ reason: 'binary' });
    await expect(
      readSourceFile(bytesFile('notes.puml', new Uint8Array([0xc3, 0x28]))),
    ).rejects.toMatchObject({ reason: 'undecodable' });
  });

  it('fails in words a person can act on', async () => {
    const failure = await readSourceFile(
      bytesFile('notes.puml', new Uint8Array([0xc3, 0x28])),
    ).catch((cause: unknown) => cause);

    expect(failure).toBeInstanceOf(SourceFileError);
    expect((failure as SourceFileError).message).toMatch(/UTF-8/);
  });
});

describe('source file names', () => {
  it('names an untitled drawing after its format', () => {
    expect(sourceFileName(null, 'plantuml')).toBe('graphver-plantuml.puml');
    expect(sourceFileName('   ', 'mermaid')).toBe('graphver-mermaid.mmd');
  });

  it('adds the adopted format extension to a plain name', () => {
    expect(sourceFileName('deploy pipeline', 'plantuml')).toBe('deploy-pipeline.puml');
    expect(sourceFileName('schema', 'sql')).toBe('schema.sql');
  });

  it('gives code the extension of its source language', () => {
    expect(sourceFileName('Service', 'code', 'typescript')).toBe('Service.ts');
    expect(sourceFileName('models', 'code', 'python')).toBe('models.py');
    expect(sourceFileName('Service.java', 'code', 'typescript')).toBe('Service.ts');
  });

  it('keeps a matching extension and swaps a mismatched one after an override', () => {
    expect(sourceFileName('deploy.puml', 'plantuml')).toBe('deploy.puml');
    expect(sourceFileName('deploy.puml', 'mermaid')).toBe('deploy.mmd');
    expect(sourceFileName('report.sql', 'dbml')).toBe('report.dbml');
    expect(sourceFileName('release.2026', 'json')).toBe('release.2026.json');
  });
});

/**
 * Opening a file is one more source-replacing action, so it shares the guard
 * that examples, saved drawings and share links use: a clean bench opens at
 * once, dirty work asks, and cancel leaves the bench exactly as it was.
 */
function OpenBench({ asks, opened }: { asks: boolean; opened: string }) {
  const [source, setSource] = useState('My unsaved draft');
  const guard = useReplacementGuard(asks);
  return createElement(
    'div',
    null,
    createElement('output', { 'data-testid': 'source' }, source),
    createElement('output', { 'data-testid': 'pending' }, guard.pending?.target ?? ''),
    createElement(
      'button',
      {
        'data-action': 'open-file',
        onClick: () =>
          guard.request({
            target: 'the file "deploy.puml"',
            open: () => setSource(opened),
          }),
      },
      'Open source file',
    ),
    createElement('button', { 'data-action': 'proceed', onClick: guard.proceed }, 'Discard and open'),
    createElement('button', { 'data-action': 'cancel', onClick: guard.cancel }, 'Cancel'),
  );
}

describe('opening a file over the bench', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function render(asks: boolean, opened: string) {
    await act(async () => {
      root.render(createElement(OpenBench, { asks, opened }));
    });
  }

  function text(id: string): string {
    return container.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
  }

  async function click(action: string) {
    const button = container.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    if (!button) throw new Error(`No ${action} button`);
    await act(async () => button.click());
  }

  it('opens a file straight away when the bench is clean', async () => {
    await render(false, '@startuml\nA -> B\n@enduml');
    await click('open-file');

    expect(text('source')).toBe('@startuml\nA -> B\n@enduml');
    expect(text('pending')).toBe('');
  });

  it('asks before a file replaces dirty work and cancel changes nothing', async () => {
    await render(true, '@startuml\nA -> B\n@enduml');
    await click('open-file');

    expect(text('pending')).toBe('the file "deploy.puml"');
    expect(text('source')).toBe('My unsaved draft');

    await click('cancel');
    expect(text('pending')).toBe('');
    expect(text('source')).toBe('My unsaved draft');
  });

  it('opens the file when the user discards the dirty work', async () => {
    await render(true, '@startuml\nA -> B\n@enduml');
    await click('open-file');
    await click('proceed');

    expect(text('pending')).toBe('');
    expect(text('source')).toBe('@startuml\nA -> B\n@enduml');
  });
});
