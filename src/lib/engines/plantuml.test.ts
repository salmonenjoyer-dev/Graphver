import { describe, expect, it } from 'vitest';
import { mapServiceLine, withSheetSkin } from './plantuml';

describe('mapServiceLine', () => {
  it('maps service lines back below the inserted skin', () => {
    const source = '@startuml\ntitle X\nA -> B\n@enduml';
    const serviceLine = withSheetSkin(source).split('\n').indexOf('A -> B') + 1;
    expect(mapServiceLine(source, serviceLine)).toBe(3);
  });

  it('leaves lines before the skin unchanged', () => {
    const source = '@startuml\ntitle X\nA -> B\n@enduml';
    expect(mapServiceLine(source, 1)).toBe(1);
  });

  it('maps a source without @start after the prepended skin', () => {
    const source = 'A -> B';
    const serviceLine = withSheetSkin(source).split('\n').indexOf('A -> B') + 1;
    expect(mapServiceLine(source, serviceLine)).toBe(1);
  });
});
