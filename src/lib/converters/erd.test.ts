import { describe, expect, it } from 'vitest';
import { dbmlToTables, sqlToTables, tablesToMermaid } from './erd';

describe('sqlToTables', () => {
  it('keeps comment markers inside string literals', () => {
    const { tables } = sqlToTables("CREATE TABLE t (s text DEFAULT '--', id int);");
    expect(tables).toHaveLength(1);
    expect(tables[0].columns.map((column) => column.name)).toEqual(['s', 'id']);
  });

  it('marks every column of a quoted composite primary key', () => {
    const { tables } = sqlToTables('CREATE TABLE t ("a,b" int, c int, PRIMARY KEY ("a,b", c));');
    expect(tables[0].columns.find((column) => column.name === 'a_b')?.pk).toBe(true);
    expect(tables[0].columns.find((column) => column.name === 'c')?.pk).toBe(true);
  });

  it('keeps a closing parenthesis inside a quoted identifier', () => {
    const { tables } = sqlToTables('CREATE TABLE t (`a)b` int, id int);');
    expect(tables).toHaveLength(1);
    expect(tables[0].columns).toHaveLength(2);
  });

  it('marks table-level foreign keys on their columns', () => {
    const { tables, relations } = sqlToTables(
      'CREATE TABLE users (id int PRIMARY KEY);\nCREATE TABLE orders (user_id int, FOREIGN KEY (user_id) REFERENCES users(id));',
    );
    expect(tables[1].columns.find((column) => column.name === 'user_id')?.fk).toBe(true);
    expect(relations[0]).toMatchObject({ from: 'orders', to: 'users' });
  });

  it('does not read keywords inside quoted defaults', () => {
    const { tables, relations } = sqlToTables(
      "CREATE TABLE t (s text DEFAULT 'references users primary key');",
    );
    expect(tables[0].columns[0]).toMatchObject({ pk: false, fk: false });
    expect(relations).toHaveLength(0);
  });

  it('parses schema-qualified table names and references', () => {
    const { tables, relations } = sqlToTables(
      'CREATE TABLE public.users (id int PRIMARY KEY);\nCREATE TABLE public.orders (user_id int REFERENCES public.users(id));',
    );
    expect(tables.map((table) => table.name)).toEqual(['public_users', 'public_orders']);
    expect(relations[0]).toMatchObject({ from: 'public_orders', to: 'public_users' });
  });

  it('unquotes each component of a qualified name separately', () => {
    const { tables, relations } = sqlToTables(
      'CREATE TABLE "public"."users" (id int PRIMARY KEY);\nCREATE TABLE public.orders (user_id int REFERENCES public.users(id));',
    );
    expect(tables.map((table) => table.name)).toEqual(['public_users', 'public_orders']);
    expect(relations[0]).toMatchObject({ from: 'public_orders', to: 'public_users' });
  });
});

describe('dbmlToTables', () => {
  it('resolves an inline ref to its target table', () => {
    const { tables, relations } = dbmlToTables(
      'Table users {\n  id int [pk]\n}\nTable orders {\n  id int [pk]\n  user_id int [ref: > users.id]\n}',
    );
    expect(tables).toHaveLength(2);
    expect(relations[0]).toMatchObject({ from: 'orders', to: 'users', one: false });
  });

  it('renders a one-to-one reference as one-to-one', () => {
    const { tables, relations } = dbmlToTables(
      'Table users {\n  id int [pk]\n}\nTable profiles {\n  id int [pk]\n  user_id int [ref: - users.id]\n}',
    );
    const mermaid = tablesToMermaid(tables, relations, []);
    expect(mermaid).toContain('profiles ||--|| users');
    expect(relations[0].one).toBe(true);
  });

  it('parses schema-qualified tables and refs', () => {
    const { tables, relations } = dbmlToTables(
      'Table public.users {\n  id int [pk]\n}\nTable public.orders {\n  user_id int [ref: > public.users.id]\n}',
    );
    expect(tables.map((table) => table.name)).toEqual(['public_users', 'public_orders']);
    expect(relations[0]).toMatchObject({ from: 'public_orders', to: 'public_users' });
  });

  it('keeps columns named notes or indexes_count', () => {
    const { tables } = dbmlToTables('Table t {\n  notes text\n  indexes_count int\n}');
    expect(tables[0].columns.map((column) => column.name)).toEqual(['notes', 'indexes_count']);
  });

  it('keeps // inside a quoted note and still parses the next table', () => {
    const { tables } = dbmlToTables(
      "Table users {\n  id int [note: 'https://example.com']\n}\nTable posts {\n  id int [pk]\n}",
    );
    expect(tables.map((table) => table.name)).toEqual(['users', 'posts']);
  });

  it('ignores pk and ref keywords inside quoted setting values', () => {
    const { tables, relations } = dbmlToTables(
      "Table users {\n  id int [pk]\n  note text [note: 'pk, ref: > users.id']\n}\nRef: users.note > users.id",
    );
    expect(tables[0].columns.find((column) => column.name === 'note')).toMatchObject({
      pk: false,
      fk: false,
    });
    expect(relations).toHaveLength(1);
  });

  it('accepts primary key as a column setting', () => {
    const { tables } = dbmlToTables('Table users {\n  id int [primary key]\n  name text [pk]\n}');
    expect(tables[0].columns.map((column) => column.pk)).toEqual([true, true]);
  });

  it('matches quoted and unquoted table names in DBML references', () => {
    const { tables, relations } = dbmlToTables(
      'Table "public".users {\n  id int [pk]\n}\nTable public.orders {\n  user_id int [ref: > public.users.id]\n}',
    );
    expect(tables.map((table) => table.name)).toEqual(['public_users', 'public_orders']);
    expect(relations[0]).toMatchObject({ from: 'public_orders', to: 'public_users' });
  });

  it('uses the real ref after a decoy inside a quoted note', () => {
    const { relations } = dbmlToTables(
      "Table users {\n  id int [pk]\n}\nTable posts {\n  user_id int [note: 'ref: > decoy.id', ref: > users.id]\n}",
    );
    expect(relations).toHaveLength(1);
    expect(relations[0]).toMatchObject({ from: 'posts', to: 'users' });
  });

  it('keeps refs after a triple-quoted note containing an apostrophe', () => {
    const { relations } = dbmlToTables(
      "Note: '''\nIt's documentation.\n'''\nTable users {\n  id int [pk]\n}\nTable posts {\n  user_id int\n}\nRef: posts.user_id > users.id",
    );
    expect(relations).toHaveLength(1);
    expect(relations[0]).toMatchObject({ from: 'posts', to: 'users' });
  });

  it('keeps a real ref after a triple-quoted note in column settings', () => {
    const { tables, relations } = dbmlToTables(
      "Table users {\n  id int [pk]\n}\nTable posts {\n  user_id int [note: '''It's documentation.''', ref: > users.id]\n}",
    );
    expect(tables[1].columns[0]).toMatchObject({ fk: true });
    expect(relations).toHaveLength(1);
    expect(relations[0]).toMatchObject({ from: 'posts', to: 'users' });
  });
});
