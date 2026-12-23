import assert from "node:assert/strict";
import { placesIn } from "./places.ts";

const template = JSON.stringify({ pages: [{ elements: [
  { type: "text", markdown: "Dear {{to.name}},\n{{note}}" },
  { type: "repeat", each: "high", as: "top", elements: [{ type: "rect", h: "{{top - low[index]}}", y: "{{600 - top}}" }] },
  { type: "text", text: "{{max(high)}} and {{signed[1].name}}" },
  { type: "table", id: "list", w: 300, rows: "{{parts}}", columns: [{ key: "part" }, { key: "qty", width: 60 }, { label: "All", value: "qty * each", width: 60 }], footer: [{ label: "Sum", value: "sum(All)" }] },
] }] });
const data = JSON.stringify({ to: { name: "Asha" }, note: "Bring a rope.", high: [5, 9], low: [1, 2], signed: [{ name: "A" }, { name: "B" }], parts: [{ part: "Keel", qty: 1, each: 2 }, { part: "Mast", qty: 2, each: 3 }, { part: "Sail", qty: 3, each: 1 }] });

const at = "pages[0].elements";
const boxes = [
  [{ id: `${at}[0]`, x: 50, y: 40, w: 200, h: 30 }, { id: `${at}[1].elements[0]`, x: 50, y: 500, w: 9, h: 40 }, { id: `${at}[1].elements[0]`, x: 70, y: 500, w: 9, h: 70 }, { id: `${at}[2]`, x: 50, y: 100, w: 200, h: 14 }, { id: `${at}[3]`, x: 50, y: 700, w: 300, h: 60 }],
  [{ id: `${at}[3]`, x: 50, y: 40, w: 300, h: 60 }],
];
const line = (y, x = 50, w = 300) => ({ kind: 14, path: [{ kind: 1, p: [x, 800 - y] }, { kind: 2, p: [x + w, 800 - y] }] });
const word = (text, x, y, w) => ({ kind: 9, text, size: 10, x, y: 800 - y, w, path: [] });
const picture = { pages: [
  // A line under the header, two rows, and a line of something else
  { w: 600, h: 800, ops: [word("Dear Asha,", 50, 50, 60), word("Bring a rope.", 50, 64, 70), word("Mast", 54, 753, 22), line(720), line(740), line(760), line(745, 50, 100)] },
  { w: 600, h: 800, ops: [line(60), line(80)] },
] };
const places = placesIn(template, data, boxes, picture);
const seen = (path) => places.of(path).map(({ page, box: { x, y, w, h } }) => [page, x, y, w, h].map(Math.round));

assert.deepEqual(seen("parts[1].part"), [[0, 52, 740, 26, 20]], "a cell on the first page, as wide as its words");
assert.deepEqual(seen("parts[2].qty"), [[1, 230, 60, 60, 20]], "the table goes on over the next page, with its header");
assert.deepEqual(seen("parts[2]"), [[1, 50, 60, 300, 20]], "a whole row");
assert.deepEqual(seen("parts[2].each"), [[1, 290, 60, 60, 20], [1, 50, 80, 300, 20]], "a value that is only counted with leads to its result, and to the sum of all results");
assert.deepEqual(seen("high[1]"), [[0, 70, 500, 9, 70]], "its own bar, not the one text about all of them");
assert.deepEqual(seen("signed[1].name"), [[0, 50, 100, 200, 14]]);
assert.deepEqual(seen("signed[0].name"), []);
assert.deepEqual(seen("to.name"), [[0, 50, 41, 60, 12]], "only the line with the value");
assert.deepEqual(places.at({ page: 0, box: boxes[0][0] }, 60, 64).prints, ["note"]);

const total = places.at({ page: 1, box: boxes[1][0] }, 200, 95);
assert.deepEqual([total.box.y, total.box.h, total.prints, total.uses], [80, 20, [], ["parts[].qty", "parts[].each"]], "a line of the footer");
assert.deepEqual(places.of("parts").map(({ box }) => box), [boxes[0].at(-1), boxes[1][0]], "the list is the whole table");
assert.equal(places.whole(total.spot).box, boxes[1][0]);
assert.deepEqual(places.find(total.spot), total);

assert.equal(places.every(true).length, 2 + 2 + 1 + 3 * 3 + 1, "two lines, two bars, one text, nine cells, and the footer on the last page");
assert.equal(places.every(false).length, 6);

// Somebody took a row out of the data, and the pages are still the old ones.
const older = placesIn(template, data.replace('{"part":"Keel","qty":1,"each":2},', ""), boxes, { pages: [picture.pages[0], { w: 600, h: 800, ops: [line(60), line(80), line(90)] }] });
assert.equal(older.of("parts[1].part").every(({ spot }) => spot.column === undefined), true, "rows that do not fit are never guessed");

// A letter: its lines wrap and have marks, and the words around it stand in the template.
const letter = JSON.stringify({ pages: [{ elements: [{ type: "text", markdown: "Dear {{to}},\n\n{{letter}}\n\nYours sincerely," }] }] });
const written = JSON.stringify({ to: "José", letter: "Your boat has **a place** with us.\n- Bring [a rope](https://example.com/rope)." });
const lines = [["Dear José,", 50], ["Your boat has ", 80], ["a place", 80, 120], ["with us.", 95], ["•", 110], ["Bring ", 110, 62], ["a rope", 110, 92], [".", 110, 122], ["Yours sincerely,", 140]];
const sheet = [{ id: `${at}[0]`, x: 50, y: 40, w: 300, h: 110 }];
const post = placesIn(letter, written, [sheet], { pages: [{ w: 600, h: 800, ops: lines.map(([text, y, x = 50]) => word(text, x, y, text.length * 5)) }] });
const on = (x, y) => post.at({ page: 0, box: sheet[0] }, x, y);
assert.deepEqual([on(60, 48), on(130, 78), on(300, 92), on(52, 108), on(60, 138)].map(({ prints }) => prints), [["to"], ["letter"], ["letter"], ["letter"], []]);
assert.deepEqual(post.of("letter").map(({ box }) => [box.x, box.y, box.w, box.y + box.h]), [[50, 70.5, 105, 112.5]]);
assert.deepEqual(post.find(on(60, 138).spot), on(60, 138));

// A graph with two bars for each month. February has nothing to print, so it has no shape.
const graph = JSON.stringify({ pages: [{ elements: [{ type: "graph", rows: "{{months}}", label: "{{name}}", series: [{ value: "last" }, { value: "now" }] }] }] });
const months = JSON.stringify({ months: [{ name: "Jan", last: 1, now: 2 }, { name: "", last: null, now: null }, { name: "Mar", last: 3, now: 4 }] });
const month = (row, x) => [[".0", x, 60, 10, 30], [".1", x + 12, 50, 10, 40], [".2", x + 5, 100, 12, 8], ["", x, 50, 22, 58]].map(([id, x, y, w, h]) => ({ id: `${at}[0][${row}]${id}`, x, y, w, h }));
const drawn = [...month(0, 39), ...month(2, 239), { id: `${at}[0].2`, x: 0, y: 90, w: 300, h: 0 }, { id: `${at}[0]`, x: 0, y: 20, w: 300, h: 88 }];
const bars = placesIn(graph, months, [drawn], { pages: [{ w: 600, h: 800, ops: [word("4", 252, 58, 6)] }] });
const first = (x, y) => bars.at({ page: 0, box: drawn.at(-1) }, x, y).prints[0];
assert.deepEqual([first(244, 80), first(256, 80), first(250, 104), first(140, 80), first(250, 25)], ["months[2].last", "months[2].now", "months[2].name", "months[1].last", undefined]);
assert.deepEqual(bars.of("months[2].now").map(({ box }) => [box.x, box.y, box.w, box.h]), [[239, 50, 22, 58]], "the bar, not the number on it");
assert.deepEqual(bars.of("months").map(({ spot }) => spot.row), [undefined], "the list is the whole graph");

// One field of every row in a formula, and the names of two series above their lines
const year = JSON.stringify({ pages: [{ elements: [{ type: "text", text: "{{sum(months.now)}} trips" }, { ...JSON.parse(graph).pages[0].elements[0], series: [{ value: "last", label: "{{year - 1}}" }, { value: "now / sum(months.now)", label: "{{year}}" }] }] }] });
const names = placesIn(year, JSON.stringify({ year: 2026, ...JSON.parse(months) }), [[{ id: `${at}[0]`, x: 0, y: 0, w: 80, h: 12 }, ...drawn.map((box) => ({ ...box, id: box.id.replace(`${at}[0]`, `${at}[1]`) }))]], { pages: [{ w: 600, h: 800, ops: [word("6 trips", 0, 10, 40), word("2025", 10, 30, 20), word("2026", 60, 30, 20)] }] });
const [sum, chart] = [names.all(`${at}[0]`)[0], names.all(`${at}[1]`)[0]];
assert.deepEqual([sum.prints, sum.uses], [[], ["months[].now"]], "a sum prints no field, and it is made from every row");
assert.deepEqual(names.of("year").map(({ box }) => [box.x, box.w]), [[60, 20]], "the name of the series, not the whole graph");
assert.deepEqual([names.at(chart, 62, 27).prints, names.at(chart, 200, 27).prints], [["year"], []]);
assert.deepEqual(names.of("months[2].now").map(({ uses }) => uses), [["months[].now"], ["months[2].now"]], "the sum is made from every row, and a share belongs to its own row");

// A page for each crew of two, a line on every page, and names that stand for a value. In a `repeat` the boxes know their turn.
const trip = JSON.stringify({ let: { club: "{{group.name}}", ink: "{{group.ink}}" }, every_page: { elements: [{ type: "text", text: "{{club}}, page {{page}}" }] }, pages: [
  { elements: [{ type: "stack", fill: "{{ink}}", elements: [{ type: "text", markdown: "{{story}}\n\n{{club}}" }] }] },
  { type: "repeat", each: "chunk(people, crew)", as: "sheet", let: { nr: "{{index}}", first: "{{sheet[0].name}}" }, pages: [{ elements: [
    { type: "text", text: "{{first}}, {{len(sheet)}} people, {{harbours[nr]}}" },
    { type: "repeat", each: "sheet", as: "who", elements: [{ type: "text", text: "{{who.name}}", color: "{{who.role == 'cook' ? 'red' : 'blue'}}" }, { type: "text", text: "{{who.role}}" }] },
  ] }] },
  { type: "if", when: "group", pages: [{ elements: [{ type: "repeat", each: "[from, to]", as: "stop", elements: [{ type: "text", text: "{{stop.place}}" }] }] }] },
] });
const crew = JSON.stringify({ group: { name: "Harbour", ink: "red" }, crew: 2, harbours: ["Kiel", "Riga"], story: "We left at six and came home late.", people: [{ name: "Asha", role: "cook" }, { name: "Noor", role: "mate" }, { name: "Zoë", role: "cook" }], from: { place: "Pier 4" }, to: { place: "Island" } });
const box = (id, y, turn) => ({ id, x: 0, y, w: 200, h: 30, turn });
const [foot, sheetOf, stop] = ["every_page.elements[0]", "pages[1].pages[0].elements", "pages[2].pages[0].elements[0].elements[0]"];
const person = (row, turn) => [0, 1].map((nth) => box(`${sheetOf}[1].elements[${nth}]`, 100 + row * 100 + nth * 50, turn));
const paper = [
  [box(`${at}[0]`, 0), box(`${at}[0].elements[0]`, 10), box(foot, 700)],
  [box(`${at}[0].elements[0]`, 10), box(foot, 700)],
  [box(`${sheetOf}[0]`, 0, [0]), ...person(0, [0, 0]), ...person(1, [0, 1])],
  [box(`${sheetOf}[0]`, 0, [1]), ...person(0, [1, 0])],
  [box(stop, 0, [0]), box(stop, 50, [1])],
];
const told = [[word("We left at six and", 0, 20, 90)], [word("came home late.", 0, 20, 80), word("Harbour", 0, 35, 40)], [], [], []];
const crews = placesIn(trip, crew, paper, { pages: told.map((ops) => ({ w: 600, h: 800, ops })) });
const spots = (path) => crews.of(path).map(({ page, spot, box }) => [page, spot.id, Math.round(box.y)]);
assert.deepEqual(spots("story"), [[0, `${at}[0].elements[0]`, 11], [1, `${at}[0].elements[0]`, 11]], "a text on two pages, and on each one the lines of the value");
assert.deepEqual(spots("group.name"), [[1, `${at}[0].elements[0]`, 26], [0, foot, 700], [1, foot, 700]], "a name of `let` leads to its field, on every page");
assert.deepEqual(spots("group.ink"), [[0, `${at}[0]`, 0]], "the box of a stack");
assert.deepEqual(spots("people[2].role"), [[3, `${sheetOf}[1].elements[1]`, 150]], "the words, and not the colour");
assert.deepEqual(spots("people[1].name"), [[2, `${sheetOf}[1].elements[0]`, 200]]);
assert.deepEqual(spots("people[2].name"), [[3, `${sheetOf}[0]`, 0], [3, `${sheetOf}[1].elements[0]`, 100]], "the first one of the second page");
assert.deepEqual([spots("harbours[1]"), spots("to.place")], [[[3, `${sheetOf}[0]`, 0]], [[4, stop, 50]]]);
assert.deepEqual(crews.all(`${sheetOf}[0]`)[1].uses, ["people[2]"], "a page counts only its own part of the list");
console.log("places ok");
