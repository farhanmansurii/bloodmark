# @bloodmark/core

The engine, for the browser and for Node. It is one file, `engine.wasm`, that `npm run build:engine` makes.

```ts
import { loadEngine } from "@bloodmark/core";

const engine = await loadEngine("/engine.wasm"); // in Node: loadEngine(readFileSync("engine.wasm"))
const files = { "logo.png": "data:image/png;base64,..." };

const filled = engine.fill(template, data, files);
if (filled.ok) {
  const pdf = engine.pdf(filled.document, { files });
}
```

`template`, `data` and `document` can be objects or JSON texts. `files` holds the images and fonts that the JSON names in `src`.

| Name | What it does |
|---|---|
| `engine.check` | lists every problem, without making a PDF |
| `engine.fill` | gives the document, or the problems |
| `engine.pdf` | gives the PDF as a `Uint8Array`. With `embedSource: true` it carries its document |
| `engine.render` | draws a document. Read the result with `readPicture` and show a page with `paintPage` |
| `engine.hit`, `engine.bounds`, `engine.caret` | for an editor: the element at a point, the box of each element, the place of the text cursor |
| `pdfToJson` | reads the embedded source of a PDF. It throws when there is none |
| `pdfToJsonBestEffort` | the same, but for any other PDF it collects the texts and their places |
| `mapJson`, `pathAt`, `lineAt` | connect the path of a problem with its place in the JSON text |
| `formatJson` | writes JSON in a layout that people can read |

More in [docs/sdk.md](../../docs/sdk.md).
