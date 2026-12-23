import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { loadEngine, pdfToJson, pdfToJsonBestEffort } from "./src/index.ts";

// The text looks like the marks around the source, and ₹ needs three bytes.
const text = "₹100 /BloodmarkSource 99999 0 R\nendstream";
const source = {
  version: 1,
  kind: "document",
  pages: [{ size: "A4", elements: [{ type: "text", x: 40, y: 60, text }] }],
};

const object = (id, dict, stream) => [
  `${id} 0 obj\n<< ${dict} /Length ${stream.length} >>\nstream\n`,
  stream,
  "\nendstream\nendobj\n",
];
const pdfOf = (...parts) =>
  new Uint8Array(Buffer.concat(["%PDF-1.7\n", ...parts].map((part) => Buffer.from(part))));

test("reads the embedded source back exactly", async () => {
  const pdf = pdfOf(
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R /BloodmarkSource 9 0 R >>\nendobj\n",
    ...object(9, "/Type /EmbeddedFile", Buffer.from(JSON.stringify(source))),
  );
  assert.deepEqual(pdfToJson(pdf), source);
  assert.deepEqual(await pdfToJsonBestEffort(pdf), source);
});

test("says so when there is no embedded source", () => {
  assert.throws(
    () => pdfToJson(pdfOf("1 0 obj\n<< /Type /Catalog >>\nendobj\n")),
    /no embedded source/,
  );
});

test("finds the texts of another PDF, also in packed pages", async () => {
  const page = (words) => Buffer.from(`BT /F1 12 Tf 40 700 Td (${words}) Tj ET\n`);
  const pdf = pdfOf(
    ...object(4, "", page("Hello PDF")),
    ...object(5, "/Filter /FlateDecode", deflateSync(page("Packed page"))),
  );
  const { kind, pages } = await pdfToJsonBestEffort(pdf);
  assert.equal(kind, "document");
  assert.deepEqual(
    pages[0].elements.map((el) => [el.text, el.x, el.y]),
    [
      ["Hello PDF", 40, 129.89],
      ["Packed page", 40, 129.89],
    ],
  );
});

const wasm = new URL("../../demo/public/engine.wasm", import.meta.url);
test(
  "the engine embeds the source only when asked",
  { skip: !existsSync(wasm) && "engine.wasm is not built" },
  async () => {
    const engine = await loadEngine(readFileSync(wasm));
    assert.deepEqual(pdfToJson(engine.pdf(source, { embedSource: true })), source);
    const empty = { ...source, pages: [{ size: "A4", elements: [] }] };
    assert.throws(() => pdfToJson(engine.pdf(empty)), /no embedded source/);
  },
);
