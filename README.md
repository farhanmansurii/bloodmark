# Bloodmark

A template and data go in, a correct PDF comes out: a report, a list, a certificate, a letter, any document. It is made for people and for AI agents.

- **Numbers you can trust.** Totals are exact and count every row, also when a table runs over three pages.
- **Problems, not surprises.** A wrong name, a missing file or a letter that the font does not have is reported with its line and a way to fix it.
- **The same page everywhere.** The browser, Node and the command line use one engine, so the preview is the PDF.
- **No browser on the server.** It is one small program.

## Try it

```sh
npm install
npm run dev
```

Open the address that it prints. The left side holds the data, the right side shows the pages while you type.

## Edit by hand

Press **Edit by hand** in the playground, or open `/editor.html`. There you make or change any document on the page itself: text, tables, graphs, pictures and shapes. It works without an account and without a server, and versions stay in your browser.

## Make a PDF

```sh
bloodmark check  examples/report.template.json --data examples/report.data.json
bloodmark render examples/report.template.json --data examples/report.data.json -o report.pdf
```

`check` lists every problem and changes nothing. `render` writes the PDF. The folder [examples](examples) has templates to start from.

## With an AI agent

Give your agent [docs/agent-guide.md](docs/agent-guide.md). It is one page, and `bloodmark guide` prints the same text. The playground has it at `/llms.txt`, and an agent in the browser can drive the page with `window.bloodmark`.

## In your app

```js
import { loadEngine } from "@bloodmark/core";

const engine = await loadEngine("/engine.wasm");
const { document } = engine.fill(template, data, files);
const pdf = engine.pdf(document, { files });
```

More in [docs/sdk.md](docs/sdk.md), also for the editor as a React component. The packages are not on npm yet.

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

[MIT licence](LICENSE)
