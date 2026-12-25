import assert from "node:assert/strict";
import { test } from "node:test";
import { fromMarkdown, toMarkdown } from "./markdown.ts";

/** A short way to write paragraphs: `h1 (Title)`, `b (item)`, `n (step)`, and `B`, `I`, `<link>` before the words. */
const show = (blocks) =>
  blocks
    .map(({ heading, list, runs }) => {
      const kind = heading ? `h${heading} ` : list ? `${list[0]} ` : "";
      const look = (run) =>
        `${run.link ? `<${run.link}>` : ""}${run.bold ? "B" : ""}${run.italic ? "I" : ""}`;
      return kind + runs.map((run) => `${look(run)}(${run.text})`).join("");
    })
    .join(" / ");

/** Every letter with its look. On a space it cannot be seen, and spaces before a heading or an item are left out. */
const letters = ({ heading, list, runs }) => {
  const all = runs.flatMap(({ text, bold, italic, link }) =>
    [...text].map((sign) => (sign === " " ? " " : [sign, !!bold, !!italic, link].join())),
  );
  if (heading || list) while (all[0] === " ") all.shift();
  return [heading, list, all];
};

const CASES = [
  ["Hello", "(Hello)"],
  ["a **b** c", "(a )B(b)( c)"],
  ["a *b* c", "(a )I(b)( c)"],
  ["***x***", "BI(x)"],
  ["**a *b***", "B(a )BI(b)"],
  ["*a **b***", "I(a )BI(b)"],
  ["un**believ**able", "(un)B(believ)(able)"],
  ["a * b", "(a * b)"],
  ["2*3*4", "(2)I(3)(4)"],
  ["2 \\* 3", "(2 * 3)"],
  ["**open", "(**open)"],
  ["****", "(****)"],
  ["** a **", "(** a **)"],
  ["**[map](https://x.org)** now", "<https://x.org>B(map)( now)"],
  ["[map](https://x.org/a_(b))", "<https://x.org/a_(b)>(map)"],
  ["[no link] (x)", "([no link] (x))"],
  ["{{a * b}} and {{c*d}} *x*", "({{a * b}} and {{c*d}} )I(x)"],
  ["[{{items[0].name}}]({{url}})", "<{{url}}>({{items[0].name}})"],
  ["# Title\n#nohash", "h1 (Title) / (#nohash)"],
  ["- a\n* b\n+ c\n• d", "b (a) / b (b) / b (c) / b (d)"],
  ["1. x\n2) y\n\n3. May 2026", "n (x) / n (y) / () / (3. May 2026)"],
];

test("marks are read, and written back the same", () => {
  for (const [text, want] of CASES) {
    const blocks = fromMarkdown(text);
    assert.equal(show(blocks), want, text);
    assert.deepEqual(fromMarkdown(toMarkdown(blocks)).map(letters), blocks.map(letters), text);
  }
});

test("any paragraphs come back as they were", () => {
  // The same numbers in every run, so that a failure can be repeated.
  let seed = 1;
  const below = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const pick = (list) => list[below(list.length)];
  const WORDS = [
    "a",
    "boat ",
    " and ",
    "*",
    "**",
    "[x](y)",
    "\\",
    "1. ",
    "- ",
    "# ",
    " ",
    "3. May",
    "é₹",
    "(",
    "]",
    "{{x}}",
    "_u_",
    "2*3",
  ];
  const run = () => ({
    text: pick(WORDS) + pick(WORDS),
    ...(below(5) < 2 && { bold: true }),
    ...(below(5) < 2 && { italic: true }),
    ...(below(5) < 1 && { link: "https://x.org", underline: true }),
  });
  const KINDS = [
    {},
    {},
    { list: "bullet" },
    { list: "number" },
    { heading: 1 },
    { heading: 2 },
    { heading: 3 },
  ];
  const block = () => ({ ...pick(KINDS), runs: Array.from({ length: 1 + below(4) }, run) });
  for (let i = 0; i < 2000; i++) {
    const blocks = Array.from({ length: 1 + below(3) }, block);
    const text = toMarkdown(blocks);
    assert.deepEqual(fromMarkdown(text).map(letters), blocks.map(letters), text);
  }
});

test("an address keeps its end when it has a space or a bracket", () => {
  const link = (address) => toMarkdown([{ runs: [{ text: "a", link: address }] }]);
  assert.equal(link("https://x.org/a (1"), "[a](https://x.org/a%20%281)");
  assert.equal(link("https://x.org/a_(b)"), "[a](https://x.org/a_(b))");
  assert.equal(link("{{ the link }}"), "[a]({{ the link }})");
  for (const address of ["https://x.org/a (1", "https://x.org/a_(b)"]) assert.equal(fromMarkdown(link(address))[0].runs[0].link, link(address).slice(4, -1));
});
