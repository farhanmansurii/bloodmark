/** The pages about the Indian templates, the words of the pages that a program draws, and the list of all pages. They are plain HTML, so a search engine or an AI can read them without running anything. */

import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { readInline, readMarkdown, type Block } from "./src/markdown.ts";

const SITE = "https://bloodmark-pdf.vercel.app";
type Format = { id: string; file: string; name: string; says: string; title: string; heading: string; description: string; lead: string; has: string[]; asked: [string, string][] };

const FORMATS: Format[] = [
  {
    id: "gst", file: "gst-invoice-format", name: "GST invoice", says: "CGST and SGST, or IGST, worked out for you.",
    title: "GST invoice format in PDF, free, with UPI QR code", heading: "GST invoice format",
    description: "Free GST invoice format in PDF. Type your items and it works out CGST, SGST or IGST, the total in words and a UPI QR code. No login, and nothing is uploaded.",
    lead: "Type your items, and the tax, the total and the amount in words follow by themselves. Then save the invoice as a PDF.",
    has: [
      "Your name, address and GSTIN, and those of the buyer",
      "Invoice number, date, place of supply and reverse charge",
      "For each item: HSN code, quantity, unit, rate, taxable value, GST rate and tax",
      "CGST and SGST inside your state, IGST outside it. The two state codes decide",
      "Rounding to the full rupee, and the total in words with lakh and crore",
      "A UPI QR code that already has the amount in it",
      "Your bank details and a place to sign",
    ],
    asked: [
      ["What must a GST invoice have?", "<a href=\"https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html\">Rule 46 of the CGST Rules</a> has the full list. The main points are the name, address and GSTIN of the seller, a serial number, the date, the buyer, the HSN code, the taxable value, the rate and amount of tax, whether reverse charge applies, and a signature. A supply to another state also names the place of supply. The law asks for these details and not for one fixed design."],
      ["How long can the invoice number be?", "Up to 16 characters: letters, numbers, a hyphen and a slash. It has to be unique within the financial year, such as KH/26-27/0148."],
      ["When do I charge IGST in place of CGST and SGST?", "Usually when the place of supply is in another state. Inside your own state the tax is divided into CGST and SGST. Change the state code of the supply in the template, and the invoice changes with it."],
      ["Is this an e-invoice?", "No. An e-invoice needs a reference number and a QR code from the government portal. The QR code here is only for the payment."],
    ],
  },
  {
    id: "rent", file: "rent-receipt-format", name: "Rent receipts", says: "Twelve months for your HRA claim.",
    title: "Rent receipt format for HRA, 12 months in one free PDF", heading: "Rent receipt format for HRA",
    description: "Free rent receipt format in PDF for your HRA claim. Type the names and the rent once and print all 12 months on 4 pages. No login, and nothing is uploaded.",
    lead: "Type the names, the address and the rent once. You get a receipt for each month from April to March, three on a page, ready to cut and sign.",
    has: [
      "Names of the tenant and the landlord, and the address of the home",
      "The month, its first and last day, and the date of the payment",
      "The rent in numbers and in words",
      "How it was paid: bank transfer, UPI, cheque or cash",
      "The PAN of the landlord",
      "A box for the revenue stamp, only on receipts for more than ₹5,000 in cash",
      "A line for the signature of the landlord",
    ],
    asked: [
      ["When is the PAN of the landlord needed?", "For an HRA claim, when the rent is more than ₹1,00,000 in a year, which is about ₹8,333 a month. A landlord without a PAN usually gives a signed declaration. Your employer can ask for more, so check with payroll."],
      ["Do I need a revenue stamp?", "A ₹1 revenue stamp belongs on a receipt for more than ₹5,000 in cash. A receipt for a bank transfer, UPI or a cheque does not need one."],
      ["Do I need a receipt for every month?", "Many employers accept receipts for some months only, and others want all twelve. This format makes all twelve, so you can hand in what they ask for."],
      ["Can I fill in a rent that I did not pay?", "No. A receipt is a proof of a real payment, and the landlord signs it."],
    ],
  },
  {
    id: "salary", file: "salary-slip-format", name: "Salary slip", says: "Earnings, deductions and the net pay.",
    title: "Salary slip format in PDF, free for small companies", heading: "Salary slip format",
    description: "Free salary slip format in PDF with basic pay, HRA, PF and professional tax. It adds up the gross and the net pay and writes it in words. No login or upload.",
    lead: "Type the earnings and the deductions. The gross pay, the net pay and the net pay in words follow by themselves.",
    has: [
      "The net pay on top, in numbers and in words",
      "Name, employee number, role, UAN, PAN and the end of the bank account number",
      "Days in the month, days paid and leave without pay",
      "Earnings such as basic pay, house rent allowance and bonus",
      "Deductions such as provident fund, professional tax and an advance",
      "What the company pays on top, such as its part of the provident fund",
    ],
    asked: [
      ["How is the net pay worked out?", "Add all earnings to get the gross pay, then take away the deductions. In the example, ₹78,000 less ₹7,000 is ₹71,000. The part that the company pays into the provident fund is shown but not taken away."],
      ["Can I add my own rows?", "Yes. Add or remove any earning or deduction, and the sums change with them."],
      ["Is this the official wage slip form?", "No. It is a common layout. <a href=\"https://www.lawspedia.in/rule-52-of-the-code-on-wages-central-rules-2026\">Rule 52 of the Code on Wages (Central) Rules, 2026</a> names a Form V for wage slips. Ask your accountant which form your company needs."],
      ["Can I make slips for the whole team?", "Yes. The same template takes a file with data for each person, from the command line, from your own program or with an AI agent. <a href=\"./docs.html\">The guide</a> shows how."],
    ],
  },
  {
    id: "upi", file: "upi-qr-code-poster", name: "UPI poster", says: "A QR code for the counter, in Hindi and English.",
    title: "UPI QR code poster for your shop, free PDF to print", heading: "UPI QR code poster for your shop",
    description: "Make a free UPI QR code poster for your shop in Hindi and English. Type the shop name and UPI ID, save the PDF and print it. Works with any UPI app.",
    lead: "Type the name of your shop and your UPI ID. The QR code changes with them. Then save the PDF and print it for the counter.",
    has: [
      "A large QR code that UPI apps read",
      "The name of your shop and your UPI ID in plain letters, so customers can check them",
      "<span lang=\"hi\">यहाँ स्कैन करके पैसे दें</span>, and the same in English. You can change both lines",
      "Size A5, for a stand or a wall",
    ],
    asked: [
      ["Where do I find my UPI ID?", "In your UPI app, usually on your profile or beside your own QR code. It looks like name@bank."],
      ["Does the customer type the amount?", "Yes. This code has no amount in it, so one poster works for every sale. For a code with the amount, use the <a href=\"./gst-invoice-format.html\">GST invoice</a>."],
      ["How do I know that it works?", "Scan it with your own phone and pay ₹1 before you print many. Check that the app shows your name."],
      ["Does Bloodmark see my payments?", "No. The code only holds your UPI ID and the name of the shop. The payment goes from one bank to the other through the UPI app."],
    ],
  },
  {
    id: "biodata", file: "biodata-format", name: "Biodata", says: "One page for the family.",
    title: "Biodata format for marriage, free one-page PDF", heading: "Biodata format for marriage",
    description: "Free marriage biodata format in PDF. One page with a petal border for personal details, education, work, family and contact. No login, and nothing is uploaded.",
    lead: "One page with a petal border. Type your details, remove what you do not want to share, and save the PDF for WhatsApp or for print.",
    has: [
      "Your name and one line about you",
      "About you: birth, height, languages, food and what you like",
      "Education and work",
      "Family",
      "Whom to contact, with phone and email",
    ],
    asked: [
      ["What do I write in a biodata?", "Keep it to one page. Your name, birth date, height, education, work, family and a contact are enough for a first look. One honest line about what you like says more than a long list."],
      ["Can I add rashi, gotra or community?", "Yes. Every section is a list of a name and a value, so you can add a row for anything, or leave it out."],
      ["Can I add a photo?", "Yes. Open the page in the editor, put the picture where you want it and save the PDF."],
      ["What should I leave out?", "Your Aadhaar and PAN numbers, your bank details and your exact address. A biodata is sent on to people whom you do not know."],
    ],
  },
];
const HUB = {
  file: "formats", title: "Free PDF formats for India: GST invoice, rent receipt, salary slip", heading: "Free PDF formats for India",
  description: "Free formats in PDF for India: GST invoice, rent receipts for HRA, salary slip, UPI QR code poster and marriage biodata. Fill them in your browser. No login or upload.",
  lead: "Pick one, type your own details and save the PDF. It is free, there is no login, and what you type stays in your browser.",
};

const escape = (text: string) => text.replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]!);
const list = (from: Format[]) => `<ul class="formats">${from.map((one) => `<li><a href="./${one.file}.html"><img src="./formats/${one.id}.jpg" alt="${one.heading}" width="600" height="848" loading="lazy" /><b>${one.name}</b><span>${one.says}</span></a></li>`).join("")}</ul>`;

function page(one: Format | typeof HUB): string {
  const url = `${SITE}/${one.file}.html`, format = "id" in one ? one : null, picture = `${SITE}/og/${format?.id ?? "formats"}.jpg`;
  const crumbs = [["Bloodmark", `${SITE}/`], [HUB.heading, `${SITE}/${HUB.file}.html`], ...(format ? [[format.heading, url]] : [])];
  const facts = {
    "@context": "https://schema.org", "@graph": [
      { "@type": "WebPage", name: one.heading, description: one.description, url, inLanguage: "en-IN", isAccessibleForFree: true, primaryImageOfPage: picture },
      { "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) },
    ],
  };
  return `<!doctype html>
<html lang="en-IN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${one.title} | Bloodmark</title>
    <meta name="description" content="${escape(one.description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Bloodmark" />
    <meta property="og:locale" content="en_IN" />
    <meta property="og:title" content="${one.title}" />
    <meta property="og:description" content="${escape(one.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${picture}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${one.heading}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="theme-color" content="#ffffff" />
    <link rel="icon" href="./mark.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/src/formats.css" />
    <script type="application/ld+json">${JSON.stringify(facts).replace(/</g, "\\u003c")}</script>
  </head>
  <body>
    <header>
      <a class="brand" href="./"><img src="./mark.svg" alt="" width="34" height="40" />Bloodmark</a>
      <nav aria-label="Bloodmark"><a href="./formats.html">Formats</a><a href="./tools.html">PDF tools</a><a href="./editor.html">Editor</a></nav>
    </header>
    <main>
      <section class="top${format ? "" : " all"}">
        <div>
          <h1>${one.heading}</h1>
          <p class="lead">${one.lead}</p>
          ${format ? `<p class="ways"><a class="button" href="./playground.html?example=${format.id}">Fill it in</a> <a class="button light" href="./formats/${format.id}.pdf" download="${format.file}.pdf">Download the sample PDF</a></p>
          <p class="small">Free, without a login. What you type stays in your browser.</p>` : ""}
        </div>
        ${format ? `<a class="sheet" href="./playground.html?example=${format.id}"><img src="./formats/${format.id}.jpg" alt="Sample: ${format.heading}, filled with made-up details" width="600" height="848" /></a>` : ""}
      </section>
      ${format ? `<section class="two">
        <div><h2>What is in it</h2><ul>${format.has.map((text) => `<li>${text}</li>`).join("")}</ul></div>
        <div><h2>How to use it</h2><ol><li>Press “Fill it in”. The sample opens with a form for its details.</li><li>Type your own details. The page changes while you type.</li><li>Press “Export PDF”.</li></ol><p>To change the design too, click anything on the page.</p></div>
      </section>
      <section class="asked"><h2>Common questions</h2>${format.asked.map(([question, answer]) => `<h3>${question}</h3><p>${answer}</p>`).join("")}</section>` : ""}
      <section><h2>${format ? "More formats" : "Pick a format"}</h2>${list(FORMATS.filter((other) => other !== one))}</section>
      ${format ? "" : `<section class="asked"><h2>Good to know</h2>
        <h3>Are they really free?</h3><p>Yes. Bloodmark is free and open source, and it puts no watermark or advertisement on your PDF.</p>
        <h3>Where do my details go?</h3><p>Nowhere. Your browser makes the PDF on your own phone or computer.</p>
        <h3>I already have my own invoice. Can I use that?</h3><p>Yes. <a href="./tools.html">The PDF tools</a> turn an old PDF into a form that you fill again. They also merge, split, sign, shrink and lock PDFs.</p>
        <h3>Can an AI agent fill them?</h3><p>Yes. The templates are plain JSON, and <a href="./llms.txt">one page of text</a> tells an agent how to use them.</p></section>`}
    </main>
    <footer>
      <p>The names and numbers in the samples are made up. The formats are a start and no legal or tax advice, so check them with your accountant.</p>
      <p><a href="./">Bloodmark</a> <a href="./formats.html">Formats</a> <a href="./tools.html">PDF tools</a> <a href="./docs.html">Guide</a> <a href="https://github.com/farhanmansurii/bloodmark">GitHub</a></p>
    </footer>
  </body>
</html>
`;
}
const PAGES = new Map([HUB, ...FORMATS].map((one) => [`${one.file}.html`, page(one)]));

/* The guide is drawn by React. Until then, and for a reader without it, its words are in the page. */
const inline = (text: string) => readInline(text).map((piece) => piece.kind === "code" ? `<code>${escape(piece.text)}</code>` : piece.kind === "strong" ? `<strong>${escape(piece.text)}</strong>` : piece.kind === "link" ? `<a href="${escape(piece.href)}">${escape(piece.text)}</a>` : escape(piece.text)).join("");
const words = (blocks: Block[]): string => blocks.map((block) => {
  switch (block.kind) {
    case "heading": return `<h${block.level}>${inline(block.text)}</h${block.level}>`;
    case "text": case "quote": return `<p>${inline(block.text)}</p>`;
    case "code": return `<div class="docs-code"><pre><code>${escape(block.text)}</code></pre></div>`;
    case "list": return `<ul>${block.items.map((item) => `<li>${words(item)}</li>`).join("")}</ul>`;
    case "table": return `<div class="docs-table"><table><thead><tr>${block.head.map((cell) => `<th>${inline(cell)}</th>`).join("")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
}).join("\n");
const guide = () => `<div class="docs"><nav class="docs-list"></nav><article>${words(readMarkdown(readFileSync(new URL("../docs/agent-guide.md", import.meta.url), "utf8")))}</article></div>`;

const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["", ...PAGES.keys(), "tools.html", "editor.html", "playground.html", "docs.html"].map((path) => `  <url><loc>${SITE}/${path}</loc></url>`).join("\n")}\n</urlset>\n`;

export const inputs = Object.fromEntries([...PAGES.keys()].map((name) => [name.slice(0, -5), name]));
export function formats(): Plugin {
  let root = "";
  return {
    name: "bloodmark-formats", enforce: "pre",
    configResolved(config) { root = config.root; },
    resolveId(id) { const name = id.replace(`${root}/`, ""); return PAGES.has(name) ? `${root}/${name}` : null; },
    load(id) { return PAGES.get(id.replace(`${root}/`, "")) ?? null; },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const name = request.url!.slice(1).split("?")[0], html = PAGES.get(name);
        if (name === "sitemap.xml") return void response.setHeader("content-type", "application/xml").end(sitemap());
        if (!html) return next();
        response.setHeader("content-type", "text/html").end(await server.transformIndexHtml(request.url!, html));
      });
    },
    transformIndexHtml: { order: "pre", handler: (html) => html.replace("<!-- guide -->", guide) },
    generateBundle() { this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap() }); },
  };
}
