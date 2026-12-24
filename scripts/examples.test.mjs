/** The examples and the guide are what people and agents copy, so they must be free of problems. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadEngine } from "../packages/core/src/index.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const engine = await loadEngine(read("demo/public/engine.wasm"));
const files = Object.fromEntries(["Inter", "NotoSansDevanagari"].map((name) => `fonts/${name}-Regular.ttf`).map((path) => [path, `data:font/ttf;base64,${read(`examples/${path}`).toString("base64")}`]));
const example = (name) => [read(`examples/${name}.template.json`).toString(), read(`examples/${name}.data.json`).toString()];
const guide = read("docs/agent-guide.md").toString().split("## A complete example")[1].split("```json\n").slice(1, 3).map((part) => part.split("\n```")[0]);

/** Checks one example, draws it, and returns the document as text. */
function printed(name, template, data, pages) {
  const report = engine.check(template, data, files);
  assert.deepEqual(report.problems, [], name);
  assert.equal(report.pages, pages, `${name}: pages`);
  const { document } = engine.fill(template, data, files);
  assert.equal(document.pages.length, pages, `${name}: pages of the document`);
  const text = JSON.stringify(document.pages);
  assert.doesNotMatch(text, /\{\{/, `${name}: every placeholder is filled`);
  assert.equal(Buffer.from(engine.pdf(document, { files })).subarray(0, 5).toString(), "%PDF-");
  return text;
}
const times = (text, part) => text.split(part).length - 1;
const sum = (list) => list.reduce((a, b) => a + b, 0);

// Every number is calculated here a second time.
const trip = printed("guide", ...guide, 1);
const { days } = JSON.parse(guide[1]);
const km = sum(days.map((day) => day.km));
assert.equal(times(trip, `"${km.toFixed(2)}"`), 1, "guide: the distance in the table");
assert.equal(times(trip, `"${km.toFixed(1)} km"`), 1, "guide: the distance at the top");
assert.equal(times(trip, `"${(km / sum(days.map((day) => day.hours))).toFixed(2)}"`), 1, "guide: the average speed");

const [reportTemplate, reportData] = example("report");
const report = printed("report", reportTemplate, reportData, 1);
const { high, low, rain } = JSON.parse(reportData);
for (const text of [`${Math.max(...high).toFixed(1)}°`, `${Math.min(...low).toFixed(1)}°`, `${sum(rain).toFixed(1)} mm`, `${Math.max(...rain).toFixed(1)} mm`]) {
  assert.equal(times(report, `"${text}"`), 1, `report: ${text}`);
}

const [yearTemplate, yearData] = example("year");
const year = printed("year", yearTemplate, yearData, 1);
const { months } = JSON.parse(yearData);
const [trips, guests] = ["trips", "guests"].map((key) => sum(months.map((month) => month[key])));
for (const text of [trips, guests, (guests / trips).toFixed(1)]) assert.equal(times(year, `"${text}"`), 1, `year: ${text}`);

const [partsTemplate, partsData] = example("parts");
const list = printed("parts", partsTemplate, partsData, 3);
const { parts } = JSON.parse(partsData);
for (const { part } of parts) assert.equal(times(list, `["${part}"`), 1, `parts: ${part}`);
const grams = sum(parts.map(({ qty, weight }) => qty * weight));
assert.equal(times(list, `"${grams.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}"`), 1, "parts: the weight of all pages");
assert.equal(times(list, `"${sum(parts.map(({ qty }) => qty))}"`), 1, "parts: the pieces of all pages");

const [certificateTemplate, certificateData] = example("certificate");
assert.match(printed("certificate", certificateTemplate, certificateData, 1), /with distinction, 94 of 100 points/);
assert.doesNotMatch(printed("certificate, lower mark", certificateTemplate, certificateData.replace(/"mark": \d+/, '"mark": 71'), 1), /distinction/);

printed("letter", ...example("letter"), 1);
assert.equal(times(printed("badges", ...example("badges"), 1), " as in "), 8, "badges: one flag for each name");
printed("poster", ...example("poster"), 1);
printed("menu", ...example("menu"), 1);
printed("ticket", ...example("ticket"), 1);
printed("course", ...example("course"), 4);
assert.equal(times(printed("card", ...example("card"), 1), "Kittiwake"), 2, "card: the name of the boat in the text and on its side");

// The Indian ones. The tax is split inside the state of the seller, and is one tax outside it.
const rupees = (n) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const [gstTemplate, gstData] = example("gst");
const bill = JSON.parse(gstData);
const taxable = sum(bill.items.map(({ qty, rate }) => qty * rate));
const tax = sum(bill.items.map(({ qty, rate, tax_rate }) => Math.round(qty * rate * tax_rate) / 100));
const total = Math.round(taxable + tax);
const home = printed("gst", gstTemplate, gstData, 1);
for (const amount of [taxable, tax, total]) assert.ok(home.includes(`"${rupees(amount)}"`), `gst: ${rupees(amount)}`);
assert.equal(total, 48265);
assert.match(home, /Rupees Forty Eight Thousand Two Hundred Sixty Five Only/);
assert.match(home, /"CGST".*"SGST"/s);
assert.doesNotMatch(home, /IGST/);
const away = printed("gst, another state", gstTemplate, JSON.stringify({ ...bill, supply: { state: "Kerala", state_code: "32" } }), 1);
assert.match(away, /"IGST"/);
assert.doesNotMatch(away, /CGST|SGST/);
assert.ok(away.includes(`"${rupees(total)}"`), "gst: the same total in another state");

const rent = printed("rent", ...example("rent"), 4);
assert.equal(times(rent, "Signature of the landlord"), 12, "rent: one receipt for each month");
assert.equal(times(rent, "Revenue"), JSON.parse(example("rent")[1]).receipts.filter((one) => one.paid_by === "Cash").length, "rent: a stamp only for cash");

const [salaryTemplate, salaryData] = example("salary");
const { earnings, deductions } = JSON.parse(salaryData);
const net = sum(earnings.map((one) => one.amount)) - sum(deductions.map((one) => one.amount));
assert.ok(printed("salary", salaryTemplate, salaryData, 1).includes(`"${rupees(net)}"`), "salary: the net pay");
assert.match(printed("upi", ...example("upi"), 1), /upi:\/\/pay\?pa=meenatea@example/);
printed("biodata", ...example("biodata"), 1);
for (const name of ["gst", "rent", "salary", "upi", "biodata"]) {
  const { document } = engine.fill(...example(name), files);
  assert.ok(Buffer.from(engine.pdf(document, { files })).equals(read(`demo/public/formats/${name}.pdf`)), `The sample PDF of "${name}" is old. Run: node --experimental-strip-types scripts/pictures.mjs`);
}
console.log("examples ok");
