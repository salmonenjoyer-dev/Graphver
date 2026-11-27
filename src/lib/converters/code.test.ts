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

  it('attaches Go value and pointer receiver methods to their type', () => {
    const mermaid = codeToMermaid(
      'package main\n\ntype User struct {\n  Name string\n}\n\nfunc (u User) Name2() {}\nfunc (u *User) Save() error {\n  return nil\n}\nfunc (o Other) Skip() {}',
      'go',
    );
    expect(mermaid).toContain('+Name2()');
    expect(mermaid).toContain('+Save()');
    expect(mermaid).not.toContain('+Skip()');
  });

  it('keeps reading members after a brace inside a comment', () => {
    const mermaid = codeToMermaid(
      'class User {\n  // } closes nothing\n  /* } */\n  String name;\n  void save() {}\n}',
      'java',
    );
    expect(mermaid).toContain('String name');
    expect(mermaid).toContain('+save()');
  });

  it('ignores receiver-shaped text in comments and strings', () => {
    const mermaid = codeToMermaid(
      'type User struct {}\n// func (u User) Removed() {}\nconst hint = "func (u *User) Fake() {}"\nfunc (u *User) Save() {}',
      'go',
    );
    expect(mermaid).toContain('+Save()');
    expect(mermaid).not.toContain('+Removed()');
    expect(mermaid).not.toContain('+Fake()');
  });

  it('does not treat backslashes as escapes in Go raw strings', () => {
    const mermaid = codeToMermaid(
      'type User struct {}\nconst path = `C:\\`\nfunc (u *User) Save() {}',
      'go',
    );
    expect(mermaid).toContain('+Save()');
  });

  it('reads Rust methods after a nested block comment', () => {
    const mermaid = codeToMermaid(
      'struct User {}\nimpl User {\n  /* { /* nested */ } */\n  fn save(&self) {}\n}',
      'rust',
    );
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

  it('recognizes TypeScript class members without an interface or type alias', () => {
    expect(guessLanguage('class User { name: string; }')).toBe('typescript');
    expect(guessLanguage('class User {\n  save(): void {}\n  name: string;\n}')).toBe('typescript');
  });

  it('recognizes Go interface declarations', () => {
    expect(guessLanguage('type Reader interface{ Read() }')).toBe('go');
  });
});
