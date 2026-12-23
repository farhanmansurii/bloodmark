import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { check, fill, renderPdf } from "./src/index.ts";

const folder = mkdtempSync(join(tmpdir(), "bloodmark-test-"));
after(() => rmSync(folder, { recursive: true }));
process.env.TMPDIR = join(folder, "tmp");
mkdirSync(process.env.TMPDIR);

const problem = { level: "error", code: "bad_json", in: "template", path: "", message: "No." };
const fake = join(folder, "fake.mjs");
writeFileSync(
  fake,
  `#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
const [command, template, , data, ...rest] = process.argv.slice(2);
const [given, values] = [template, data].map((file) => readFileSync(file, "utf8"));
const ok = given !== "broken";
if (command === "fill") console.log(JSON.stringify({ kind: "document", given, values }));
else console.log(JSON.stringify({ ok, problems: ok ? [] : [${JSON.stringify(problem)}] }));
if (command === "render" && ok) writeFileSync(rest[1], rest.slice(2).join());
if (given.includes("disk full")) console.error("The file cannot be written.");
process.exitCode = ok && !given.includes("disk full") ? 0 : 1;
`,
  { mode: 0o755 },
);
process.env.BLOODMARK_BIN = fake;

test("gives the program both files and returns what it answers", async () => {
  assert.deepEqual(await check(" {}"), { ok: true, problems: [] });
  assert.deepEqual(await fill(' {"a": 1}', { b: 2 }), {
    ok: true,
    document: { kind: "document", given: ' {"a": 1}', values: '{"b":2}' },
    problems: [],
  });
  const options = async (...args) => String((await renderPdf(...args)).pdf);
  assert.equal(await options({}), "--json");
  assert.equal(await options({}, {}, { embedSource: true }), "--embed-source,--json");
});

test("returns the problems of the files, and throws when something else goes wrong", async () => {
  for (const work of [check, fill, renderPdf]) {
    assert.deepEqual(await work("broken"), { ok: false, problems: [problem] });
  }
  await assert.rejects(renderPdf({ title: "disk full" }), /The file cannot be written/);
  process.env.BLOODMARK_BIN = "/nowhere";
  await assert.rejects(check({}), {
    message: 'BLOODMARK_BIN is "/nowhere", but there is no such file.',
  });
});

test("leaves no files behind", () => {
  assert.deepEqual(readdirSync(process.env.TMPDIR), []);
});
