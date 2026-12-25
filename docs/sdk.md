# Bloodmark in your app

Bloodmark runs in the browser, in Node and on the command line, and gives the same PDF in all three.

For a field in your page in which people write a text and save it as a PDF, see [the text box](../npm/README.md#a-text-box-for-your-page).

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

## One PDF for each line of a spreadsheet

```js
import { dataOf, fileNames, matchColumns, readSheet } from "@bloodmark/core";

const sheet = await readSheet(bytes);                    // .xlsx or .csv, as a Uint8Array
const matches = matchColumns(sheet.columns, data);       // set `path` of a match to choose another place
const names = fileNames(sheet, matches);
for (const line of sheet.lines) {
  const row = dataOf(line, matches, data);               // the example with the cells of this line in it
  if (row.problems.length) console.log(line.line, row.problems[0].message);
}
```

`data` is an example. It says what each value is, a number or a text. `matchColumns` leaves `path` out when a name is not clear, and `could` lists the places that it fits. `zip([{ name, bytes }])` puts the PDFs into one file.

## From a web page

```js
import { htmlToTemplate } from "@bloodmark/core";

const { template, notes } = htmlToTemplate(html);       // notes: what does not print, with its line
```

[HTML to PDF](html.md) has the list of tags and styles.

## With a PDF that you already have

```js
import { findBlanks, makeTemplate } from "@bloodmark/core";

const { ok, document, notes, message } = engine.importPdf(pdf);           // the PDF as a document
const { template, data } = makeTemplate(document, findBlanks(document), engine.allBounds(document));
data.total = "$ 99.00";
const next = engine.pdf(engine.fill(template, data).document);
```

`importPdf` reads the texts, shapes, pictures and fonts. `notes` says what it had to leave out, and a PDF that it cannot read gives `ok: false` with a `message`. `findBlanks` guesses what changes from one PDF to the next. You can also give your own list: `{ id, from, to, name }` is a part of one text. The boxes of `allBounds` let `makeTemplate` keep amounts on their right edge and repeat the rows of a table.

`engine.pdfInfo(pdf)` gives the sizes of the pages. `engine.pdfPages([one, two], [{ file: 1, page: 0, turn: 90 }])` makes a new PDF from pages of others. It copies them as they are. Instead of the list, `null` takes all pages. A third argument opens and finishes: `{ passwords: ["old"] }` opens locked files, `{ password: "new" }` locks the new one, and `{ dpi: 110 }` makes it smaller.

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

### Add your own tools

A plugin adds to the editor without a change to it. All keys but `name` are optional.

```tsx
const mine: Plugin = {
  name: "mine",
  // A button at the head of the right panel. The search has its commands too.
  menus: [{ label: "Send", icon: "agent", actions: [{ id: "send", label: "Send for approval", group: "file", run: async (session) => upload(await session.pdf()) }] }],
  // Another kind of file, to open or to drop on the page.
  readers: [{ accept: ".csv", fits: (file) => file.name.endsWith(".csv"), read: async (file) => documentFrom(await file.text()) }],
};
<EditorApp plugins={[mine]} />
```

`blocks`, `actions`, `groups` and `bar` add to the tab Insert, to the commands, to the right panel and to the bar beside the selection. The PDF tools are such a plugin: `demo/src/tools/plugin.ts`. A new PDF tool is one entry in `demo/src/tools/jobs.ts`.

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
