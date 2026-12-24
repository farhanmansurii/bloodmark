# Bloodmark

**Makes PDFs, and stops the wrong ones.** [See it live](https://bloodmark-pdf.vercel.app)

**Design a page once. Fill it with any data. Free and open source.**

Bloodmark is a PDF engine. A template and data go in, a correct PDF comes out. A typing mistake does not become a wrong PDF, it becomes a message:

```text
The data has no "totl". Did you mean "total"?
```

It works on the command line, in Node 20 or newer, and in the browser. It needs no other package, no browser on the server and no account.

## On the command line

`invoice.json`

```json
{
  "version": 1,
  "kind": "template",
  "pages": [{
    "size": "A4",
    "elements": [
      { "type": "text", "x": 48, "y": 48, "font_size": 28, "text": "Invoice for {{name}}" },
      { "type": "text", "x": 48, "y": 96, "text": "You owe us ${{number(total, 2)}}." }
    ]
  }]
}
```

`data.json`

```json
{ "name": "Zoë Berg", "total": 3907.4 }
```

```sh
npx bloodmark check  invoice.json --data data.json
npx bloodmark render invoice.json --data data.json -o invoice.pdf
```

`check` lists every problem and makes no PDF. Images and fonts are read from the folder of the template. The exit code is 0 when all is well, 1 for a problem in your files, and 2 for a wrong command. `--json` prints the report for a program, and `--strict` also stops on warnings.

## In Node

```js
import { writeFileSync } from "node:fs";
import { loadEngine } from "bloodmark";

const engine = await loadEngine();
const filled = engine.fill(template, data);
if (filled.ok) writeFileSync("invoice.pdf", engine.pdf(filled.document));
else console.log(filled.problems);
```

## In the browser

Give `loadEngine` the address of the file `bloodmark/engine.wasm`. With Vite:

```js
import wasm from "bloodmark/engine.wasm?url";
import { loadEngine } from "bloodmark";

const engine = await loadEngine(wasm);
```

`paintPage(canvas, readPicture(engine.render(document)), 0, 1)` shows the first page. The same engine draws the page and writes the PDF.

Images and fonts go in as `files`: `engine.fill(template, data, { "logo.png": "data:image/png;base64,..." })`.

## How it works

Bloodmark is an engine: the part that does the work, without a window of its own. The command, your Node program and your web page all use the same one, the file `engine.wasm` in this package.

You give it two files. The **template** is the look of the page, with gaps such as `{{total}}`. The **data** is what goes in the gaps. Then the engine takes four steps:

1. **Check.** It reads both files and collects every problem, each with its line and a way to fix it. With an error, it stops here and there is no PDF.
2. **Fill.** It puts the data in the gaps, works out the sums, repeats what has to repeat, and divides long tables over pages. The result is a *document*: plain JSON in which nothing is left to work out.
3. **Place.** It reads the shapes of the letters from the font, breaks the lines, and gives each letter, line and picture its exact place on the page.
4. **Write.** It writes these places as a PDF, or hands them to the browser, which paints them on the screen.

Steps 1 to 3 are the same for the PDF and the screen, so what you see is what you print. No web browser is involved in making the PDF. That makes it small and quick.

## Use it anywhere

Think of Bloodmark as a transformer: JSON goes in, a finished page comes out. It opens no files and calls no network by itself, so it fits wherever your data is. This is a whole invoice service in Node:

```js
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { loadEngine } from "bloodmark";

const engine = await loadEngine();
const template = readFileSync("invoice.json", "utf8");

createServer(async (request, response) => {
  const data = await new Response(request).text();
  const filled = engine.fill(template, data);
  if (filled.ok) response.setHeader("content-type", "application/pdf").end(engine.pdf(filled.document));
  else response.writeHead(422, { "content-type": "application/json" }).end(JSON.stringify(filled.problems));
}).listen(3000);
```

You can step in at each point, because everything between the steps is plain JSON:

| You want to | Do this |
|---|---|
| change the look | edit the template: page size, colors, places, your own TrueType fonts and pictures |
| use one look for many people | keep the template and send other data |
| make templates from code | build the JSON in any language, there is no special syntax around it |
| change a page after it is filled | edit the document that `fill` returns, then draw it |
| show it on the screen | `render` and `paintPage` draw the same page on a canvas |
| only find mistakes | `check` returns a list of problems and makes no PDF |

## More

- [Guide](https://bloodmark-pdf.vercel.app/docs.html), also as [one page for AI agents](https://bloodmark-pdf.vercel.app/llms.txt)
- [Format](https://github.com/farhanmansurii/bloodmark/blob/main/FORMAT.md): every key
- [Examples](https://github.com/farhanmansurii/bloodmark/tree/main/examples) to start from

Bloodmark is new. Look at your PDFs before you depend on them.

## Thanks

The engine is written in [Blood](https://blood-lang.org), a new language by [Anomaly](https://anoma.ly). Its code is [on GitHub](https://github.com/anomalyco/blood). Thanks to its developers: [kitlangton](https://github.com/kitlangton), [hearnadam](https://github.com/hearnadam), [kommander](https://github.com/kommander) and [all the other contributors](https://github.com/anomalyco/blood/graphs/contributors).

Bloodmark is an independent project and is not endorsed by Anomaly.

MIT licence
