import { describe, expect, it } from 'vitest';
import { renderAnnouncement, type DrawnAnnouncement } from './renderAnnouncement';

function drawn(overrides: Partial<DrawnAnnouncement> = {}): DrawnAnnouncement {
  return {
    status: 'drawn',
    format: 'mermaid',
    engine: 'local',
    ms: 42,
    serverHost: null,
    notes: [],
    ...overrides,
  };
}

describe('renderAnnouncement', () => {
  it('stays silent while the sheet is idle, drawing, or waiting for consent', () => {
    expect(renderAnnouncement({ status: 'idle' })).toBeNull();
    expect(renderAnnouncement({ status: 'drawing' })).toBeNull();
    expect(renderAnnouncement({ status: 'blocked' })).toBeNull();
  });

  it('announces a completed local render', () => {
    expect(renderAnnouncement(drawn())).toBe('Mermaid diagram drawn locally in 42 ms.');
  });

  it('names the server that drew a remote diagram', () => {
    expect(
      renderAnnouncement(drawn({ format: 'plantuml', engine: 'server', serverHost: 'plantuml.com', ms: 512 })),
    ).toBe('PlantUML diagram drawn on plantuml.com in 512 ms.');
  });

  it('falls back to a generic server name when the host is unknown', () => {
    expect(renderAnnouncement(drawn({ format: 'plantuml', engine: 'server', serverHost: null }))).toBe(
      'PlantUML diagram drawn on a server in 42 ms.',
    );
  });

  it('appends conversion notes so limits are heard, not only seen', () => {
    expect(renderAnnouncement(drawn({ format: 'sql', notes: ['Showing the first 24 of 300 tables.'] }))).toBe(
      'SQL diagram drawn locally in 42 ms. Showing the first 24 of 300 tables.',
    );
  });

  it('announces a failure once and says where the details are', () => {
    expect(renderAnnouncement({ status: 'failed', format: 'mermaid', line: 3 })).toBe(
      'Mermaid diagram not drawn. Line 3 broke the drawing. Details are on the sheet.',
    );
    expect(renderAnnouncement({ status: 'failed', format: 'mermaid', line: null })).toBe(
      'Mermaid diagram not drawn. Details are on the sheet.',
    );
  });

  it('turns a typing burst into one completion message', () => {
    const burst = [
      { status: 'drawing' },
      { status: 'drawing' },
      { status: 'drawing' },
      drawn(),
    ] as const;
    expect(burst.map(renderAnnouncement).filter(Boolean)).toEqual(['Mermaid diagram drawn locally in 42 ms.']);
  });
});
