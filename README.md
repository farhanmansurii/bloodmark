<img src="demo/public/mark.svg" width="72" alt="">

# Bloodmark

**Makes PDFs, and stops the wrong ones.**

[See it live](https://bloodmark-pdf.vercel.app) · [PDF tools](https://bloodmark-pdf.vercel.app/tools.html) · [Editor](https://bloodmark-pdf.vercel.app/editor.html) · [Playground](https://bloodmark-pdf.vercel.app/playground.html) · [Guide](https://bloodmark-pdf.vercel.app/docs.html)

[![Thousands of wrong documents turn over and become right ones](docs/images/landing.jpg)](https://bloodmark-pdf.vercel.app)

Somebody writes `{{totl}}` in a template, and 2,500 people get a broken invoice. Bloodmark does not print it. It says:

```text
The data has no "totl". Did you mean "total"?
```

**Design a page once. Fill it with any data. Free and open source.**

Bloodmark is one PDF engine that does three jobs, on your own machine or in your browser:

| | You give it | You get |
|---|---|---|
| **Make** | a template and data | a correct PDF, or a list of what is wrong: an invoice, a ticket, a report, any document |
| **Reuse** | a PDF that you already have | a template with the same look, which you fill again and again |
| **Handle** | any PDFs | the pages in a new order, signed, numbered, blacked out, smaller, locked, or as text |

It is made for people and for AI agents, and it is written in [Blood](https://blood-lang.org).

- **Numbers you can trust.** Totals are exact and count every row, also when a table runs over three pages.
- **Problems, not surprises.** A wrong name, a missing file or a letter that the font does not have is reported with its line and a way to fix it.
- **The same page everywhere.** The browser, Node and the command line use one engine, so the preview is the PDF.
- **No browser on the server.** It is one program of 3.3 MB. It prints the example report in about 0.02 seconds on an Apple M1.

> [!NOTE]
> Bloodmark is new, and so is Blood, which is early pre-alpha. Try it, and look at your PDFs before you depend on them. The [JSON format](FORMAT.md) is the part that we promise to keep stable.

## Already have a PDF?

[![An invoice that became a template: its blanks are marked on the page and listed beside it](docs/images/tools.jpg)](https://bloodmark-pdf.vercel.app/tools.html)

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

**With your ChatGPT plan.** Bloodmark finds most blanks by itself. ChatGPT can find more and give them better names. OpenAI allows this only for a program on your own computer, so it works after `npx bloodmark tools` and not on the website. It sends the words of the PDF to OpenAI, never the file, and only when you press the button.

A new PDF looks very close to the old one, not always the same to the last pixel. Bloodmark reads all the usual kinds of fonts and pictures. We test it with 700 difficult PDFs from the tests of other readers. When something is left out or changed, the page tells you: for example, a font that is not in the PDF prints in a similar one, and some mixed colours are only close. A scan is one picture, so it has no words to change, and Bloodmark does not read them from the picture. It does not make Word or Excel files. The fonts come out of your PDF and still belong to their makers. The signature is a drawing of your name, not a digital certificate.

## How it works

Bloodmark is an engine: the part that does the work, without a window of its own. The [editor](https://bloodmark-pdf.vercel.app/editor.html), the [playground](https://bloodmark-pdf.vercel.app/playground.html) and the command line all call the same one, and so can your app.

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

## What it can do

- **Text** with Markdown, mixed looks, and your own TrueType fonts.
- **Tables** with totals, striped rows, cells with their own look, and a header on every page.
- **Indian amounts**: `inr(484300)` prints ₹4,84,300.00, and `inr_words(484300)` prints it in words, with lakh and crore.
- **Graphs**, QR codes, bar codes, pictures and shapes.
- **Stacks and rows** that place their elements, so what comes after a long table moves down with it.
- **Web pages**: `bloodmark html page.html -o page.pdf` prints [simple HTML](docs/html.md) without a browser, and names what does not print.
- **Pages** of any size, with page numbers, a part that repeats on every page, and one page for each item of a list.

## Try it

The quickest way is the [playground](https://bloodmark-pdf.vercel.app/playground.html): it runs in your browser and needs no account.

On your machine, with Node 20 or newer:

```sh
npx bloodmark render template.json --data data.json -o out.pdf
```

To work on Bloodmark itself, you need Node 22 and [Blood 0.0.19 with its build tools](CONTRIBUTING.md#set-up), because the built engine is not in the repository.

```sh
npm install
npm run build:engine
npm run dev
```

Open the address that it prints for the landing page, and `/playground.html` to work with a template. There, the left side holds the data, the right side shows the pages while you type.

## Edit by hand

Press **Edit by hand** in the playground, or open the [editor](https://bloodmark-pdf.vercel.app/editor.html). There you make or change any document on the page itself: text, tables, graphs, pictures and shapes. It works without an account and without a server, and versions stay in your browser. Press Cmd K to search for any command.

## Make a PDF

`npx bloodmark` needs only Node. The native program does the same and starts faster. Build it once:

```sh
cd engine && blood build bloodmark.main --release -o .blood/bloodmark && cd ..
alias bloodmark="$PWD/engine/.blood/bloodmark"
```

Then check a template and print it:

```sh
bloodmark check  examples/report.template.json --data examples/report.data.json
bloodmark render examples/report.template.json --data examples/report.data.json -o report.pdf
```

`check` lists every problem and changes nothing. `render` writes the PDF.

## Ready-made templates

The folder [examples](examples) has sixteen, such as a report, a certificate, a poster, a menu and name badges. You can open each one in the [playground](https://bloodmark-pdf.vercel.app/playground.html) and change it there.

Five are [made for India](https://bloodmark-pdf.vercel.app/formats.html):

[![A GST invoice, rent receipts, a salary slip, a UPI poster and a biodata](docs/images/india.jpg)](https://bloodmark-pdf.vercel.app/gst-invoice-format.html)

| Template | What it does |
|---|---|
| [GST invoice](https://bloodmark-pdf.vercel.app/gst-invoice-format.html) | CGST and SGST, or IGST for another state, the total in words, and a UPI code with the amount |
| [Rent receipts](https://bloodmark-pdf.vercel.app/rent-receipt-format.html) | twelve months on four pages, with a place for the revenue stamp when the rent is paid in cash |
| [Salary slip](https://bloodmark-pdf.vercel.app/salary-slip-format.html) | earnings, deductions, and the net pay in words |
| [UPI poster](https://bloodmark-pdf.vercel.app/upi-qr-code-poster.html) | a payment code for the counter, in Hindi and English |
| [Biodata](https://bloodmark-pdf.vercel.app/biodata-format.html) | one page for the family |

The names and numbers in them are made up. They are a start and no legal or tax advice, so check them with your accountant.

## With an AI agent

Give your agent [docs/agent-guide.md](docs/agent-guide.md). It is one page. The site has the same text at [`/llms.txt`](https://bloodmark-pdf.vercel.app/llms.txt), and an agent in the browser can drive the page with `window.bloodmark`.

An agent can also call Bloodmark as a tool, and use a PDF that you already have as the example:

```sh
claude mcp add bloodmark -- npx -y bloodmark mcp   # Claude Code
codex mcp add bloodmark -- npx -y bloodmark mcp    # Codex
```

Other programs, such as Cursor, take the same command as JSON:

```json
{ "mcpServers": { "bloodmark": { "command": "npx", "args": ["-y", "bloodmark", "mcp"] } } }
```

Then ask: "Make an invoice for Zoë Berg that looks like `old-invoice.pdf`." The agent turns the old PDF into a template, changes the data, checks it and prints the new one. This is for agents that run on your computer. A chat on a website cannot reach it.

## In your app

```js
import { loadEngine } from "bloodmark"; // npm install bloodmark

const engine = await loadEngine(); // in the browser: loadEngine(address of bloodmark/engine.wasm)
const { document } = engine.fill(template, data, files);
const pdf = engine.pdf(document, { files });
```

More in [the package](npm/README.md) and in [docs/sdk.md](docs/sdk.md), also for the editor as a React component. The editor is not on npm yet.

## Built with Blood

[Blood](https://github.com/anomalyco/blood) is a new systems language by [Anomaly](https://github.com/anomalyco). Its compiler became public in December 2026. Bloodmark shows what a whole program in it looks like: about 21,400 lines of Blood that read fonts, set text, divide tables over pages, and read and write PDF files.

What Blood gives us:

- **One engine, two homes.** The same code becomes a native command and the WebAssembly file that draws the page in your browser, 1.7 MB with gzip.
- **Services in the signature.** A function lists what it uses, such as the file system. So the browser and the tests can put something else in its place.
- **Tests next to the code.** The engine has 137, and `blood test` repeats only those whose result can have changed.
- **Libraries in the box.** The engine uses Blood's own `image` package, and no other library.

If you are curious about Blood, start with [the engine](engine) and the [architecture](ARCHITECTURE.md).

## Read more

| Document | What it answers |
|---|---|
| [Guide](docs/agent-guide.md) | How do I write a template? |
| [Format](FORMAT.md) | What does each key mean? |
| [HTML to PDF](docs/html.md) | Which tags and styles print? |
| [Bloodmark in your app](docs/sdk.md) | How do I call it from my code? |
| [Glossary](GLOSSARY.md) and [decisions](docs/adr) | Which words do we use, and why is it built this way? |
| [Architecture](ARCHITECTURE.md) | How does it work inside? |
| [Contributing](CONTRIBUTING.md) | How do I build and test it? |
| [Roadmap](ROADMAP.md) | What is missing? |

## Thanks

To the developers of [Blood](https://github.com/anomalyco/blood) at [Anomaly](https://anoma.ly), for the language and its `image` package: [kitlangton](https://github.com/kitlangton), [hearnadam](https://github.com/hearnadam), [kommander](https://github.com/kommander) and [all the other contributors](https://github.com/anomalyco/blood/graphs/contributors). If you like Bloodmark, give [their repository](https://github.com/anomalyco/blood) a star too.

The site uses the fonts [Gloock](demo/public/fonts/Gloock-OFL.txt) and [Familjen Grotesk](demo/public/fonts/FamiljenGrotesk-OFL.txt), both under the Open Font License.

Bloodmark is an independent project. It is not made or endorsed by Anomaly.

[MIT licence](LICENSE)
