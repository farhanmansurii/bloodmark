// node --experimental-strip-types demo/src/playground/blocks.test.mjs
import assert from "node:assert/strict";
import { formatJson } from "@bloodmark/core";
import { blockFor, heightOf, listFor, listsIn, placeOn, putElement, sheetsIn, tooLong } from "./blocks.ts";

const data = {
  ink: "#1d2126", boat: { name: "Sea Otter", days: [{ name: "Bay", km: 24.5, note: "Wind" }, { name: "Cape", km: null }, { name: "Pier", km: 18 }] },
  high: [16.2, 17, null], crew: [{ name: "Asha" }], years: [{ year: 2024, trips: 3 }, { year: 2025, trips: 9 }, { year: 2026, trips: 4 }], none: [],
};
const lists = listsIn(data);
const at = { x: 48, y: 90, w: 499 };
const block = (kind, chosen) => blockFor(kind, listFor(kind, lists, chosen), data, at);

assert.deepEqual(lists.map(({ path }) => path), ["boat.days", "high", "crew", "years"]);
// A colour is no text to read. A long text, or one with lines, is Markdown.
assert.deepEqual(block("text"), { type: "text", x: 48, y: 90, max_width: 499, font_size: 12, text: "{{boat.name}}" });
assert.equal(blockFor("text", undefined, { letter: "Dear all,\nwelcome" }, at).markdown, "{{letter}}");

// A row without a field, and a number that is empty: both print nothing, and nobody adds them up.
const table = block("table");
assert.deepEqual(table.columns, [{ key: "name", label: "Name" }, { key: "km", label: "km", width: 70, align: "right" }, { value: 'note ?? ""', label: "Note" }]);
assert.equal(table.footer, undefined);
assert.deepEqual(block("table", "years").footer, [{ label: "Total", value: "sum(trips)", bold: true }]);

assert.deepEqual([block("bar").rows, block("bar").label, block("bar").series], ["{{boat.days}}", "{{name}}", [{ value: "km" }]]);
assert.deepEqual([block("line", "high").label, block("line", "high").series], [undefined, [{ value: "item" }]]);
assert.deepEqual([block("bar", "years").label, block("bar", "years").series], ["{{year}}", [{ value: "trips" }]]);
// A list without numbers cannot be a graph, also when someone chose it.
assert.equal(block("hbar", "crew").rows, "{{boat.days}}");
assert.equal(tooLong("hbar", { path: "a", rows: Array(200).fill(1) }, { w: 499, room: 745 }), "200 rows are too many for lying bars");
assert.equal(heightOf("hbar", lists[0], data, { w: 499, room: 745 }), 54);

// Below the lowest element. The number of the page and a frame are not in the way.
const page = { margins: 40, elements: [] };
const sheets = sheetsIn([page, page]);
const size = [{ w: 595, h: 842 }];
const box = (y, h, id = "pages[0].elements[0]") => ({ id, x: 0, y, w: 100, h });
const { x, w, y, hasRoom } = placeOn(sheets, size, [[box(20, 800), box(100, 60.5), box(810, 12)]], 0);
assert.deepEqual([x, w, y, hasRoom(600), hasRoom(620)], [40, 515, 185, true, false]);
// The second page of a long table has no room, because an element of the template prints on the first one.
assert.equal(placeOn(sheets, [...size, ...size], [[box(40, 760)], [box(40, 90)]], 1).hasRoom(20), false);
assert.equal(placeOn(sheets, [...size, ...size], [[box(40, 760)], []], 1).sheet, "pages[1]");
// A line at the foot of every page ends the room. A line at its head stands above the block.
const every = placeOn(sheets, size, [[box(44, 10, "every_page.elements[0]"), box(780, 12, "every_page.elements[1]")]], 0);
assert.deepEqual([every.y, every.hasRoom(702), every.hasRoom(703)], [78, true, false]);
// One page for each entry of a list: every copy has the same free place, but not the second page of a table in it.
const many = sheetsIn([page, { type: "repeat", each: "crew", pages: [page] }]);
const copy = [box(50, 10, "pages[1].pages[0].elements[0]"), box(60, 700, "pages[1].pages[0].elements[1]")];
const on = (view) => placeOn(many, [], [[box(40, 10)], copy.slice(0, 1), copy.slice(0, 1), copy.slice(1)], view);
assert.deepEqual([0, 1, 2, 3].map((view) => `${on(view).sheet} ${on(view).hasRoom(20)}`), ["pages[0] true", "pages[1].pages[0] true", "pages[1].pages[0] true", "pages[1].pages[0] false"]);

// The text around a new element stays as it is.
const element = { type: "text", x: 1, y: 2, text: "Hi" };
const empty = formatJson({ version: 1, pages: [{ size: "A4", elements: [] }] });
const one = putElement(empty, "pages[0]", false, element);
assert.equal(one.text, `{\n  "version": 1,\n  "pages": [{ "size": "A4", "elements": [\n    { "type": "text", "x": 1, "y": 2, "text": "Hi" }\n  ] }]\n}`);
const two = putElement(one.text, "pages[0]", false, element);
assert.equal(two.path, "pages[0].elements[1]");
assert.equal(two.text, one.text.replace(" }\n  ]", ` },\n    { "type": "text", "x": 1, "y": 2, "text": "Hi" }\n  ]`));
const own = '{ "pages": [\n  {"size": "A4",   "margins": 40, "elements": [{ "type": "rect" }]}\n], "version": 1 }';
assert.equal(putElement(own, "pages[0]", false, element).text, own.replace('"rect" }', '"rect" }, { "type": "text", "x": 1, "y": 2, "text": "Hi" }'));
const deep = putElement('{ "pages": [{ "type": "if", "when": "a", "pages": [{ "elements": [] }] }] }', "pages[0].pages[0]", true, element);
assert.deepEqual([deep.path, JSON.parse(deep.text).pages[0].pages.length], ["pages[0].pages[1].elements[0]", 2]);
const next = putElement(own, "pages[0]", true, element);
assert.equal(next.path, "pages[1].elements[0]");
assert.equal(next.text, own.replace("}]}\n", `}]},\n  { "size": "A4", "margins": 40, "elements": [\n    { "type": "text", "x": 1, "y": 2, "text": "Hi" }\n  ] }\n`));
console.log("blocks: ok");
