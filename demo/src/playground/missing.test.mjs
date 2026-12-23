// node --experimental-strip-types demo/src/playground/missing.test.mjs
import assert from "node:assert/strict";
import { blankEntry, missingFields, richPaths, unitsOf, withFields } from "./missing.ts";

const template = JSON.stringify({ pages: [{ elements: [
  { type: "text", text: "{{person.name}} {{person.phone ?? \"\"}} {{inr(tables.items.Total)}}" },
  { type: "if", when: "person.badge ?? false", elements: [{ type: "text", text: "Badge {{person.badge}}" }] },
  { type: "text", text: "{{inr(advance)}} {{person.city + \" - \" + person.pin}}" },
  { type: "repeat", each: "notes", as: "note", elements: [{ type: "text", text: "{{note}} {{['a','b'][index]}}" }] },
  { type: "repeat", each: "{{hours}}", as: "k", elements: [{ type: "rect", h: "{{k / 7}}" }] },
  { type: "table", id: "items", rows: "{{lines}}",
    columns: [{ key: "item", label: "Item" }, { key: "code", align: "right" }, { key: "qty", label: "Qty" }, { key: "rate", format: "inr" }, { key: "amount", label: "Amount", value: "Qty * rate * factor" }],
    footer: [{ label: "Subtotal", value: "sum(Amount)" }, { label: "Tax {{tax.rate}}%", value: "Subtotal * tax.rate / 100" }, { label: "Total", value: "Subtotal + Tax" }] },
] }] });
const paths = (data) => missingFields(template, data).map((field) => field.path);

const added = withFields({}, missingFields(template, {}));
assert.deepEqual(added, {
  person: { name: "", city: "", pin: "" }, advance: 0, notes: [""], hours: [0], tax: { rate: 0 },
  lines: [{ item: "", code: "", qty: 0, rate: 0, factor: 0 }],
});
assert.deepEqual(paths(added), []);

const { lines: _, ...rest } = added;
const data = { ...rest, factor: 1, lines: [{ item: "Plank", code: "", qty: 1, rate: 2 }, { item: "Cable", code: "", qty: 1 }] };
assert.deepEqual(paths(data), ["lines[].rate"]);
assert.deepEqual(withFields(data, missingFields(template, data)).lines[1], { item: "Cable", code: "", qty: 1, rate: 0 });
assert.deepEqual(paths({ ...data, lines: [] }), []);
assert.deepEqual(paths({ ...data, person: "Ada", lines: [] }), []);
assert.deepEqual(missingFields("{ half", {}), []);
const look = JSON.stringify({ every_page: { elements: [{ type: "text", text: "{{boat}}" }] }, pages: [{ elements: [{ type: "table", rows: "{{trips}}", columns: [
  { key: "km", label: "Way", color: "{{Way > far ? 'red' : 'black'}}" }, { label: "Hours", value: "km / speed ?? 0", bold: "{{Hours > 4}}" }, { label: "Note", value: "{{note ?? \"\"}}" },
] }] }] });
assert.deepEqual(withFields({}, missingFields(look, {})), { boat: "", trips: [{ km: 0, far: 0 }] });

const own = JSON.stringify({
  let: { full: "{{first}} {{last}}", big: "{{full}}!" }, every_page: { elements: [{ type: "text", text: "Page {{page}} of {{pages}}, {{big}}" }] },
  pages: [
    { type: "repeat", each: "chunk(people, 8)", as: "sheet", pages: [{ elements: [{ type: "repeat", each: "sheet", as: "person", let: { size: "{{90 / person.width}}" }, elements: [{ type: "text", text: "{{person.name}} {{size}}" }] }] }] },
    { type: "if", when: "len(notes) > 0", pages: [{ elements: [{ type: "repeat", each: [{ n: 1 }], as: "row", elements: [{ type: "text", text: "{{row.n}} {{notes}}" }] }] }] },
  ],
});
assert.deepEqual(withFields({}, missingFields(own, {})), { first: "", last: "", people: [{ width: 0, name: "" }], notes: "" });
assert.deepEqual(blankEntry(own, "people"), { width: 0, name: "" });

const money = { before: "₹", grouping: "en-IN" };
assert.deepEqual(unitsOf(JSON.stringify({ pages: [{ elements: [
  { type: "text", text: "EUR {{total}} for {{number(sum(hours), 0)}} h, {{share * 2}}%, {{days}} days" },
  { type: "table", rows: "{{lines}}", columns: [{ key: "qty" }, { key: "rate", format: "inr" }, { label: "Amount", value: "qty * rate", format: "inr" }], footer: [{ label: "Levy {{tax.levy}}%", value: "Amount * tax.levy / 100", format: "inr" }, { label: "Discount", value: "0 - discount", format: "inr" }] },
] }] })), {
  total: { before: "EUR", after: undefined, grouping: undefined }, hours: { before: undefined, after: "h", grouping: "en-US" }, days: { before: undefined, after: "days", grouping: undefined },
  "tax.levy": { before: undefined, after: "%", grouping: undefined }, "lines[].rate": money, discount: money,
});

const graph = JSON.stringify({ pages: [{ elements: [
  { type: "text", text: "{{sum(months.trips)}} trips" },
  { type: "graph", rows: "{{months}}", label: "{{name}} {{index + 1}}", series: [{ label: "{{year}}", value: "trips * price", format: "inr", color: "{{trips == max(months.trips) ? '#fff' : accent}}" }, { value: "price", format: "inr" }] },
  { type: "graph", kind: "line", rows: "{{tides}}", series: [{ value: "item" }] },
  { type: "graph", rows: [{ n: 1 }], label: "{{n}}", series: [{ value: "n" }] },
] }] });
assert.deepEqual(withFields({}, missingFields(graph, {})), { months: [{ name: "", trips: 0, price: 0, accent: 0 }], year: "", tides: [0] });
assert.deepEqual(unitsOf(graph), { "months[].price": money });
assert.deepEqual(missingFields(graph, { year: "2026", accent: "#eee", months: [{ name: "May", trips: 4, price: 2 }], tides: [] }), []);

const rich = (markdown) => [...richPaths(JSON.stringify({ pages: [{ elements: [{ type: "text", markdown }, { type: "repeat", each: "{{plan.parts}}", as: "part", elements: [{ type: "text", markdown: "## {{part.name}}\n {{part.words ?? \"\"}} " }] }] }] }))];
assert.deepEqual(rich("Dear {{to.name}},\n\n{{letter}}\n\n- {{first}}\n{{a}} {{b}}\n{{a + b}}"), ["letter", "plan.parts[].words"]);
assert.deepEqual([...richPaths("{ half")], ["letter", "plan.parts[].words"]);
console.log("missing: ok");
