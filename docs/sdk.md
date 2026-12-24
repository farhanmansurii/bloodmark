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
