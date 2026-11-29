# Redesign the front end: Brass & Ink

## Proposal

A new front end for Graphver, built on one idea: **the studio is a drawing instrument, not stationery.**

Today the app is dressed as a warm desk with cream paper on it. It is pleasant, but it
borrows the visual language of a writing app rather than a drawing tool, and it spends
its colour on a cream + terracotta combination that reads as a default rather than a
choice. This proposal keeps what already works — the split bench, the paper sheet, the
quiet mono source — and rebuilds everything else around an instrument bench: an ink-green
field, a neutral vellum sheet, brass that only ever marks where the pen is, and a real
title block signing the drawing.

It is structural as much as visual:

1. **One rail, no sidebar.** The rail holds identity, document and actions. Examples and
   saved drawings move into a Library panel that opens over the bench (`⌘B`) instead of
   permanently taking 236px from the drawing. It opens by itself on first run.
2. **The format control moves into the pane it governs.** A format chip sits in the source
   pane's caption instead of in global chrome, next to the file name and the save state.
3. **Metadata moves onto the drawing.** Format, content count, renderer and latency become
   cells in a title block along the bottom edge of the sheet, the way a technical drawing
   carries its signature. The preview toolbar and the duplicated export actions go away.
4. **The seam becomes an instrument.** A 26px carriage between text and drawing with a pen
   lamp at its centre: pulsing while a render is in flight, steady when the sheet is
   current. It is the only brass in the working area.

Nothing here is implemented yet. The mock is a static page on the `design/front-end-v2`
branch.

## Visual review

Issues cannot inline images hosted on a private repo branch, so the four screens render at
the bottom of the branch README:

- [Open the four screens](https://github.com/salmonenjoyer68/Graphver/blob/design/front-end-v2/design/frontend-v2/README.md) — dark bench, light bench, Library panel, 430px
- [Rationale, tokens and the check against generic defaults](https://github.com/salmonenjoyer68/Graphver/blob/design/front-end-v2/design/frontend-v2/DESIGN.md)
- Mock source: [`design/frontend-v2`](https://github.com/salmonenjoyer68/Graphver/tree/design/front-end-v2/design/frontend-v2) — `bash design/frontend-v2/shot.sh` serves it and re-shoots the four images

## What is wrong with the current bench

1. **Three toolbars and two status lines.** Export exists in the rail *and* in the preview
   bar; the editor strip repeats the filename and save state that the status bar already
   shows; settings and the theme toggle sit in the rail while zoom and export sit 40px
   below them in a second bar (`src/App.tsx`, `src/components/PreviewPane.tsx`).
2. **The chrome competes with the drawing.** Every panel edge is a border, every action is
   a 30px outline button, and four rows of UI frame the sheet. The drawing is the only
   thing the user came for.
3. **The palette is unearned.** Warm brown bench (#17150f), cream paper (#faf7ef),
   terracotta accent (#d9502f): the drawing inherits the cream tint through the Mermaid
   theme (`src/lib/engines/mermaid.ts`, `PAPER`), so exported diagrams carry it too.
4. **Format is buried.** Twelve formats hide behind a scrolling dropdown; the format is
   the single most consequential control in the product and it is the least visible one.
5. **The seam is invisible.** The one interesting relationship in the product — this text
   produces that drawing — is a 9px grey drag handle (`src/styles.css` `.splitter`).
6. **Renderer and privacy context is 9.5px text** at the bottom of the sheet, while the
   PlantUML consent question is a modal the user meets without context.

## Layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ ◇ Graphver          Storefront schema ·     Library Share Export ▾ ☀ ⚙ │ 52
├──────────────────────────────────────┬─┬──────────────────────────────┤
│ SQL ▾    schema.sql          Unsaved  │ │                    − 100% + ⤢ │ 34
│                                      │ │  ┌────────────────────────┐  │
│  1  -- a small storefront schema     │l│  │                        │  │
│  2                                   │a│  │        drawing         │  │
│  3  CREATE TABLE customers (         │m│  │                        │  │
│  4    id integer PRIMARY KEY,        │p│  │                        │  │
│                                      │ │  ├────────────────────────┤  │
│                                      │ │  │ title block            │  │
│                                      │ │  └────────────────────────┘  │
├──────────────────────────────────────┴─┴──────────────────────────────┤
│ Ln 11, Col 3 │ 19 lines                     ● Drawn locally    131 ms │ 30
└───────────────────────────────────────────────────────────────────────┘
```

- The document name is centred in the rail; the brand is the only thing to its left.
- The source keeps 44%, the sheet 56%; the seam is 26px and is the only element that moves.
- Below 900px the bench stacks, the seam turns horizontal, and the title block drops to two
  cells (drawing name, format). The rail keeps the mark, the document name, Library and
  Export.

### Title block anatomy

```
┌────────────────┬──────────┬───────────────────────┬──────────────────┐
│ DRAWING        │ FORMAT   │ CONTENT               │ RENDER           │
│ Storefront     │ SQL      │ 3 tables, 2 relations │ ● Local, 131 ms  │
└────────────────┴──────────┴───────────────────────┴──────────────────┘
```

Capitals are the sheet's own convention here, not decorative eyebrows; they appear nowhere
else in the UI. The brass dot means *rendered locally*; a server render uses the same cell
with a different marker and the host name.

## Tokens

### Colour — dark bench (default)

| Token | Value | Role |
| --- | --- | --- |
| bench | `#0E1412` | the field behind everything |
| well | `#0A0F0D` | the source well, one step deeper than the bench |
| plate | `#141B18` | rail, status plate, popovers |
| line | `#232E2A` | structural hairlines |
| ink | `#E9EEE8` | primary text |
| ink-2 | `#A7B3AC` | secondary text |
| ink-3 | `#7B8881` | tertiary text (5.0:1 on the bench) |
| brass | `#D3AE5C` | the pen: active line, lamp, focus, drawn (8.9:1) |
| paper | `#FAFAF4` | the sheet — neutral, never cream |
| paper-line | `#D7D9CB` | sheet edge, grid, registration marks |
| paper-ink | `#131917` | drawing text and title block |
| paper-ink-3 | `#6A736C` | title-block keys (4.7:1 on the sheet) |
| fault | `#E06A4F` | errors only |

### Colour — light bench

bench `#D3D6C9`, well `#F7F7EF`, plate `#E9EAE0`, line `#BFC4B5`, ink `#141A18`,
ink-2 `#4A5551`, ink-3 `#4F5A55` (4.9:1), brass `#6E5210` (5.0:1), paper `#FFFFFF`,
paper-ink `#131917`. The structure is identical; only luminance changes.

### Type

- **Archivo Variable** for UI and display, including the wordmark (width 112, weight 700).
  A technical grotesque with a width axis; it gives labels a stamped feel without a second
  family. Replaces Instrument Sans; bundled via `@fontsource-variable/archivo`, no CDN.
- **JetBrains Mono Variable** for the source and for values that are data: counts, latency,
  coordinates, zoom, file names. Nothing else.
- Scale: 10.5 / 11.5 / 12.5 / 13.5 / 16 (wordmark) / 28 (dialog titles). Line height 1.4 UI,
  22px in the source. Sentence case everywhere; no all-caps labels.
- Controls: 30px tall, 3px radius, 1px hairline. Panes are planes, not cards; only the
  sheet has a shadow.

## Component changes

| Area | Today | Proposal |
| --- | --- | --- |
| Rail | brand + format picker + 5 actions, 54px | brand, centred document name with dirty dot, Library, Share, Export ▾, theme, settings; 52px, one hairline |
| Source | 30px strip repeating format, extension, save state | 34px caption: format chip, file name, save state; no border, the well's tone separates it |
| Format | `FormatMenu` dropdown in the rail | chip in the source caption opening a **format sheet**: all twelve formats as a two-column list grouped Diagrams / Data / Schemas / Code, each with its engine badge (*browser* or *server*). Keeps the listbox keyboard model |
| Seam | 9px gradient drag handle | 26px carriage, hairline, pen lamp, drag % readout on drag, keyboard resize unchanged |
| Preview | 40px bar: label, zoom, copy, SVG, PNG | no bar; zoom HUD in the 34px caption strip; SVG/PNG/copy live once under Export ▾ |
| Sheet | paper card with 9.5px title block | vellum sheet with a registration mark at each corner, a 1px inner frame, and a real title block along the bottom edge |
| Sidebar | 236px column, Examples/Saved tabs, save field | Library panel (314px) over the bench: *Saved in this browser* then *[format] examples*, one list, no tabs; save field pinned to the bottom; focus-trapped, Escape closes |
| Status | 5 items + detection chip | 30px plate: cursor, line count, file; right: render state, latency. Detection moves to a single suggestion chip in the plate ("Looks like SQL — switch") |
| Dialogs | 560px sheet, ghost buttons | same structure, plate surfaces, brass focus ring; consent dialog leads with *what is sent and to which host* |
| Toasts | inverted ink pill | plate surface, brass lamp icon, bottom-left above the plate; no animation beyond a 120ms fade |

## States and copy

| State | Copy |
| --- | --- |
| Empty sheet | **The sheet is blank.** Write on the left, or start from an example. *[Flowchart] [Sequence] [Schema]* |
| Rendering | Title block render cell shows `drawing…`, pen lamp pulses; the sheet keeps the previous drawing at 62% and does not jump |
| Error | **Line 7 broke the drawing.** the failing line quoted in mono, then *[Go to line 7]* *[Load an example]* — errors name the line and never apologise |
| PlantUML blocked | **This one needs a server.** PlantUML draws on a server. Nothing has left your browser. *[Send to plantuml.com]* *[Keep it local]* |
| Unsaved | Rail shows a brass dot beside the title; status plate says `Unsaved` |
| Saved | Toast: **Saved in this browser.** (localStorage is per browser profile, so "this browser", not "this device") |
| Detection | **Looks like SQL — switch** as a one-click chip; nothing is converted without the click, as today |

## Motion

One orchestrated moment: when a render lands, the pen lamp goes from a slow pulse to steady
and a 1px brass line runs once along the top edge of the sheet (≈240ms). Nothing else
animates on entry; no per-card fades, no hover transforms. Everything is disabled under
`prefers-reduced-motion`.

## Accessibility

- Text contrast: every UI text token ≥ 4.5:1 on its ground (numbers above); the brass lamp
  and dots are never the only carrier of meaning — they always sit next to words.
- Focus: 2px brass ring, 2px offset, visible on both benches; the seam keeps its arrow/Home/
  End keyboard resize; the Library traps focus (reuse `src/lib/useDialogFocus.ts`) and
  restores it to the rail button.
- Targets: 30px minimum on desktop, 34px under 900px; the format sheet items are full-row
  targets, not 24px chips.
- The sheet is decorative paper: grid, frame and registration marks are `aria-hidden`; the
  title block is a `<footer>` with real text, not an image.
- Zoom HUD is labelled (`Zoom out`, `Zoom in`, `Fit to sheet`), and the readout is
  `aria-live="polite"` as it is today.

## What this is not

- No new renderer, no backend, no accounts, no AI. The privacy story stays exactly as it is.
- No change to the twelve formats, the converters or share links.
- Not a dark-only design: both benches ship, and the sheet stays light in both so renderer
  palettes are not fought.
- No icon-set redesign beyond the four new glyphs (Library, fit, close, title-block dot);
  existing icons keep their 16px grid.

## Implementation plan

1. **Tokens and type** — `src/styles.css` (palette, radii, control heights), replace
   `@fontsource-variable/instrument-sans` with `@fontsource-variable/archivo` in
   `package.json`, update `index.html` `color-scheme`, retune the Monaco themes in
   `src/lib/editor.ts`, and make `PAPER` in `src/lib/engines/mermaid.ts` neutral so exports
   stop carrying the cream tint. Update the Graphviz example colours in `src/lib/formats.ts`.
2. **Shell** — `src/App.tsx`: rail restructure, centred document name, Export ▾ menu,
   remove the preview bar, move zoom into the drawing caption, status plate.
3. **Sheet** — `src/components/PreviewPane.tsx`: frame, registration marks, new
   `src/components/TitleBlock.tsx`, render/error/blocked states, pen lamp states.
4. **Library and format sheet** — `Sidebar.tsx` → `LibraryPanel.tsx` overlay (auto-open on
   first run, `⌘B`), `FormatMenu.tsx` → format sheet with engine badges.
5. **Narrow and tests** — responsive rules; update the Playwright scripts, which address
   `.sheet-titleblock`, `.fmt-button`, `.menu-item`, `.sidebar`, `.editor-strip` and
   `.statusbar` today (`scripts/e2e.mjs`, `scripts/visual.mjs`, `scripts/interactions.mjs`),
   then `pnpm test`.

Rough effort: 3–4 focused days. The riskiest step is 1, because the renderers own their
own palettes; everything after it is layout.

### Known risks

- **Title-block counts.** `nodes`/`edges` are meaningful for Mermaid flowcharts and ER
  diagrams but not for sequence diagrams or mind maps, where the app currently reports 0.
  Either extend the engines' counters or let the Content cell say `—` for those formats.
  This needs a decision before step 3.
- **Monaco.** The editor is the largest surface and its syntax colours must be retuned or
  the bench will look like a new frame around old glass.
- **Density.** Removing the editor strip and preview bar saves 70px of vertical chrome, but
  the rail now carries seven controls; the 1100px breakpoint hides the Library/Share labels
  first.

## Acceptance criteria

- [ ] Both benches render from the new tokens; no `#17150f`, `#faf7ef` or `#d9502f` remains
      in `src/styles.css` or in renderer themes.
- [ ] Export appears exactly once in the UI (a menu under Export ▾), and SVG/PNG/copy all
      work from it.
- [ ] The format control is reachable in one click from the source pane and keeps full
      keyboard semantics (arrows, Home/End, Escape).
- [ ] The sheet's title block shows drawing name, format, content count and render
      provenance, and degrades to two cells under 900px.
- [ ] Examples and saved drawings are reachable with `⌘B`, focus-trapped, and do not reduce
      the drawing area when closed.
- [ ] `pnpm test` passes with updated selectors; screenshots in `/tmp/graphver-shots`
      reviewed for the error, empty and blocked states.
- [ ] No layout shift while typing: the sheet geometry and the title block height are stable
      between renders.

## Open questions

1. Keep the default split at 44 / 56, or bias it to 40 / 60 now that the sidebar is gone?
2. Should the Library auto-open only on the first visit, or whenever there are no saved
   drawings?
3. Do we want an optional *pinned* Library for people who like the current always-on
   column, at ≥ 1440px?
4. For formats where shape counts are meaningless, should the Content cell show `—` or the
   format-specific count (messages, entities, classes)?
5. Is Archivo acceptable as the single UI family, or should the source stay Instrument Sans
   to keep the docs screenshots consistent?

---

*Design and mock: `design/frontend-v2` on `design/front-end-v2`. The mock uses the real
Mermaid renderer, the real Archivo and JetBrains Mono files, and no production code was
touched.*
