import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readInline, readMarkdown } from "./markdown.ts";

const [list, table] = readMarkdown("1. Check\n   ```sh\n   a | b\n   ```\n   then\n2. Look\n\n| a | b |\n|---|---|\n| `x || y` | z |");
assert.deepEqual(list.items[0].map((b) => b.kind), ["text", "code", "text"]);
assert.equal(list.items[0][1].text, "a | b");
assert.equal(list.items.length, 2);
assert.deepEqual(table.rows, [["`x || y`", "z"]]);
assert.deepEqual(readInline("a `b` **c** [d](e)").map((p) => p.kind), ["text", "code", "text", "strong", "text", "link"]);

// Every document on the docs page is read completely: no leftover marks in the text.
for (const file of ["docs/agent-guide.md", "docs/sdk.md", "FORMAT.md"]) {
  const text = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const flat = (blocks) => blocks.flatMap((b) => (b.kind === "list" ? b.items.flatMap(flat) : [b]));
  const blocks = flat(readMarkdown(text));
  assert.equal(blocks.filter((b) => b.kind === "code").length, [...text.matchAll(/^ *```/gm)].length / 2, `${file}: code blocks`);
  for (const b of blocks) if (b.kind === "text") assert.doesNotMatch(b.text, /^\||```|^#|^- /, `${file}: ${b.text}`);
}
console.log("markdown ok");
