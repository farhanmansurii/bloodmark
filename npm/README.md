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

## One PDF for each line of a spreadsheet

Make a certificate for each person or a bill for each customer, from Excel (`.xlsx`) or CSV. `customers.csv`:

```csv
Name,Total
Zoë Berg,3907.40
Ada Holm,"1,250.00"
```

```sh
npx bloodmark each invoice.json customers.csv --data data.json -o bills
```

That makes `bills/01 Zoë Berg.pdf` and `bills/02 Ada Holm.pdf`. With `-o bills.zip` you get one ZIP, with `-o bills.pdf` one PDF to print, and without `-o` it only checks.

- **The data is the example.** It says which values the template takes. A column goes to the value with its name: "Employee name" to `employee.name`. A value without a column, such as your address, stays the same in every PDF, and the command lists those.
- **A column without a clear place stops it.** Say where it goes with `--match "Student=person"`. Leave a column out with `--match "Phone="`, or all of them with `--skip-rest`.
- **All lines are checked first.** An empty amount, an `#N/A` or a letter that the font does not have stops it with the line and the column, and no PDF is made. `--strict` also stops at an empty text.
- **Dates and numbers** print the way the sheet shows them. A date takes the form of the example, so `30 November 2026` stays like that.
- **Without the command line:** drop the Excel or CSV file on the [playground](https://bloodmark-pdf.vercel.app/playground.html). The file stays in your browser.
- `--sheet "May"` takes another sheet of the file. Old `.xls` files and files with a password have to be saved as `.xlsx` first.

## A web page as a PDF

You have the invoice as HTML? Print it as it is, without a browser. `hello.html`:

```html
<style>
  body { font: 14px Helvetica }
  h1 { color: #0b5cad }
  td { border-bottom: 1px solid #ddd; padding: 6px }
</style>
<h1>Invoice 2026-114</h1>
<p>For <b>Zoë Berg</b></p>
<table width="100%">
  <tr><th align="left">Item<th align="right">Amount
  <tr><td>Green tea<td align="right">5,040.00
</table>
```

```sh
npx bloodmark html hello.html -o hello.pdf
```

It takes text, lists, tables, boxes, pictures, and `flex` and `grid` for parts beside each other. It is for simple pages and does not copy a browser, so it names every style that does not print, with its line. `--data data.json` fills `{{name}}` in the page, and `--template page.json` keeps the page as a template. [Everything that prints](https://github.com/farhanmansurii/bloodmark/blob/main/docs/html.md).

## A PDF that you already have

Drop a PDF on [the tools page](https://bloodmark-pdf.vercel.app/tools.html). Your browser does the work, so the file is not uploaded. There are no ads, no account and no watermark.

- **Make it a template.** Your old invoice becomes a form. Type new values and save a new PDF with the same look, or take the template with you.
- **Put pages in order.** Split, join, reorder, turn and remove. The pages are copied as they are, so nothing gets blurred. Photos become pages too.
- **Write, sign and black out.** A page with a black box is saved as a picture, so what was under the box is gone and not only covered.
- **Page numbers and a watermark** on every page.
- **Make it smaller**, for mail and forms with a limit.
- **Lock and unlock.** Save with a password (AES-256), or open a locked PDF with the password that you know.
- **Take things out.** Pages as pictures, or the words as text or Markdown, for example for an AI.

To run the same page on your own computer, also without internet:

```sh
npx bloodmark tools
```

Or without a window:

```sh
npx bloodmark pages  report.pdf --pick 3,1-2 -o short.pdf   # page 3, then 1 and 2
npx bloodmark pages  one.pdf two.pdf -o both.pdf            # join
npx bloodmark import invoice.pdf -o invoice.document.json   # its texts, shapes, pictures and fonts as JSON
```

**With your ChatGPT plan.** Bloodmark finds most blanks by itself. ChatGPT can find more and give them better names. OpenAI allows this only for a program on your own computer, so it works after `npx bloodmark tools` and not on the website. It sends the words of the PDF to OpenAI, never the file, and only when you press the button.

A new PDF looks very close to the old one, not always the same to the last pixel. Bloodmark reads all the usual kinds of fonts and pictures. We test it with 700 difficult PDFs from the tests of other readers. When something is left out or changed, the page tells you: for example, a font that is not in the PDF prints in a similar one, and some mixed colours are only close. A scan is one picture, so it has no words to change, and Bloodmark does not read them from the picture. It does not make Word or Excel files. The fonts come out of your PDF and still belong to their makers. The signature is a drawing of your name, not a digital certificate.

## With an AI agent

`npx bloodmark mcp` gives an agent the tools to check and print a template, to copy pages, and to make a template from a reference PDF.

```sh
claude mcp add bloodmark -- npx -y bloodmark mcp   # Claude Code
codex mcp add bloodmark -- npx -y bloodmark mcp    # Codex
```

Other programs, such as Cursor, take the same command as JSON:

```json
{ "mcpServers": { "bloodmark": { "command": "npx", "args": ["-y", "bloodmark", "mcp"] } } }
```

Then ask: "Make an invoice for Zoë Berg that looks like `old-invoice.pdf`." The agent turns the old PDF into a template, changes the data, checks it and prints the new one. This is for agents that run on your computer. A chat on a website cannot reach it.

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

## A text box for your page

People write with bold words, links, headings and lists, and you get Markdown, HTML or a PDF. It needs no React and no other package. This is a whole page:

```html
<!doctype html>
<script type="module" src="https://cdn.jsdelivr.net/npm/bloodmark/dist/text.js"></script>

<bloodmark-text label="Note" value="Pay **before Friday**"></bloodmark-text>
<button onclick="save()">Save as PDF</button>

<script>
  async function save() {
    const pdf = await document.querySelector("bloodmark-text").toPdf();
    window.open(URL.createObjectURL(new Blob([pdf], { type: "application/pdf" })));
  }
</script>
```

With a bundler such as Vite, run `npm install bloodmark` and import it once:

```js
import "bloodmark/text";

const box = document.querySelector("bloodmark-text");
box.value;                 // "Pay **before Friday**", also to set
box.html;                  // "<p>Pay <b>before Friday</b></p>", safe to show, also to set
const pdf = await box.toPdf();
```

In React 19 it is an element like any other:

```jsx
import "bloodmark/text";

export const Note = ({ note, setNote }) => (
  <bloodmark-text label="Note" value={note} onInput={(event) => setNote(event.currentTarget.value)} />
);
```

- **In a form** it works like a `textarea`: `name`, `required`, `disabled`, `readonly`, `placeholder`, reset, and the events `input` and `change`.
- **Your colours:** `bloodmark-text { --bm-accent: green; --bm-radius: 0 }`. There are also `--bm-ink`, `--bm-soft`, `--bm-paper`, `--bm-line`, `--bm-font` and `--bm-height`.
- **Your own button:** `box.addButton({ label: "Add thanks", run: (box) => box.insert("**Thanks**") })`.
- **Your own page:** `box.toPdf({ template, data, name: "note" })` puts the text where the template says `"markdown": "{{note}}"`.
- **Other letters:** the built-in font has the letters of Western Europe. For others give a font: `box.toPdf({ fonts: { "Noto Sans": "/NotoSans.ttf" } })`. When a letter is missing, you get an error and not a wrong PDF.
- **The engine** (1.7 MB) is loaded for the first PDF only. If your page keeps it in another place, say so: `import { setEngine } from "bloodmark/text"; setEngine("/engine.wasm")`.

Underline, colours, tables and pictures are not in it, and it is not for writing together at the same time. [What we tested](https://github.com/farhanmansurii/bloodmark/blob/main/docs/text-box.md) lists the browsers and keyboards.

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
