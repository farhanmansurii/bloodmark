import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { htmlToTemplate, loadEngine, pictureSize } from "./src/index.ts";

const wasm = new URL("../../demo/public/engine.wasm", import.meta.url);
const engine = existsSync(wasm) && (await loadEngine(readFileSync(wasm)));
const partsOf = (html, options) => htmlToTemplate(html, options).template.pages[0].elements[0]?.elements ?? [];
const notesOf = (html) => htmlToTemplate(html).notes.map(({ line, message }) => `${line}: ${message}`);
const wordsOf = (one) => (Array.isArray(one) ? one.map(wordsOf).join("|") : one && typeof one === "object" ? (one.text ?? wordsOf([one.elements, one.paragraphs, one.runs, one.rows].filter(Boolean))) : "");

test("reads headings, mixed words and links", () => {
  const [title, words] = partsOf(`<h1>Tea &amp; <i>more</i></h1><p>One <b>two</b>
    <a href="https://example.org">three</a><br>four</p>`);
  assert.equal(title.font_size, 24);
  assert.equal(title.with_next, true);
  assert.deepEqual(title.paragraphs[0].runs.map(({ text, italic }) => [text, !!italic]), [["Tea & ", false], ["more", true]]);
  assert.equal(words.paragraphs.length, 2);
  assert.equal(words.paragraphs[0].runs.at(-1).link, "https://example.org");
});

test("closes what people leave open, as browsers do", () => {
  assert.equal(wordsOf(partsOf("<p>one<p>two<ul><li>a<li>b</ul>")).replace(/[|•\s]+/g, " ").trim(), "one two a b");
  // The end of a table leaves its open cell, and the end of a <div> closes one <div>.
  const parts = partsOf("<table><tr><td>a<td>b</table><p>after</p>");
  assert.deepEqual(parts.map(({ type }) => type), ["table", "text"]);
  assert.equal(partsOf(`<div style="display:flex"><div>a</div><div>b</div></div>`)[0].elements.length, 2);
  // Nobody nests this deep on purpose, and it must not end in an error.
  assert.match(wordsOf(partsOf(`${"<div>".repeat(5000)}x`)), /x/);
});

test("the nearer and the later style wins, also through variables", () => {
  const colour = (html) => partsOf(html)[0].color;
  assert.equal(colour("<style>p{color:red} .a{color:blue} p{color:green}</style><p class=a>x"), "#0000ff");
  assert.equal(colour("<style>#i{color:red}</style><p id=i style='color:rgb(1 2 3)'>x"), "#010203");
  assert.equal(colour("<style>:root{--ink:#123456} p{color:var(--ink)}</style><p>x"), "#123456");
  assert.equal(colour("<style>@media screen{p{color:red}} @media print{p{color:navy}}</style><p>x"), "#000080");
  assert.equal(colour("<style>p{color:rgba(0,0,0,.5)}</style><p>x"), "#808080");
});

test("a table keeps its header, its spans and its colours", () => {
  const [table] = partsOf(`<table bgcolor="#eeeeee"><thead><tr><th>Item<th align=right>Sum</thead>
    <tr><td>Tea<td align=right>5<tr><td colspan=2 style="background:red"><b>All</b> 5</table>`);
  assert.deepEqual(table.columns.map(({ label, align }) => [label, align]), [["Item", "left"], ["Sum", "right"]]);
  assert.deepEqual(table.rows[0].map(({ text, fill }) => [text, fill]), [["Tea", "#eeeeee"], ["5", "#eeeeee"]]);
  assert.equal(table.rows[1][0].span, 2);
  assert.equal(table.rows[1][0].fill, "#ff0000");
});

test("names what does not print, once and with its line", () => {
  assert.deepEqual(notesOf(`<p>a</p>\n<p style="box-shadow:0 0 3px">b</p>\n<p style="box-shadow:0 0 3px">c</p>`), [`2: The style "box-shadow" has no effect.`]);
  assert.match(notesOf(`<input>\n<img src="https://example.org/a.png">x`).join("\n"), /^1: A form field[\s\S]*2: The picture https:\/\/example\.org\/a\.png is on the internet/);
  assert.match(notesOf(`<link rel=stylesheet href=a.css>\n<p style="width:50vw">x`).join("\n"), /^1: The style sheet "a\.css" is not read[\s\S]*2: A length in "vw"/);
  assert.match(notesOf("").join(), /nothing on the page/);
  assert.deepEqual(notesOf("<style>p{margin:0;color:red}</style><p>x</p><!-- <video> --><script>alert(1)</script>"), []);
});

test("{{name}} prints as it is without data, and takes a value with it", { skip: !engine }, () => {
  const print = (placeholders) => wordsOf(engine.fill(htmlToTemplate("<p>Dear {{name}}", { placeholders }).template, `{"name":"Zoë"}`).document.pages[0].elements);
  assert.equal(print(false), "Dear {{name}}");
  assert.equal(print(true), "Dear Zoë");
});

test("a drawing becomes one that the engine reads", { skip: !engine }, () => {
  const [image] = partsOf(`<p style="color:navy"><svg width=20 height=10 fill=none stroke=currentColor><g transform="translate(1 2) rotate(90, 5, 5)"><rect width=9 height=4 style="fill:red"/></g><text>x</text></svg>`);
  const text = Buffer.from(image.src.split(",")[1], "base64").toString();
  assert.match(text, /viewBox="0 0 20 10"/);
  assert.match(text, /<g fill="none" stroke="#000080">/);
  assert.match(text, /<g transform="matrix\(0,1,-1,0,11,2\)"><rect width="9" height="4" fill="#ff0000"\/><\/g>/);
  assert.doesNotMatch(text, /<text/);
});

test("a picture takes its size from the file", () => {
  const svg = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"/>`);
  const [image] = partsOf(`<img src="a.svg">`, { sizeOf: () => pictureSize(svg) });
  assert.deepEqual([image.w, image.h], [30, 15]);
});

test("strange pages give a PDF, and never an error", { skip: !engine }, () => {
  const pages = ["", "<", "<p", "<table><td>", "<table></table>", "<svg>", "<svg/>", "<img>", "&#0;&#xD800;", "{{", "}}{{x", "<hr>", `<p>${"x".repeat(3000)}`, "<table><td colspan=9999>x</table>", "<table><tr><td rowspan=9>x<td>y<tr><td>z</table>", "<style>{{{</style>x",
    "<style>@page{size:1mm 1mm}</style>x", "<style>@page{margin:50cm}</style>x", "<div style='width:0'>x</div>", "<p style='font-size:0'>x", "<p style='line-height:0'>x", "<p style='margin:9999px'>x", "<h1 style='padding:500px'>x</h1>", "<div style='display:flex'></div>", "<div style='display:flex'>a<b>b</b></div>", "<div style='width:-5px;padding:-3px'>x</div>", "<p style='text-align:justify'>x"];
  for (const page of pages) {
    const { template } = htmlToTemplate(page), errors = engine.check(template).problems.filter(({ level, code }) => level === "error" && code !== "missing_character");
    assert.deepEqual(errors, [], page.slice(0, 80));
    assert.ok(engine.pdf(engine.fill(template).document).length > 500, page.slice(0, 80));
  }
});
