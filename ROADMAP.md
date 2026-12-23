# Roadmap

The renderer is becoming an editor SDK on one engine. JSON stays the public document. Every document change goes through a serializable command so undo, and later a shared op log, use the same path.

## Packages

| Package | Role |
|---|---|
| `core` | Blood engine compiled to WASM and native: model, layout, hit-testing, PDF and canvas display lists |
| `editor` | Headless TypeScript API: selection, commands, undo, snapping |
| `react` | UI kit: canvas, toolbar, properties, layers |
| `server` | CLI and later a service that turns the same JSON into PDF with no browser |

Milestone 3 starts this split. The Blood sources still live at the repo root and are the `core` package. `packages/editor` and `packages/react` are the first TypeScript layers. The native CLI is the `server` path.

## Later

- Generated input forms from the Zod document schema and per-template input schemas.
- Rich text follow-ups: HTML import, GPOS mark positioning, CFF/OTF, and logical-order ToUnicode for Devanagari.
- Tables still to do: merged cells. Columns, repeating headers, formats, computed columns, and footer formulas already run through the expression engine.
- Templating beyond milestone 3: nested groups and nested data, still expanded before layout.
- Page flow for content that does not fit one page.
- PDF Level 2 still recovers text positions. Paths, images, and fonts from arbitrary PDFs stay later work.
- Collaboration through the command log, then a CRDT over those ops.

## Invariants

- Commands are the only mutation path. They are plain JSON.
- Undo stores the inverse command, or a document snapshot when the inverse is a structural rewrite.
- Layout and hit-testing stay in the engine. The UI does not invent a second geometry model.
- Template expansion produces a plain resolved document before layout.
