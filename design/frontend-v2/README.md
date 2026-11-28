# Brass & Ink — front-end redesign proposal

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

## Screenshots

| Shot | What it shows |
| --- | --- |
| `shots/bench-dark.png` | the default bench, 1680×1050 |
| `shots/bench-light.png` | the same sheet in daylight |
| `shots/library.png` | the Library panel over the bench (⌘B) |
| `shots/narrow.png` | the stacked bench at 430px |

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
