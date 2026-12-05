import type { FormatDef, FormatId } from './types';

const plantuml = `@startuml
title Deploy pipeline
actor Developer
participant "CI" as ci
participant "Staging" as stg
participant "Production" as prd

Developer -> ci: push feature branch
ci -> ci: build, test, lint
ci -> stg: deploy preview
stg --> Developer: review URL
Developer -> prd: promote the build
prd --> Developer: live
@enduml`;

const mermaid = `flowchart LR
  accTitle: How Graphver renders a drawing
  accDescr: The editor detects the format, then PlantUML, Mermaid or a converter shapes the preview sheet, and the finished drawing can be shared as a link.
  edit[Editor] -->|on change| detect{Which format?}
  detect -->|plantuml| server[(Render service)]
  detect -->|mermaid| local[Local renderer]
  detect -->|json, sql, code| derive[Shape the data]
  server --> sheet[Preview sheet]
  local --> sheet
  derive --> sheet
  sheet -->|share| link[(Compressed URL)]`;

const graphviz = `digraph pipeline {
  rankdir=LR;
  node [shape=box, style="rounded,filled", fillcolor="#FFFFFF", color="#2B3733", fontname="Archivo"];
  edge [color="#5B6761", fontname="Archivo", fontsize=10];

  edit -> detect;
  detect -> render [label="format"];
  render -> sheet;
  sheet -> share [label="export"];
}`;

const json = `{
  "service": "billing",
  "version": "2.4.0",
  "flags": { "retries": 3, "region": "eu-west-1" },
  "routes": ["/invoices", "/payments"],
  "owner": { "team": "ledger", "oncall": "#ledger-oncall" }
}`;

const yaml = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout
  labels:
    app: checkout
spec:
  replicas: 3
  template:
    spec:
      containers:
        - name: checkout
          image: registry/checkout:2.4.0
          ports:
            - containerPort: 8080`;

const toml = `[package]
name = "graphver"
version = "0.1.0"
edition = "2024"

[dependencies]
mermaid = "12.3"
viz = "3.31"

[profile.release]
opt-level = 3
lto = true`;

const xml = `<project name="checkout">
  <module name="cart" />
  <module name="pricing">
    <depends>cart</depends>
  </module>
  <module name="orders">
    <depends>cart</depends>
    <depends>pricing</depends>
  </module>
</project>`;

const csv = `service,owner,replicas,p99_ms
cart,storefront,4,180
pricing,quotes,3,240
orders,checkout,6,320`;

const sql = `-- a small storefront schema
CREATE TABLE customers (
  id          integer PRIMARY KEY,
  email       varchar(255) NOT NULL,
  created_at  timestamptz
);

CREATE TABLE orders (
  id           integer PRIMARY KEY,
  customer_id  integer NOT NULL REFERENCES customers(id),
  total_cents  integer NOT NULL
);

CREATE TABLE order_items (
  order_id   integer REFERENCES orders(id),
  sku        varchar(64),
  quantity   integer
);`;

const dbml = `Table customers {
  id integer [pk]
  email varchar [not null]
  created_at timestamp
}

Table orders {
  id integer [pk]
  customer_id integer
  total_cents integer
}

Ref: orders.customer_id > customers.id`;

const markdown = `# Release 2.4

## Scope
- billing rewrite
- retry policy
- audit log

## Risks
### Migration
- backfill invoices
### Rollout
- 10% then 50% then 100%

## Owners
- ledger team
- on-call rotation`;

const code = `public class Cart {
  private List<Item> items;
  private Money total;

  public void add(Item item) {
    items.add(item);
  }

  public Money computeTotal() {
    return total;
  }
}

public class Order extends Cart {
  private String customerId;

  public void checkout() {
  }
}`;

export const FORMATS: Record<FormatId, FormatDef> = {
  plantuml: {
    id: 'plantuml',
    label: 'PlantUML',
    group: 'Diagrams',
    hint: 'Sequence, class, activity and component diagrams. Rendered by a PlantUML service.',
    extensions: ['.puml', '.wsd', '.iuml'],
    monaco: 'plantuml',
    engine: 'plantuml',
    starter: plantuml,
    examples: [
      {
        title: 'Deploy pipeline',
        blurb: 'Sequence diagram with a failure branch.',
        source: plantuml,
      },
      {
        title: 'Service dependencies',
        blurb: 'Component diagram with interfaces.',
        source: `@startuml
skinparam componentStyle rectangle
package "edge" {
  [CDN] as cdn
  [WAF] as waf
}
package "core" {
  [Checkout] as checkout
  [Pricing] as pricing
  [Ledger] as ledger
}
cdn --> waf
waf --> checkout
checkout --> pricing
checkout --> ledger
ledger --> [Bank feed]
@enduml`,
      },
      {
        title: 'Order lifecycle',
        blurb: 'State diagram, one state per step.',
        source: `@startuml
[*] --> Draft
Draft --> Placed : submit
Placed --> Paid : payment captured
Paid --> Shipped : picked
Shipped --> Delivered : signed
Delivered --> [*]
Placed --> Cancelled : timeout
Cancelled --> [*]
@enduml`,
      },
    ],
  },

  mermaid: {
    id: 'mermaid',
    label: 'Mermaid',
    group: 'Diagrams',
    hint: 'Flowcharts, sequences, ER and Gantt. Rendered in your browser.',
    extensions: ['.mmd', '.mermaid'],
    monaco: 'mermaid',
    engine: 'mermaid',
    starter: mermaid,
    examples: [
      {
        title: 'How this app renders',
        blurb: 'Flowchart with labelled edges.',
        source: mermaid,
      },
      {
        title: 'Request lifecycle',
        blurb: 'Sequence diagram.',
        source: `sequenceDiagram
  accTitle: Order request lifecycle
  accDescr: A browser posts an order through the gateway and service to the database, then receives a 201 Created response.
  autonumber
  participant B as Browser
  participant G as Gateway
  participant S as Service
  participant D as Database
  B->>G: POST /orders
  G->>S: authorize + forward
  S->>D: insert order
  D-->>S: id
  S-->>G: 201 Created
  G-->>B: 201 Created`,
      },
      {
        title: 'Schema sketch',
        blurb: 'Entity relationship diagram.',
        source: `erDiagram
  accTitle: Storefront schema sketch
  accDescr: A customer places many orders, and each order contains many products through order items.
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : "appears in"
  CUSTOMER {
    uuid id PK
    string email
  }
  ORDER {
    uuid id PK
    int total_cents
  }`,
      },
    ],
  },

  graphviz: {
    id: 'graphviz',
    label: 'Graphviz',
    group: 'Diagrams',
    hint: 'DOT graphs with full layout control. Rendered locally with Graphviz compiled to WebAssembly.',
    extensions: ['.dot', '.gv'],
    monaco: 'graphviz',
    engine: 'graphviz',
    starter: graphviz,
    examples: [
      {
        title: 'Render pipeline',
        blurb: 'Left-to-right flow with an edge label.',
        source: graphviz,
      },
      {
        title: 'Cluster layout',
        blurb: 'Subgraphs group the web tier and the data tier.',
        source: `digraph stack {
  rankdir=TB;
  node [shape=box, style="rounded,filled", fillcolor="#FFFFFF", color="#2B3733"];

  subgraph cluster_web {
    label="web tier";
    color="#D7D9CB";
    cdn [label="CDN"];
    app [label="App"];
  }
  subgraph cluster_data {
    label="data tier";
    color="#D7D9CB";
    db [label="Postgres", shape=cylinder];
    cache [label="Redis", shape=cylinder];
  }
  cdn -> app;
  app -> db;
  app -> cache;
}`,
      },
    ],
  },

  json: {
    id: 'json',
    label: 'JSON',
    group: 'Data',
    hint: 'A JSON document drawn as a key tree.',
    extensions: ['.json'],
    monaco: 'json',
    engine: 'derived',
    derived: 'tree',
    starter: json,
    examples: [
      {
        title: 'Service descriptor',
        blurb: 'Nested objects, arrays and a small owner block.',
        source: json,
      },
      {
        title: 'OpenAPI fragment',
        blurb: 'Paths and schemas as a tree.',
        source: `{
  "openapi": "3.1.0",
  "paths": {
    "/orders": { "get": { "summary": "list" }, "post": { "summary": "create" } },
    "/orders/{id}": { "get": { "summary": "read" } }
  },
  "components": {
    "schemas": {
      "Order": { "type": "object", "required": ["id", "total_cents"] }
    }
  }
}`,
      },
    ],
  },

  yaml: {
    id: 'yaml',
    label: 'YAML',
    group: 'Data',
    hint: 'Config files drawn as a key tree. Anchors and multi-document files work.',
    extensions: ['.yaml', '.yml'],
    monaco: 'yaml',
    engine: 'derived',
    derived: 'tree',
    starter: yaml,
    examples: [
      {
        title: 'Deployment',
        blurb: 'A Kubernetes deployment as a tree.',
        source: yaml,
      },
      {
        title: 'Pipeline config',
        blurb: 'Steps with a matrix and an artifact.',
        source: `name: release
on:
  push:
    branches: [main]
jobs:
  test:
    strategy:
      matrix:
        node: [22, 24]
    steps:
      - uses: actions/checkout
      - run: pnpm test
  publish:
    needs: test
    steps:
      - run: pnpm build
      - uses: actions/upload-artifact`,
      },
    ],
  },

  toml: {
    id: 'toml',
    label: 'TOML',
    group: 'Data',
    hint: 'Cargo, pyproject and other TOML files as a key tree.',
    extensions: ['.toml'],
    monaco: 'toml',
    engine: 'derived',
    derived: 'tree',
    starter: toml,
    examples: [
      {
        title: 'Cargo manifest',
        blurb: 'Tables and nested profile settings.',
        source: toml,
      },
      {
        title: 'pyproject',
        blurb: 'Build system plus dependencies.',
        source: `[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "ledger"
version = "0.4.1"
dependencies = ["fastapi>=0.115", "sqlalchemy>=2.0"]

[tool.ruff]
line-length = 100`,
      },
    ],
  },

  xml: {
    id: 'xml',
    label: 'XML',
    group: 'Data',
    hint: 'Elements, attributes and text drawn as a tree.',
    extensions: ['.xml', '.pom', '.xsd'],
    monaco: 'xml',
    engine: 'derived',
    derived: 'tree',
    starter: xml,
    examples: [
      {
        title: 'Module graph',
        blurb: 'Nested modules and dependencies.',
        source: xml,
      },
      {
        title: 'Maven build',
        blurb: 'A pom file as a tree.',
        source: `<project>
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.example</groupId>
  <artifactId>checkout</artifactId>
  <dependencies>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-web</artifactId>
    </dependency>
  </dependencies>
</project>`,
      },
    ],
  },

  csv: {
    id: 'csv',
    label: 'CSV',
    group: 'Data',
    hint: 'Rows drawn as a table tree: one branch per row, one leaf per column.',
    extensions: ['.csv', '.tsv'],
    monaco: 'plaintext',
    engine: 'derived',
    derived: 'tree',
    starter: csv,
    examples: [
      {
        title: 'Service table',
        blurb: 'Four columns, three rows.',
        source: csv,
      },
      {
        title: 'Error budget',
        blurb: 'A monthly table.',
        source: `month,requests,errors,budget_left
2026-07,18400000,9200,0.81
2026-08,19100000,4100,0.94
2026-09,17800000,15600,0.62`,
      },
    ],
  },

  sql: {
    id: 'sql',
    label: 'SQL',
    group: 'Schemas',
    hint: 'CREATE TABLE statements drawn as an entity relationship diagram.',
    extensions: ['.sql', '.ddl'],
    monaco: 'sql',
    engine: 'derived',
    derived: 'erd',
    starter: sql,
    examples: [
      {
        title: 'Storefront schema',
        blurb: 'Primary keys and two foreign keys.',
        source: sql,
      },
      {
        title: 'Tenancy',
        blurb: 'Accounts, members and invitations.',
        source: `CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  plan text DEFAULT 'free'
);

CREATE TABLE members (
  id uuid PRIMARY KEY,
  account_id uuid REFERENCES accounts(id),
  user_id uuid NOT NULL,
  role text DEFAULT 'member'
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY,
  account_id uuid REFERENCES accounts(id),
  email text NOT NULL,
  expires_at timestamptz
);`,
      },
    ],
  },

  dbml: {
    id: 'dbml',
    label: 'DBML',
    group: 'Schemas',
    hint: 'Database markup drawn as an entity relationship diagram.',
    extensions: ['.dbml'],
    monaco: 'dbml',
    engine: 'derived',
    derived: 'erd',
    starter: dbml,
    examples: [
      {
        title: 'Storefront schema',
        blurb: 'Tables plus an explicit Ref line.',
        source: dbml,
      },
      {
        title: 'With enums and notes',
        blurb: 'Enum column and a table note.',
        source: `enum plan {
  free
  team
  enterprise
}

Table workspaces {
  id uuid [pk]
  name varchar [not null]
  plan plan [default: 'free']
  created_at timestamp

  Note: 'one workspace per team'
}

Table members {
  id uuid [pk]
  workspace_id uuid [ref: > workspaces.id]
  user_id uuid
}`,
      },
    ],
  },

  markdown: {
    id: 'markdown',
    label: 'Markdown',
    group: 'Diagrams',
    hint: 'Headings and lists drawn as a mind map.',
    extensions: ['.md', '.markdown'],
    monaco: 'markdown',
    engine: 'derived',
    derived: 'mindmap',
    starter: markdown,
    examples: [
      {
        title: 'Release outline',
        blurb: 'Three levels of headings and some bullets.',
        source: markdown,
      },
      {
        title: 'Architecture notes',
        blurb: 'A decision record outline.',
        source: `# Payments

## Context
- two providers
- one ledger

## Decision
### Provider
- primary: stripe
- fallback: adyen
### Ledger
- append-only
- nightly reconcile`,
      },
    ],
  },

  code: {
    id: 'code',
    label: 'Code',
    group: 'Code',
    hint: 'Java, TypeScript, Python, Go, Rust, C# or Kotlin drawn as a class diagram. Heuristic, not a compiler.',
    extensions: ['.java', '.ts', '.py', '.go', '.rs', '.cs', '.kt'],
    monaco: 'java',
    engine: 'derived',
    derived: 'class',
    codeLanguage: 'java',
    starter: code,
    examples: [
      {
        title: 'Java classes',
        blurb: 'Two classes with fields and one inheritance edge.',
        source: code,
        language: 'java',
      },
      {
        title: 'TypeScript service',
        blurb: 'Interfaces and a class implementing one.',
        language: 'typescript',
        source: `interface PaymentGateway {
  charge(amountCents: number): Promise<string>;
  refund(id: string): Promise<void>;
}

class StripeGateway implements PaymentGateway {
  private apiKey: string;

  async charge(amountCents: number): Promise<string> {
    return 'id';
  }

  async refund(id: string): Promise<void> {
  }
}`,
      },
      {
        title: 'Python models',
        blurb: 'Dataclasses with a base class.',
        language: 'python',
        source: `class Account:
    def __init__(self, name):
        self.name = name

class Team(Account):
    def add_member(self, user):
        pass

class Invoice:
    total: int
    def total_with_tax(self):
        pass`,
      },
    ],
  },
};

export const FORMAT_ORDER: FormatId[] = [
  'plantuml',
  'mermaid',
  'graphviz',
  'json',
  'yaml',
  'toml',
  'xml',
  'csv',
  'sql',
  'dbml',
  'markdown',
  'code',
];

export function formatDef(id: FormatId): FormatDef {
  return FORMATS[id];
}
