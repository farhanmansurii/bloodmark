<img src="demo/public/mark.svg" width="72" alt="">

# Bloodmark

**Makes PDFs, and stops the wrong ones.**

[See it live](https://bloodmark-pdf.vercel.app) · [Editor](https://bloodmark-pdf.vercel.app/editor.html) · [Playground](https://bloodmark-pdf.vercel.app/playground.html) · [Guide](https://bloodmark-pdf.vercel.app/docs.html)

[![Thousands of wrong documents turn over and become right ones](docs/images/landing.jpg)](https://bloodmark-pdf.vercel.app)

Somebody writes `{{totl}}` in a template, and 2,500 people get a broken invoice. Bloodmark does not print it. It says:

```text
The data has no "totl". Did you mean "total"?
```

A template and data go in, a correct PDF comes out: an invoice, a ticket, a report, a certificate, any document. It is made for people and for AI agents, and its engine is written in [Blood](https://blood-lang.org).

- **Numbers you can trust.** Totals are exact and count every row, also when a table runs over three pages.
- **Problems, not surprises.** A wrong name, a missing file or a letter that the font does not have is reported with its line and a way to fix it.
- **The same page everywhere.** The browser, Node and the command line use one engine, so the preview is the PDF.
- **No browser on the server.** It is one program of 2.5 MB. It prints the example report in about 0.02 seconds on an Apple M1.

> [!NOTE]
> Bloodmark is new, and so is Blood, which is early pre-alpha. Try it, and look at your PDFs before you depend on them. The [JSON format](FORMAT.md) is the part that we promise to keep stable.

## What it can do

- **Text** with Markdown, mixed looks, and your own TrueType fonts.
- **Tables** with totals, striped rows, cells with their own look, and a header on every page.
- **Graphs**, QR codes, bar codes, pictures and shapes.
- **Stacks and rows** that place their elements, so what comes after a long table moves down with it.
- **Pages** of any size, with page numbers, a part that repeats on every page, and one page for each item of a list.

## Try it

The quickest way is the [playground](https://bloodmark-pdf.vercel.app/playground.html): it runs in your browser and needs no account.

To run it on your machine, you need Node 22 and [Blood 0.0.19 with its build tools](CONTRIBUTING.md#set-up), because the built engine is not in the repository.

```sh
npm install
npm run build:engine
npm run dev
```

Open the address that it prints for the landing page, and `/playground.html` to work with a template. There, the left side holds the data, the right side shows the pages while you type.

## Edit by hand

Press **Edit by hand** in the playground, or open the [editor](https://bloodmark-pdf.vercel.app/editor.html). There you make or change any document on the page itself: text, tables, graphs, pictures and shapes. It works without an account and without a server, and versions stay in your browser. Press Cmd K to search for any command.

## Make a PDF

Build the command once:

```sh
cd engine && blood build bloodmark.main --release -o .blood/bloodmark && cd ..
alias bloodmark="$PWD/engine/.blood/bloodmark"
```

Then check a template and print it:

```sh
bloodmark check  examples/report.template.json --data examples/report.data.json
bloodmark render examples/report.template.json --data examples/report.data.json -o report.pdf
```

`check` lists every problem and changes nothing. `render` writes the PDF. The folder [examples](examples) has eleven templates to start from, such as a report, a certificate, a poster, a menu and name badges.

## With an AI agent

Give your agent [docs/agent-guide.md](docs/agent-guide.md). It is one page. The site has the same text at [`/llms.txt`](https://bloodmark-pdf.vercel.app/llms.txt), and an agent in the browser can drive the page with `window.bloodmark`.

## In your app

```js
import { loadEngine } from "@bloodmark/core";

const engine = await loadEngine("/engine.wasm");
const { document } = engine.fill(template, data, files);
const pdf = engine.pdf(document, { files });
```

More in [docs/sdk.md](docs/sdk.md), also for the editor as a React component. The packages are not on npm yet.

## Built with Blood

[Blood](https://github.com/anomalyco/blood) is a new systems language by [Anomaly](https://github.com/anomalyco). Its compiler became public in December 2026. Bloodmark shows what a whole program in it looks like: about 13,600 lines of Blood that read fonts, set text, divide tables over pages, and write PDF files.

What Blood gives us:

- **One engine, two homes.** The same code becomes a native command and the WebAssembly file that draws the page in your browser, 1.2 MB with gzip.
- **Services in the signature.** A function lists what it uses, such as the file system. So the browser and the tests can put something else in its place.
- **Tests next to the code.** The engine has more than 500, and `blood test` repeats only those whose result can have changed.
- **Libraries in the box.** The engine uses Blood's own `image` package, and no other library.

If you are curious about Blood, start with [the engine](engine) and the [architecture](ARCHITECTURE.md).

## Read more

| Document | What it answers |
|---|---|
| [Guide](docs/agent-guide.md) | How do I write a template? |
| [Format](FORMAT.md) | What does each key mean? |
| [Bloodmark in your app](docs/sdk.md) | How do I call it from my code? |
| [Glossary](GLOSSARY.md) and [decisions](docs/adr) | Which words do we use, and why is it built this way? |
| [Architecture](ARCHITECTURE.md) | How does it work inside? |
| [Contributing](CONTRIBUTING.md) | How do I build and test it? |
| [Roadmap](ROADMAP.md) | What is missing? |

## Thanks

To the makers of [Blood](https://blood-lang.org) at Anomaly, for the language and its `image` package. The site uses the fonts [Gloock](demo/public/fonts/Gloock-OFL.txt) and [Familjen Grotesk](demo/public/fonts/FamiljenGrotesk-OFL.txt), both under the Open Font License.

Bloodmark is an independent project. It is not made or endorsed by Anomaly.

[MIT licence](LICENSE)
