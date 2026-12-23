// node --experimental-strip-types demo/src/playground/rich.test.mjs
import assert from "node:assert/strict";
import { letterUnder } from "./rich.ts";

const words = "Call Ada before noon.\nthe boat\nthe rope";
const piece = (text, x, y) => ({ text, box: { x, y, w: text.length * 10, h: 12 } });
const page = [piece("Dear Ada,", 0, 0), piece("Call ", 0, 20), piece("Ada", 50, 20), piece(" before", 80, 20), piece("noon.", 0, 40), piece("•", 0, 60), piece("the boat", 20, 60), piece("•", 0, 80), piece("the rope", 20, 80), piece("Yours,", 0, 100)];
const at = (x, y) => { const letter = letterUnder(words, page, x, y); return `${words.slice(0, letter)}|${words.slice(letter)}`.split("\n").find((line) => line.includes("|")); };

assert.equal(at(61, 25), "Call A|da before noon.");
assert.equal(at(104, 25), "Call Ada b|efore noon.");
assert.equal(at(20, 45), "Call Ada before no|on.");
assert.equal(at(300, 45), "Call Ada before noon.|");
assert.equal(at(2, 65), "|the boat");
assert.equal(at(61, 85), "the |rope");
assert.equal(letterUnder("Nothing of it", page, 61, 25), null);
console.log("rich: ok");
