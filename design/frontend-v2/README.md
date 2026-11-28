# Brass & Ink — front-end redesign proposal

Tracking issue: [#2 — Redesign the front end](https://github.com/salmonenjoyer68/Graphver/issues/2).

A high-fidelity, static mock of the proposed Graphver front end. Nothing in the app
is wired to this folder; it exists so the direction can be reviewed as a picture
before any React is rewritten.

| | |
| --- | --- |
| `DESIGN.md` | the rationale, tokens and principles behind the mock |
| `index.html`, `mock.css`, `mock.js` | the mock itself (Vite + Mermaid, real fonts) |
| `shots/` | the four review screenshots |
| `shoot.mjs`, `shot.sh` | Playwright script and a wrapper that serves the mock, shoots it, and cleans up |
| `contrast.py` | the contrast checks the palette was tuned against |

## The four screens

**The bench, dark (default).** One rail, source on the left, the drawing on a vellum
sheet whose bottom edge is a real title block.

![The bench, dark](shots/bench-dark.png)

**The same sheet in daylight.** Same structure, different luminance; brass spends
itself on the active line and the render lamp.

![The bench, light](shots/bench-light.png)

**The Library** opens over the bench instead of taking a column from it. Examples and
saved drawings, one list, no tabs.

![The Library panel](shots/library.png)

**Narrow.** The bench stacks, the seam turns horizontal, the title block drops to two
cells.

![The stacked narrow bench](shots/narrow.png)

## Run it

```bash
bash design/frontend-v2/shot.sh      # serves on :5199, writes shots/, exits
pnpm vite design/frontend-v2 --port 5199   # or just browse it
```

Query flags: `?theme=light`, `?panel=library`.

## The idea in one paragraph

A drawing instrument, not stationery: an ink-green bench, a neutral vellum sheet, brass
used only for "the pen is here", and a real title block signing the drawing. The source
keeps the left half, the drawing the right, and the only persistent chrome is a single
rail and a status plate. Everything else — examples, saved drawings — lives in a Library
that opens over the bench instead of stealing a column from it.
