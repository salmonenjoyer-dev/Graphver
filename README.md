# Graphver

A diagram-as-code studio. Write text on the left, get a drawing on the right.

Graphver is a from-scratch recreation of the editor at
[vpascode.com/editor](https://www.vpascode.com/editor/), built after a
reverse-engineering study of that SPA's shipped bundles. It keeps the parts that
make the original useful — one split workbench, live preview, format detection,
URL sharing, exports — and drops the parts that can only work with a vendor
backend: accounts, cloud projects, AI features and licence checks.

![The bench, dark](docs/bench-dark.png)

## What it does

- **Twelve input formats.** Three diagram languages, five data formats, two
  schema languages, Markdown and source code.
- **Live preview** with fit-to-sheet scaling, zoom, error line mapping and
  "go to line" from the error card.
- **Format detection.** Paste JSON into a Mermaid document and the status bar
  offers to switch; nothing is rewritten without a click.
- **Share by link.** The whole diagram is compressed into the URL fragment. No
  server, no account, no storage.
- **Export.** SVG, PNG, or copy the drawing straight to the clipboard.
- **Saved diagrams** live in `localStorage`, in this browser only.
- **Two benches** — a dark workbench and a light one. The sheet stays paper.

![A schema drawn as an ER diagram](docs/schema-sql.png)

## Formats

| Input | Drawn as | Renderer |
| --- | --- | --- |
| PlantUML | native PlantUML | PlantUML service (configurable) |
| Mermaid | native Mermaid | in-browser (Mermaid) |
| Graphviz (DOT) | native Graphviz | in-browser (Graphviz compiled to WASM) |
| JSON, YAML, TOML, XML, CSV | key/value tree | in-browser (Mermaid) |
| SQL (`CREATE TABLE`) | entity relationship diagram | in-browser (Mermaid) |
| DBML | entity relationship diagram | in-browser (Mermaid) |
| Markdown | mind map | in-browser (Mermaid) |
| Java, TypeScript, Python, Go, Rust, C#, Kotlin | class diagram | in-browser (Mermaid) |

![PlantUML rendered through a PlantUML service](docs/plantuml.png)

The data, schema, Markdown and code converters are hand-written and honest about
being heuristics: the code reader looks for type declarations and member lines,
not a parse tree. It is a sketchpad, not a compiler.

## Run it

```bash
pnpm install
pnpm dev            # http://localhost:5173
pnpm build          # production build in dist/
pnpm preview        # serve the build at http://localhost:4173
```

Requires Node 20+. No backend, no API keys.

## How it works

```
editor text
   │
   ├─ plantuml ──► POST to the PlantUML server ──► SVG
   │
   ├─ mermaid ───► mermaid.render() ────────────► SVG
   │
   ├─ graphviz ──► @viz-js/viz (WASM) ──────────► SVG
   │
   └─ everything else ──► converter ──► Mermaid source ──► SVG
```

- `src/lib/formats.ts` — the format registry, starters and examples.
- `src/lib/engines/` — one module per renderer, plus the dispatcher that turns a
  source string into `{ svg, nodes, edges, ms, engine }`.
- `src/lib/converters/` — JSON/YAML/TOML/XML/CSV trees, SQL/DBML → ER,
  Markdown → mind map, code → class diagram.
- `src/lib/share.ts` — `deflate-raw` + base64url into `#d=…`, with an
  uncompressed fallback for browsers without `CompressionStream`.
- `src/lib/editor.ts` — Monaco setup: workers, two themes, and Monarch
  tokenisers for PlantUML, Mermaid, Graphviz and DBML.
- `src/components/DiagramFrame.tsx` — measures the sheet and scales the drawing
  to fit, so diagrams never stretch and never overflow the paper.

## Privacy

- Mermaid, Graphviz and all derived formats render **in your browser**.
- **PlantUML is the exception.** There is no browser build of PlantUML, so that
  source is sent to the service in Settings — `plantuml.com` by default. Point
  it at your own instance for confidential work.
- Nothing else leaves the page: no analytics, no font CDN (fonts are bundled),
  no telemetry. Saved diagrams and settings stay in `localStorage`.
- A share link contains the diagram source. Treat it like a gist link.

## Checks

The Playwright scripts drive the built app in Chromium:

```bash
pnpm build && pnpm preview &     # serve dist/
node scripts/e2e.mjs             # render all 12 formats, share link, save/reload
node scripts/visual.mjs          # error state, empty state, mobile layout
node scripts/interactions.mjs    # format detection, keyboard shortcuts
```

Screenshots land in `/tmp/graphver-shots`.

## Known limits

- No AI features, accounts, cloud projects or comments — those need a backend,
  which is out of scope for a browser-only studio.
- PlantUML requires a reachable service; offline, that format reports a clear
  connection error instead of drawing.
- Code parsing covers common constructs; generics, annotations and nested types
  are simplified.
- Very large trees are truncated (240 nodes) with a note on the sheet.
