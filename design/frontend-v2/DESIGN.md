# Graphver, second bench — design plan

Working title for the direction: **Brass & Ink**. A drawing instrument, not stationery.

## The brief

Graphver turns text into a drawing. The people using it are developers: they paste a
Mermaid flowchart or a SQL schema, glance at the sheet, fix a line, export an SVG for a
PR or a doc. Sessions are short, often in a second tab beside an editor. The interface
has one job: keep the source and the drawing in the same field of view, and make the
drawing good enough to ship.

## What the current bench gets right, and what it does not

Right: the sheet is the only bright object on screen; the split workbench is the correct
shape; mono for data, no chrome around the code.

Wrong, or at least unexamined:

- **It is dressed as stationery, not instruments.** Warm brown bench, cream paper,
  terracotta underline, serif-adjacent warmth — the palette reads "editorial product"
  rather than "drawing tool". It is also the exact warm-cream + terracotta cluster that
  every generated page reaches for.
- **Three toolbars and two status lines.** Export exists in the top bar and in the
  preview bar; the format lives in global chrome although it belongs to the source; the
  editor strip repeats what the status bar already says.
- **The chrome competes with the drawing.** Every panel edge is a border; every action
  is a 30px button; the sheet is framed by four rows of UI.
- **The seam is invisible.** The one interesting relationship in the product — this text
  produces that drawing — is a 9px grey drag handle.
- **Format is buried.** Twelve formats live behind a scrolling dropdown; the renderer
  (browser or server) and its privacy consequence are 9.5px text at the bottom of the
  sheet.

## Direction

A bench for a **pen plotter**: a deep ink-green field, a neutral vellum sheet, brass as
the only live colour, and typography that reads as an engraved plate. The sheet carries a
real **title block** — the way a technical drawing is signed — and tiny registration
crosses at its corners. Brass is used for exactly one thing: the state of the pen
(active line, render lamp, focus, "drawn").

Three structural moves:

1. **One rail, no sidebar.** Identity, document, and three actions. Examples and saved
   diagrams move into a Library panel that opens over the bench (⌘B) and auto-opens on
   first run. This buys the bench 220px of width for the two things that matter.
2. **The seam becomes an instrument.** A 26px brass-tipped carriage between source and
   sheet, with a pen lamp at its centre: pulsing while a render is in flight, steady when
   the sheet is current.
3. **Chrome recedes into the paper.** The sheet's own title block carries format, shape
   count, renderer, and latency — metadata lives on the drawing, not in a toolbar.

## Tokens

### Colour — dark bench (default)

| Token | Value | Role |
| --- | --- | --- |
| bench | `#0E1412` | the field behind everything |
| well | `#0A0F0D` | the source well, one step deeper than the bench |
| plate | `#141B18` | top rail, status plate, floating controls |
| line | `#232E2A` | structural hairlines |
| ink | `#E9EEE8` | primary text |
| ink-2 | `#A7B3AC` | secondary text |
| ink-3 | `#7B8881` | tertiary, still ≥ 4.5:1 on the bench |
| brass | `#D3AE5C` | the pen: active line, lamp, focus, drawn |
| brass-hi | `#EDCB7F` | brass under hover / glow |
| paper | `#FAFAF4` | the sheet — neutral, never cream |
| paper-line | `#D7D9CB` | sheet edge, grid |
| paper-ink | `#131917` | drawing text and title block |
| paper-ink-3 | `#6A736C` | title-block keys, 4.7:1 on the sheet |
| fault | `#E06A4F` | errors only |

### Colour — light bench

bench `#D3D6C9`, well `#F7F7EF`, plate `#E9EAE0`, line `#BFC4B5`, ink `#141A18`,
ink-2 `#4A5551`, ink-3 `#4F5A55`, brass `#6E5210`, paper `#FFFFFF`, paper-ink `#131917`.
Every text token clears 4.5:1 on its own ground.

### Type

- **Archivo Variable** — UI and display, including the wordmark (width 112, weight 700).
  A technical grotesque with a width axis, which gives labels a stamped, drawn feel
  without a second family.
- **JetBrains Mono Variable** — source, counts, latency, coordinates. Data only.
- Scale: 10.5 / 11.5 / 12.5 / 13.5 / 16 (wordmark) / 28 (dialog titles).
- Sentence case everywhere except the title block, where capitals are the sheet's own
  convention rather than a decorative eyebrow.

### Layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ ◇ Graphver            Storefront schema ·      Library Share Export ▾ ☀ ⚙ │ 52
├──────────────────────────────────────┬─┬──────────────────────────────┤
│ SQL ▾    schema.sql          Unsaved  │ │                    − 100% + ⤢ │ 34
│                                      │ │  ┌────────────────────────┐  │
│  1  -- a small storefront schema     │l│  │                        │  │
│  2                                   │a│  │        drawing         │  │
│  3  CREATE TABLE customers (         │m│  │                        │  │
│                                      │p│  │                        │  │
│                                      │ │  ├────────────────────────┤  │
│                                      │ │  │ title block            │  │
│                                      │ │  └────────────────────────┘  │
├──────────────────────────────────────┴─┴──────────────────────────────┤
│ Ln 11, Col 3 │ 19 lines                       ● Drawn locally  131 ms │ 30
└───────────────────────────────────────────────────────────────────────┘
```

Content is left-aligned in the source, centred on the sheet, and the document name sits
centred in the rail. The seam is 26px and the only element that is allowed to move.

Narrow (< 900px): the bench stacks, the seam turns horizontal, the title block drops to
two cells, and the rail keeps only the mark, the document name and the two actions that
matter on a phone (Library, Export).

### Principles

1. The sheet is the only light object. Nothing else may be brighter than the drawing.
2. Brass means "the pen is here". If it is not about state, it is not brass.
3. Metadata belongs on the drawing (title block), not in a toolbar.
4. One place per action. Export appears once.
5. Type does the shouting; borders stay hairline.

## Check against the defaults

- *Cream + serif + terracotta*: rejected. The sheet is neutral white, the bench is cool
  ink-green, the accent is brass.
- *Near-black + acid accent*: the bench is a green-cast graphite rather than #0B0B0B, and
  brass is a muted metal, not an acid signal. The dark theme also carries a paper sheet,
  so the page is not one flat dark field.
- *Broadsheet hairline, zero radius*: not adopted — 3px radii on controls, and the sheet's
  edges are the only hard frame.
- *SaaS card kit*: rejected. Panes are planes, not cards; only the sheet has a shadow.
- *Template chrome*: no all-caps eyebrows, no `A · B · C` strings in the rail, no arrow
  glyphs in buttons, no decorative numbering. Mono is reserved for values that are
  actually data.
