# @bloodmark/node

Makes PDFs from Node with the native program `bloodmark`. It takes the program that `BLOODMARK_BIN` names, or else the one on `PATH`.

```js
import { check, fill, renderPdf } from "@bloodmark/node";

const result = await renderPdf(template, data);
if (result.ok) await writeFile("letter.pdf", result.pdf);
else console.log(result.problems);
```

| Function | Result |
|---|---|
| `check(template, data?)` | `{ ok, kind, pages, problems }` |
| `fill(template, data?)` | `{ ok, document, problems }` |
| `renderPdf(template, data?, { embedSource? })` | `{ ok, pdf, problems }` |

The template and the data are objects or JSON texts. With a JSON text, the `line` and `column` of a problem fit your file. A problem in the files does not throw. A missing program does.

Images and fonts must be in the `assets` of the template, because the program works in a temporary folder and does not see yours.

`@bloodmark/core` does the same without a program, with the engine as WASM.
