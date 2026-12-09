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
- **Live preview** with scroll-to-zoom, drag-to-pan, Fit and Actual size, error
  line mapping and "go to line" from the error card. The camera lays the drawing
  out at the size it shows, so vectors — arrowheads included — stay sharp at
  every zoom.
- **Click-through drawings.** Click a shape to ring it and jump to the line that
  made it; move the caret and the matching shape lights up. Where a renderer
  loses the source line (derived formats), the sheet says so instead of guessing.
- **Arrange by hand — Graphviz only.** Drag a node and the studio writes pinned
  positions into the DOT source, so the code and the drawing keep describing the
  same thing; undo takes the block back out. The other renderers compute their
  own layout, so their shapes stay where the source puts them.
- **Play the flow.** A brass pulse runs along the connectors, with a play/stop
  control. It is presentation only: the source and the exported drawing are
  untouched.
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

Requires Node 22.22.2+ (or 24.15+/26+) for the dev and test tooling. The built app is static: no backend, no API keys.

## How it works

```
editor text
   │
   ├─ plantuml ──► GET the PlantUML server (after approval) ──► SVG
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
- `src/components/DiagramFrame.tsx` — fits the drawing to the sheet, then pans
  and zooms it under a bounded camera; clicks are hit-tested against the shape
  tags it writes into the shadow DOM.
- `src/lib/previewCamera.ts` — the camera maths: Fit, the 25–400% ladder,
  pointer-anchored zoom and the pan bounds that keep the drawing on the sheet.
- `src/lib/previewShapes.ts` — what counts as a pickable shape per renderer and
  the best-effort shape-to-source-line map (single place, so tagging and
  analysis cannot disagree). The studio's own positions block is masked out of
  that search, so an arranged node never looks like a duplicate.
- `src/lib/graphvizLayout.ts` — the pinned-positions block a drag writes into the
  DOT source. A positioned source renders with `neato` rather than `dot`, because
  only `neato` honours coordinates; the first drag therefore keeps every node
  where it is, then moves the one the reader dropped.
- `src/lib/previewFlow.ts` — which paths in each renderer are connectors, for the
  play/stop flow; the animation itself lives in the sheet's shadow stylesheet.
- `src/lib/sanitize.ts` — renderer output is third-party markup, so it goes
  through DOMPurify's SVG allowlist before it reaches the page or an export.

## Privacy

- Mermaid, Graphviz and all derived formats render **in your browser**.
- **PlantUML is the exception.** There is no browser build of PlantUML, so that
  source is sent to the service in Settings — `plantuml.com` by default. Nothing
  is sent until you approve that exact server in the confirmation dialog, and
  only plain `https://` servers are accepted. Point it at your own instance for
  confidential work.
- Nothing else leaves the page: no analytics, no font CDN (fonts are bundled),
  no telemetry. Saved diagrams and settings stay in `localStorage`.
- A share link contains the diagram source. Treat it like a gist link.

## Checks

The Playwright scripts drive the built app in Chromium:

```bash
pnpm build
pnpm preview                     # in one terminal; wait for http://localhost:4173
# in another terminal:
pnpm test:unit                   # sanitizer allowlist (jsdom)
node scripts/e2e.mjs             # render all 12 formats, share link, save/reload
node scripts/visual.mjs          # error state, empty state, mobile layout
node scripts/interactions.mjs    # consent, format detection, exports, shortcuts
node scripts/replacement.mjs     # replacement guard, drafts, backups
node scripts/preview.mjs         # pan/zoom, click-to-source, shared-view camera
node scripts/arrange.mjs         # Graphviz drag-to-place, play/stop, undo, crisp zoom
```

`pnpm test` runs the unit tests and all six browser scripts. Each script
prints a JSON report, sets a nonzero exit status when an assertion fails, and
writes screenshots to `/tmp/graphver-shots`.

## Known limits

- No AI features, accounts, cloud projects or comments — those need a backend,
  which is out of scope for a browser-only studio.
- PlantUML requires an approved https service; offline or unapproved, that
  format reports a clear message instead of drawing.
- Code parsing covers common constructs; generics, annotations and nested types
  are simplified.
- Very large trees are truncated (240 nodes) with a note on the sheet.
