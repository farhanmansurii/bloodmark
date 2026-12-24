# Bloodmark in your app

Bloodmark runs in the browser, in Node and on the command line, and gives the same PDF in all three.

## In the browser or in Node

`@bloodmark/core` loads the engine, one file named `engine.wasm`.

```js
import { loadEngine } from "@bloodmark/core";

const engine = await loadEngine("/engine.wasm");   // in Node: loadEngine(readFileSync("engine.wasm"))
const files = { "fonts/Inter-Regular.ttf": "data:font/ttf;base64,..." };

const report = engine.check(template, data, files);
if (!report.ok) throw new Error(report.problems[0].message);

const { document } = engine.fill(template, data, files);
const pdf = engine.pdf(document, { files });       // a Uint8Array
```

`files` holds the images and fonts that the template names in `src`. To show a page, `readPicture(engine.render(document, files))` reads the drawing and `paintPage(canvas, picture, page, scale)` paints it.

## With a PDF that you already have

```js
import { findBlanks, makeTemplate } from "@bloodmark/core";

const { ok, document, notes, message } = engine.importPdf(pdf);           // the PDF as a document
const { template, data } = makeTemplate(document, findBlanks(document), engine.allBounds(document));
data.total = "$ 99.00";
const next = engine.pdf(engine.fill(template, data).document);
```

`importPdf` reads the texts, shapes, pictures and fonts. `notes` says what it had to leave out, and a PDF that it cannot read gives `ok: false` with a `message`. `findBlanks` guesses what changes from one PDF to the next. You can also give your own list: `{ id, from, to, name }` is a part of one text. The boxes of `allBounds` let `makeTemplate` keep amounts on their right edge and repeat the rows of a table.

`engine.pdfInfo(pdf)` gives the sizes of the pages. `engine.pdfPages([one, two], [{ file: 1, page: 0, turn: 90 }])` makes a new PDF from pages of others. It copies them as they are.

## On a server

The command line program is the fastest way. A page takes a few milliseconds, and no browser is involved.

```sh
bloodmark render report.template.json --data report.data.json -o report.pdf --strict
```

## The editor in a React app

`@bloodmark/react` has the page editor. It changes a document, not a template.

```jsx
import { Editor } from "@bloodmark/react";

<Editor document={document} onChange={setDocument} />
```

## Packages

Only `bloodmark` is on npm. It has the engine, all of `@bloodmark/core` and the command, see [its README](../npm/README.md). The others are for work inside this repository.

| Package | What it is for |
|---|---|
| `bloodmark` | the npm package, in the folder `npm/` |
| `@bloodmark/core` | check, fill, draw and export in the browser and in Node, and read the source back out of a PDF |
| `@bloodmark/schema` | the format as a Zod schema and as JSON Schema |
| `@bloodmark/editor` | the editor without a screen: commands, undo, selection, mentions, limits |
| `@bloodmark/react` | the editor as a React component |
| `@bloodmark/elements` | the editor as the custom element `<page-editor>` |
| `@bloodmark/node`, `@bloodmark/cli` | call the command line program from Node |
