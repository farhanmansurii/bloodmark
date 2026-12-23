import assert from "node:assert/strict";
import { names, namesIn } from "./links.ts";

assert.deepEqual(namesIn("lines[2].rate * tax.rate - len(boat.name)"), [["lines", "[2].rate"], ["tax", ".rate"], ["boat", ".name"]]);
assert.deepEqual(namesIn(`["Jan", "it's in"][index] == true ? 'a.b' : notes`), [["index", ""], ["notes", ""]], "words in quotes are no names");
assert.deepEqual(names("day.km + index + lines[2].rate", { day: "days[]", index: "" }), ["days[].km", "lines[].rate"]);
console.log("links ok");
