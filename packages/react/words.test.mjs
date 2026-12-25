import assert from "node:assert/strict";
import { applyStyle, plainText } from "@bloodmark/editor";
import { heightOf, layOut, paragraphsOf, partsOf, patchOf, retype, wordAt } from "./words.ts";

const plain = { type: "text", text: "First line\nSecond" };
const lines = paragraphsOf(plain);
assert.deepEqual(patchOf(plain, retype(lines, "First line\nA Second", 13)), { text: "First line\nA Second" }, "the start of a line stays the start of a line");
assert.deepEqual(patchOf(plain, retype(lines, "First lineSecond", 10)), { text: "First lineSecond" });
assert.deepEqual(patchOf(plain, retype(lines, "", 0)), { text: "" });

const list = [{ list: "bullet", runs: [{ text: "One " }, { type: "mention", kind: "person", id: "p1", label: "Mira" }] }, { align: "right", runs: [{ text: "End", bold: true }] }];
const more = retype(list, "One Mira\nTwo\nEnd", 12);
assert.equal(plainText(more), "One Mira\nTwo\nEnd");
assert.deepEqual(more.map((one) => one.list), ["bullet", "bullet", undefined], "a new line in a list is in the list");
assert.equal(more[2].align, "right");
assert.equal(more[0].runs[1].id, "p1");
assert.equal(plainText(retype(list, "One Mir\nEnd", 7)), "One \nEnd", "a mention goes as a whole");
assert.equal(plainText(retype(list, "One Mira \nEnd", 9)), "One Mira \nEnd", "a letter behind a mention does not belong to it");
assert.deepEqual(retype(list, "One Mira\nEnds", 13)[1].runs, [{ text: "Ends", bold: true }]);

// Without the caret nobody can tell which of two equal letters is the new one.
const half = [{ runs: [{ text: "aa", bold: true }, { text: "ab" }] }];
assert.deepEqual(retype(half, "aaaab", 1)[0].runs.map((run) => run.text), ["aaa", "ab"]);
assert.deepEqual(retype(half, "aax", 3)[0].runs[1], { text: "x" }, "new letters look like the ones that they replace");

const emptied = retype(retype(list, "One Mira\n", 9), "One Mira\nNew", 12);
assert.deepEqual(emptied[1].runs, [{ text: "New", bold: true }], "a line that lost its words keeps their look");
assert.deepEqual(retype(emptied, "One Mira\nNew\nx", 14)[2].runs, [{ text: "x", bold: true }], "the next line goes on in the same look");

const linked = [{ runs: [{ text: "See " }, { text: "this", link: "https://example.org", underline: true }] }];
assert.equal(retype(linked, "See thiss", 9)[0].runs[2].link, undefined, "letters behind a link do not belong to it");
assert.equal(retype(linked, "See thhis", 7)[0].runs[1].text, "thhis");

// The bold Helvetica is a font of its own. In the hands of people it is Helvetica with bold words.
const title = { type: "text", text: "Big title", font: "Helvetica-Bold" };
assert.deepEqual(paragraphsOf(title), [{ runs: [{ text: "Big title", bold: true }] }]);
assert.deepEqual(patchOf(title, retype(paragraphsOf(title), "Big titles", 10)), { text: "Big titles" });
const part = applyStyle(paragraphsOf(title), 0, 3, { bold: undefined });
assert.equal(patchOf(title, part).font, "Helvetica");
assert.deepEqual(patchOf(title, part).paragraphs[0].runs.map((run) => [run.text, Boolean(run.bold)]), [["Big", false], [" title", true]]);
assert.equal(patchOf({ type: "text", text: "Big" }, [{ runs: [{ text: "Big", bold: true }] }]).font, "Helvetica-Bold");
assert.equal(patchOf({ type: "text", text: "Big", font: "Inter" }, [{ runs: [{ text: "Big", bold: true }] }]).font, undefined);

const filled = paragraphsOf({ type: "text", paragraphs: [{ align: "right", runs: [{ text: "Street 1\nTown", font_size: 9 }] }, { list: "bullet", runs: [{ text: "a\nb" }] }] });
assert.deepEqual(filled.map((one) => [one.align, plainText([one]), one.runs[0].size]), [["right", "Street 1", 9], ["right", "Town", 9], [undefined, "a\nb", undefined]]);

// What the engine prints for all words stands on the text, and what differs stands in the runs.
const marked = { type: "text", text: "All gone", strike: true, highlight: "#fff3a3" };
assert.deepEqual(paragraphsOf(marked), [{ runs: [{ text: "All gone", strike: true, highlight: "#fff3a3" }] }]);
const kept = patchOf(marked, applyStyle(paragraphsOf(marked), 0, 4, { strike: undefined }));
assert.equal(JSON.stringify([kept.strike, "highlight" in kept, kept.paragraphs[0].runs]), '[null,false,[{"text":"All "},{"text":"gone","strike":true}]]');
assert.deepEqual(patchOf({ type: "text", text: "Big" }, [{ runs: [{ text: "Big", size: 20, color: "#ff0000" }] }]), { font_size: 20, color: "#ff0000" });

// Three lines with a large word in the second one, then an empty point, then a raised letter.
const long = { type: "text", font_size: 10, max_width: 100, paragraphs: [
  { runs: [{ text: "One two " }, { text: "big", size: 20 }, { text: " word more" }] },
  { list: "bullet", runs: [{ text: "" }] },
  { align: "right", runs: [{ text: "m" }, { text: "2", position: "super" }] },
] };
const laid = layOut(long, paragraphsOf(long), [
  { x: 0, low: 7.18, letters: 6 }, { x: 0, low: 26.36, letters: 3 }, { x: 33, low: 26.36, letters: 4 }, { x: 0, low: 43.18, letters: 4 },
  { x: 0, low: 55.18, letters: 1 }, { x: 88, low: 67.18, letters: 1 }, { x: 96, low: 63.68, letters: 1 },
]);
assert.deepEqual(laid.map((rows) => rows.map(({ from, to, x, high }) => [from, to, x, high])), [[[0, 8, 0, 12], [8, 17, 0, 24], [17, 21, 0, 12]], [[0, 0, 12, 12]], [[0, 2, 88, 12]]]);
assert.deepEqual([laid[0][1].top, laid[1][0].low, laid[2][0].low, heightOf(laid)], [12, 55.18, 67.18, 72]);
assert.deepEqual(partsOf(paragraphsOf(long)[0], laid[0]).map((parts) => parts.map(({ text, ends }) => (ends ? `${text}|` : text))), [["One two", " |"], ["big", " word", " |"], ["more"]]);

assert.deepEqual(wordAt("Total (1,250.00), paid", 9), [7, 15]);
assert.deepEqual(wordAt("a  b", 2), [2, 2]);
console.log("words ok");

const five = Array.from({ length: 5 }, (_, i) => ({ runs: [{ text: `Line ${i}` }] }));
const typed = retype(five, "Line 0\nLine 1\nLine x2\nLine 3\nLine 4", 20);
assert.deepEqual(typed.map((one, i) => one === five[i]), [true, true, false, true, true], "typing in one line leaves the others as they are, so only that line is drawn");
