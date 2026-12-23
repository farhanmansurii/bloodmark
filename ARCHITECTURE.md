# Architecture

Milestone 3 starts a Canva-like editor SDK on the Blood page engine. One layout still produces a PDF and a canvas display list. The editor mutates JSON only through serializable commands.

## Packages

```
JSON template + data
        |
        v
[0] validate / expand     -->  resolved JSON document
        |
        v
[1] parse                 -->  Document
        |
        v
[2] layout                -->  DisplayList
        |
        +-- native / WASM --> PDF 1.7
        +-- WASM          --> packed display list v2 --> canvas
```

| Package | Where it lives now |
|---|---|
| core | Blood sources at the repo root, `packages/core` WASM loader, native CLI and `web/engine.wasm` |
| schema | `packages/schema` Zod source of truth and generated JSON Schema |
| editor | `packages/editor` headless commands, undo, snapping, mentions, constraints |
| react | `packages/react` `<Editor/>`, hooks, controlled mode, theme |
| elements | `packages/elements` `<page-editor>` custom element |
| cli / node | `packages/cli` and `packages/node` wrappers around the native binary |

See [FORMAT.md](FORMAT.md) and [ROADMAP.md](ROADMAP.md).

## Commands

The document JSON is the source of truth. `packages/editor` applies commands such as move, resize, rotate, delete, duplicate, group, reorder, patch, and page add/remove. Undo replays the inverse command, including restore, place, and group identity for structural edits. Commands are plain objects so a later collaboration log can store the same ops.

Hit-testing, element bounds, template expansion, validation, canvas layout, and PDF export run in the engine. The TypeScript editor calls those WASM exports and does not keep a second layout model.

## Layers

### 0. Format, validation, templates

`validate_document` walks the JSON tree and returns path-qualified errors. `packages/schema` is the Zod source of truth for the same format, and `schema/document-v1.schema.json` is generated from it. `expand_template` resolves `styles`, `fonts`, `assets`, `{{expressions}}`, `repeat`, `if`, and tables, then writes a plain document. Expression evaluation and table formulas use the `expr` package. Documents with none of those features pass through unchanged, so existing examples keep the same PDF bytes.

### 1. Document model, parse, validate

`Document` is the internal model: version, target DPI (default 200), pages, and absolutely positioned elements. The parser walks JSON with `std.json.Cursor` and fills `Document`. Layout never sees JSON keys.

A binary loader fills the same `Document`. Compile writes DLB2: the original JSON plus image blobs in tree order.

Coordinates in JSON use a top-left origin, in PDF points. A4 is 595.28 x 841.89 pt. Optional margins are stored on the page for the future flow engine.

Element types: `rect`, `ellipse`, `line`, `path`, `polygon`, `star`, `image`, `text`, `group`, and `table`. Templates also use `repeat` and `if` before expansion. A table is computed during expansion: columns, formats, and footer formulas are written onto the element, and a table that crosses the bottom margin continues on the next page with its header repeated.

### 2. Layout

Layout is one pass over each page's elements: resolve image bytes, turn shapes into paths, apply matrices, flip Y into PDF user space, wrap text, and emit display-list ops.

Images are prepared at the target DPI. JPEG passthrough, resize, PNG, WebP, and the SVG subset are unchanged from milestone 2. Decoded and downscaled pixels are stored in a host-owned cache keyed by content hash, target size, crop, and decode mode. `engine_render_cached` reads and writes that buffer.

Custom fonts are parsed from TTF: cmap, hmtx, glyf outlines, GSUB, and GPOS pair kerning. Layout shapes the string, the canvas backend fills the same glyph outlines, and the PDF backend embeds a subset as Type0/CIDFontType2 with a ToUnicode map. PDF glyph positions use TJ adjustments so kerning matches the shaped advances. Base-14 text stays on the AFM path, so the milestone 2 goldens are unchanged.

Devanagari shaping applies the listed GSUB features and reorders the pre-base matra U+093F. GPOS mark, mkmk, abvm, and blwm positioning are not applied yet. CFF/OTF outlines are not parsed. ToUnicode follows glyph order, so extracted Devanagari text can differ from logical order even when the raster is correct.

### 3. Backends

**PDF.** Native CLI and WASM both call `write_pdf`. The demo Export PDF button uses the WASM export `engine_pdf`.

**Canvas.** WASM writes packed display list version 2. The editor paints one page, caches image bitmaps by content, and during a drag redraws the cached page plus the selection overlay. The document commits when the pointer lifts.

## Interaction

`engine_hit` returns the topmost element id under a page point. The test applies the inverse of the element and group matrices, then checks the local box, ellipse, path, polygon, or star outline, including the stroke band. A rect or ellipse clip rejects points outside the clip.

Double-clicking text opens an edit session. A hidden textarea receives input and IME. The engine draws the text; `engine_caret` returns the caret box for a byte offset. Mention triggers default to `@`, `#`, and `{{`. Suggestions come from a host provider. Inserted mentions stay structured nodes through copy and paste.

`engine_bounds` returns world boxes used for handles, marquee selection, and snapping to page edges, page centers, and other elements.

## Binary format (DLB2)

Unchanged from milestone 2. Header is 64 bytes, magic `DLB1`, version 2. JSON stays the public input.

## Performance

Release build, this machine, milestone 2 JSON path:

| Document | Warm JSON | PDF bytes |
|---|---:|---:|
| invoice | 0.29 ms | 14392 |
| showcase | 0.23 ms | 15508 |
| proposal | 46 ms | 113041 |
| large photos | 604 ms | 202849 |

In the browser demo on this machine, a full layout and paint of a 200-rectangle page took about 9 to 10 ms. The invoice page was about 28 ms on first load and about 4 ms after the mobile fit. The proposal page, which decodes photos, took about 230 to 270 ms per full redraw. During a drag the editor redraws a cached page bitmap and the selection overlay, then commits one layout when the pointer lifts.
