# Architecture

One engine checks, fills, places and draws. The PDF, the preview in the browser and the editor all come from it, so they always agree.

```
template + data
      |
   prepare            engine/pipeline.blood
      |  read the JSON, collect every problem      report.blood, json_tree.blood
      |  fill: formulas, repeat, if, tables        template.blood, expr/
      |  Markdown in the data becomes text         markdown.blood
      |  divide long tables over pages             table_layout.blood
      v
  document            plain JSON, nothing left to work out
      |
   layout             engine/layout.blood, text_layout.blood, graph.blood
      |  look at the result: texts that overlap, letters that a font does not have      review.blood
      v
display list          letters, shapes and images, each with its place
      |
      +--> PDF 1.7        engine/pdf.blood
      +--> packed list    engine/wasm.blood, painted on a canvas by packages/core
```

A PDF from another program goes the other way:

```
PDF --> objects and streams      engine/pdf_read.blood
          |
          +--> copied pages      engine/pdf_pages.blood, for split, join, turn, sign, shrink and lock
          +--> document          engine/pdf_import.blood, with pdf_face.blood and font_build.blood for the fonts
                  |
               template + data   packages/core/src/template.ts, which finds the values that change
```

## Rules that hold everywhere

- **A template and a document are two things.** A template has placeholders and formulas. A document has only what is printed. The engine draws documents and never recalculates them. See [ADR 0002](docs/adr/0002-templates-and-documents-are-separate.md).
- **The engine measures.** TypeScript asks for boxes (`bounds`), for the element under the pointer (`hit`) and for the place of the text cursor (`caret`). It never works out a place by itself.
- **One table layout.** The split over pages and the drawing use the same `layout_table`, so a row cannot be counted on one page and drawn on another.
- **A check goes on after a problem.** `prepare` collects the problems, each with its path, its line and what to write instead. An input with an error is never drawn.
- **Data stays out of the PDF.** A PDF holds the printed words. The document goes in only when the caller asks for it. See [ADR 0003](docs/adr/0003-embedded-source-is-off-by-default.md).

## Parts

| Folder | What it does |
|---|---|
| `engine/` | The engine and the command line program, in Blood |
| `engine/expr/` | The formulas: `sum(amount)`, `if(paid, "yes", "no")` |
| `packages/schema` | The format in Zod. It makes the JSON Schema in `schema/` and types a template for TypeScript |
| `packages/core` | Loads the engine in the browser and in Node, paints pages, reads the document back out of a PDF |
| `packages/node` | Runs the command line program from Node |
| `npm/` | The npm package `bloodmark`: the engine, `packages/core` and the command in one. `scripts/build-npm.mjs` puts them together |
| `packages/cli` | The `bloodmark` command as an npm package |
| `packages/editor` | The editor without a screen: commands, undo, snapping |
| `packages/react` | The editor for React, and the shared parts of the interface in `ui/` |
| `packages/elements` | The editor as the custom element `<page-editor>` |
| `demo/` | The site: the landing page, the PDF tools, the playground, the editor page and the docs page. The documents on the landing page are one Bloodmark template, in `demo/src/landing/designs.ts`. The pages about the Indian formats and the sitemap are made in `demo/formats.ts`, and their pictures and sample PDFs by `scripts/pictures.mjs` |

## The playground

`demo/src/playground/store.ts` holds the template, the data, the files and the last picture. A change goes to `engine.worker.ts`, which runs the engine beside the page, so typing never waits for a layout. Only the newest answer is shown. When an input has an error, the last good page stays, marked as old, with the problem next to it.

`places.ts` knows which piece of data prints where: it reads the placeholders of the template and the boxes of the engine. A field in the form and its place on the page find each other through it.

An agent in the browser uses `window.bloodmark`, which is made in `agent.ts` from the same store.

## The PDF tools

`demo/src/tools/` is one page for PDFs that exist. The engine runs in a worker. The pages on the screen are drawn from the imported document, but split, join, turn and sign copy the pages of the PDF itself, so a part that the import leaves out is still in the saved file. A page with a black box is the exception: `desk.ts` paints it as one picture and the old page is not copied, so nothing stays under the box.

`npx bloodmark tools` (`npm/tools.mjs`) serves the same page on `127.0.0.1`. Only there can `npm/chatgpt.mjs` use the ChatGPT plan of the user, because OpenAI allows that login only for a program on their computer. The login stays in a file that only they can read. `npm/mcp.mjs` gives agents the same work as tools.

## The editor

The document JSON is the only state. Each change is a command, a plain object, and each command has an opposite for undo. During a drag the page moves on the canvas alone. The document changes once, when the pointer lifts, and then the engine draws the page again.

Everything that a person can do stands once in a list of actions (`packages/react/actions.ts`): its name, its keys, when it is possible and what it does. The menus, the bar beside the selection, the search and the keys read that list, and so does `session.act(id, input)`, which an AI agent uses. Everything that can stand on a page is a block in the same way (`blocks.ts`). A plugin adds its own actions, blocks and buttons to these lists, so it can do what the built-in parts can.

A text is edited in a hidden text field, so typing in any language works. The engine draws the letters and says where the cursor stands.

## Files

An image or a font is found in this order: its own `data`, a `data:` text, the `assets` of the document, then the folder of the JSON file. In the browser there is no folder, so the caller passes the files. A check names a file that is missing.
