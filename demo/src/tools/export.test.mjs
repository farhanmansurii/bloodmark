import assert from "node:assert/strict";
import { test } from "node:test";
import { blocksOf, markdown, picturePage, plainText } from "./export.ts";

const block = (x, y, w, text, size = 10, bold = false) => ({ x, y, w, h: 12, text, size, bold });

test("texts are found inside groups and placed by their boxes", () => {
  const document = { pages: [{ elements: [
    { type: "group", elements: [{ type: "text", id: "a", x: 1, y: 2, text: "Title", font: "Times-Bold", font_size: 18 }] },
    { type: "text", id: "b", x: 3, y: 4, font_size: 11, paragraphs: [{ runs: [{ text: "All ", bold: true }, { text: "bold", bold: true, size: 11 }] }] },
    { type: "rect", x: 0, y: 0, w: 9, h: 9 },
  ] }] };
  const boxes = [[{ id: "a", x: 10, y: 20, w: 100, h: 22 }, { id: "b", x: 10, y: 60, w: 200, h: 14 }]];
  assert.deepEqual(blocksOf(document, boxes), [[
    { x: 10, y: 20, w: 100, h: 22, text: "Title", size: 18, bold: true },
    { x: 10, y: 60, w: 200, h: 14, text: "All bold", size: 11, bold: true },
  ]]);
});

test("two columns read across, and a large gap makes an empty line", () => {
  const page = [
    block(300, 14, 120, "Right two"), block(48, 0, 120, "Left one"),
    block(48, 14, 120, "Left two"), block(300, 0, 120, "Right one"),
    block(48, 60, 300, "After a gap"),
  ];
  assert.equal(plainText([page]), "Left one\tRight one\nLeft two\tRight two\n\nAfter a gap");
});

test("an empty page is empty, between form feeds", () => {
  const one = [block(48, 0, 200, "Hello")];
  assert.equal(plainText([[], one, []]), "\fHello\f");
  assert.equal(markdown([one, one]), "Hello\n\n---\n\nHello");
  assert.equal(plainText([]), "");
});

test("three aligned columns become a table", () => {
  const row = (y, a, b, c) => [block(48, y, 100, a), block(200, y, 100, b), block(350, y, 100, c)];
  const page = [...row(100, "Item", "Qty", "Price"), ...row(114, "Pen | red", "2", "3"), ...row(128, "Book", "1", "9")];
  assert.equal(markdown([page]), [
    "| Item | Qty | Price |",
    "| --- | --- | --- |",
    "| Pen \\| red | 2 | 3 |",
    "| Book | 1 | 9 |",
  ].join("\n"));
});

test("large lines are headings, a short bold line stays bold, signs are escaped", () => {
  const page = [
    block(48, 0, 400, "Big *title*", 26), block(48, 20, 400, "Middle", 16),
    block(48, 40, 400, "Bold line", 10, true), block(48, 54, 400, "1. First #tag"),
    block(48, 68, 400, "Plain body"), block(48, 82, 400, "More body"),
  ];
  assert.equal(markdown([page]), "# Big \\*title\\*\n## Middle\n**Bold line**\n1\\. First \\#tag\nPlain body\nMore body");
});

test("a photo fills A4 turned like it, and a small one keeps its size at 96 dpi", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} != ${b}`);
  const big = picturePage("photo.jpg", 3000, 2000);
  assert.equal(big.size, "A4");
  assert.equal(big.landscape, true);
  const [img] = big.elements;
  assert.equal(img.src, "photo.jpg");
  near(img.w, 841.89);
  near(img.h, 561.26);
  near(img.x, 0);
  near(img.y, (595.28 - 561.26) / 2);

  const small = picturePage("small.jpg", 200, 100);
  near(small.elements[0].w, 150);
  near(small.elements[0].h, 75);
  near(small.elements[0].x, (841.89 - 150) / 2);
  near(small.elements[0].y, (595.28 - 75) / 2);

  const tall = picturePage("tall.jpg", 100, 200);
  assert.equal(tall.landscape, undefined);
  near(tall.elements[0].w, 75);
  near(tall.elements[0].h, 150);
  near(tall.elements[0].x, (595.28 - 75) / 2);
});
