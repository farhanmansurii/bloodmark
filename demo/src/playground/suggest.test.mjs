// node --experimental-strip-types demo/src/playground/suggest.test.mjs
import assert from "node:assert/strict";
import { choicesFor, inRepeat, loopsAt, placeholderAt } from "./suggest.ts";

const text = '"text": "Hi {{person.name}}, {{to"';
const at = (part, extra = 0) => placeholderAt(text, text.indexOf(part) + part.length + extra);
assert.deepEqual(at("{{per"), { from: 14, to: 25, closed: true, formula: "person.name" });
assert.equal(at("name}}"), null);
assert.equal(at("Hi "), null);
assert.deepEqual(at("{{to"), { from: 31, to: 33, closed: false, formula: "to" });
assert.equal(placeholderAt("{{", 2).formula, "");
assert.equal(placeholderAt("{", 1), null);

const data = { person: { name: "Ada", city: null }, lines: [{ item: "Plank", qty: 2 }], "not a name": 1 };
const names = (word, loops = []) => choicesFor(word, data, loops).map((choice) => choice.name);
assert.deepEqual(names("na"), ["person.name"]);
assert.deepEqual(names("pers"), ["person.name", "person.city"]);
assert.deepEqual(names("person.name"), []);
assert.deepEqual(names("").slice(0, 4), ["person.name", "person.city", "lines", "sum"]);
assert.deepEqual(names("", [{ each: "lines", as: "line" }]).slice(0, 4), ["line.item", "line.qty", "index", "person.name"]);
assert.deepEqual(choicesFor("line.", data, [{ each: "{{lines}}", as: "line" }]).map((c) => `${c.name} ${c.note}`), ["line.item Plank", "line.qty 2"]);

const template = { pages: [{ elements: [{ type: "group", elements: [{ type: "repeat", each: "lines", as: "line", elements: [{ type: "text" }] }] }] }] };
assert.deepEqual(loopsAt(template, "pages[0].elements[0].elements[0].elements[0]").map(({ each, as }) => [each, as]), [["lines", "line"]]);

const sheets = { pages: [{ type: "repeat", each: "chunk(lines, 8)", as: "sheet", pages: [{ elements: [{ type: "repeat", each: "sheet", as: "line", let: { twice: "{{line.qty * 2}}" }, elements: [{ type: "text" }] }] }] }] };
const inSheet = loopsAt(sheets, "pages[0].pages[0].elements[0].elements[0].text");
assert.deepEqual(names("", inSheet).slice(0, 4), ["sheet", "line.item", "line.qty", "index"]);
assert.deepEqual(inSheet[1].let, { twice: "{{line.qty * 2}}" });
assert.deepEqual(names("", [{ each: [{ n: 1 }], as: "row" }]).slice(0, 2), ["row.n", "index"]);

const graph = { pages: [{ elements: [{ type: "graph", rows: "{{lines}}", label: "", series: [{ label: "", color: "" }] }] }] };
const rows = loopsAt(graph, "pages[0].elements[0].series[0].color");
assert.deepEqual(rows, [{ each: "{{lines}}", as: "item", open: true }]);
assert.deepEqual(loopsAt(graph, "pages[0].elements[0].label"), rows);
assert.deepEqual(loopsAt(graph, "pages[0].elements[0].series[0].label"), []);
assert.deepEqual(names("", rows).slice(0, 4), ["item", "qty", "index", "person.name"]);
assert.equal(inRepeat("qty == max(lines.qty) ? 'qty' : person.qty", data, rows), "item.qty == max(lines.qty) ? 'qty' : person.qty");
assert.equal(inRepeat("item * 2", { days: [3] }, [{ each: "days", as: "item", open: true }]), "item * 2");
console.log("suggest: ok");
