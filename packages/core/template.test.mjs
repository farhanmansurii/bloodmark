import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { findBlanks, isName, loadEngine, makeTemplate } from "./src/index.ts";

const wasm = new URL("../../demo/public/engine.wasm", import.meta.url);
const engine = existsSync(wasm) && (await loadEngine(readFileSync(wasm)));
const text = (id, x, y, words) => ({ type: "text", id, x, y, text: words, font: "Helvetica", font_size: 10 });
const right = (id, edge, y, words, w) => text(id, edge - w, y, words);
/** What a reader makes of an invoice of somebody else. */
const invoice = {
  version: 1, kind: "document", pages: [{ size: "A4", elements: [
    text("t1", 40, 40, "Invoice number: 2023-17\nDue 4 May 2023"), text("t2", 40, 80, "Write {{name}} here"),
    text("t3", 40, 120, "Description"), text("t4", 300, 120, "Quantity"), text("t5", 460, 120, "Amount"),
    text("a1", 40, 140, "Beeswax"), text("a2", 310, 140, "2"), right("a3", 500, 140, "42.00", 25.02),
    text("b1", 40, 160, "Chair"), text("b2", 310, 160, "1"), right("b3", 500, 160, "1,170.00", 38.92),
    text("t6", 40, 200, "Total"), right("t7", 500, 200, "$ 1,212.00", 47.26),
  ] }],
};
const shown = (document) => engine.bounds(document, 0).map(({ id, x, y, w }) => [id.replace(/@.*/, ""), Math.round(x), Math.round(y), Math.round(w)]).sort();

test("finds the facts of an invoice, and filling it again gives the same page", { skip: !engine && "Make engine.wasm first." }, () => {
  const blanks = findBlanks(invoice);
  const { template, data, left } = makeTemplate(invoice, blanks, [engine.bounds(invoice, 0)]);
  assert.deepEqual(left, []);
  assert.deepEqual(data, {
    lines: [{ description: "Beeswax", quantity: "2", amount: "42.00" }, { description: "Chair", quantity: "1", amount: "1,170.00" }],
    invoice_number: "2023-17", due: "4 May 2023", total: "$ 1,212.00",
  });
  const filled = engine.fill(template, data);
  assert.ok(filled.ok, JSON.stringify(filled.problems));
  assert.deepEqual(shown(filled.document).map((one) => one.slice(1)).sort(), shown(invoice).map((one) => one.slice(1)).sort());
  assert.match(JSON.stringify(filled.document), /Write \{\{name\}\} here/);

  // A third row and a longer amount print too, and the amount still ends where the others do.
  data.lines.push({ description: "Lamp", quantity: "3", amount: "99,999.00" });
  const more = engine.fill(template, data);
  const lamp = engine.bounds(more.document, 0).filter((box) => Math.round(box.y) === 180);
  assert.equal(lamp.length, 3);
  assert.ok(lamp.some((box) => Math.abs(box.x + box.w - 500) < 0.5));
  assert.equal(engine.bounds(more.document, 0).find((box) => box.id === "t6").y, 220);
});

test("refuses blanks that would print something else", () => {
  const blank = (id, from, to, name) => ({ id, from, to, name });
  const wrong = [blank("t1", 0, 99, "a"), blank("zz", 0, 1, "b"), blank("a1", 0, 7, "x y"), blank("b1", 0, 5, "goods")];
  const { data, left } = makeTemplate(invoice, [blank("a1", 0, 7, "goods"), ...wrong]);
  assert.deepEqual(data, { goods: "Beeswax" });
  assert.equal(left.length, 4);
  assert.deepEqual(makeTemplate(invoice, [blank("a1", 0, 7, "rows[1].name")]).data, {});
  assert.deepEqual(["a.b[0].c", "__proto__", "a..b", "lines[99999].x", "1a", "index"].map(isName), [true, false, false, false, false, false]);
});
