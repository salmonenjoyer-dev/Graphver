import { describe, expect, it } from 'vitest';
import { codeToMermaid, guessLanguage } from './code';

describe('codeToMermaid', () => {
  it('keeps method names that have no leading return type', () => {
    const mermaid = codeToMermaid('class User {\n  save(): void {}\n  Save(): void {}\n}', 'typescript');
    expect(mermaid).toContain('+save()');
    expect(mermaid).toContain('+Save()');
    expect(mermaid).not.toContain('+e()');
  });

  it('still parses methods with a leading return type', () => {
    const mermaid = codeToMermaid('class User {\n  String save() { return "x"; }\n}', 'java');
    expect(mermaid).toContain('+save()');
    expect(mermaid).not.toContain('+e()');
  });

  it('keeps constructors intact', () => {
    const mermaid = codeToMermaid('class User {\n  public User() {}\n}', 'java');
    expect(mermaid).toContain('+User()');
  });

  it('does not read calls inside method bodies as members', () => {
    const mermaid = codeToMermaid(
      'class User {\n  void run() {\n    save();\n    items.add(item);\n  }\n}',
      'java',
    );
    expect(mermaid).toContain('+run()');
    expect(mermaid).not.toContain('+save()');
    expect(mermaid).not.toContain('+add()');
  });

  it('reads Scala singleton objects', () => {
    const mermaid = codeToMermaid('object Logger {\n  def info(): Unit = {}\n}', 'scala');
    expect(mermaid).toContain('class Logger');
  });

  it('reads TypeScript name-before-type fields', () => {
    const mermaid = codeToMermaid('class User {\n  name: string;\n  age?: number;\n}', 'typescript');
    expect(mermaid).toContain('string name');
    expect(mermaid).toContain('number age');
  });

  it('reads Rust impl methods after the java-like fallback', () => {
    const mermaid = codeToMermaid('pub struct User {}\nimpl User {\n  fn save(&self) {}\n}', 'rust');
    expect(mermaid).toContain('+save()');
  });
});

describe('guessLanguage', () => {
  it('classifies a Go package with a struct as Go', () => {
    expect(guessLanguage('package main\n\ntype User struct {\n  Name string\n}')).toBe('go');
  });

  it('keeps Java imports and packages as Java', () => {
    expect(guessLanguage('package demo;\nimport java.util.List;\nclass App {}')).toBe('java');
  });
});
