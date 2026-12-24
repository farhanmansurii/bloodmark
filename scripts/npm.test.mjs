/** The npm package as people get it: packed, unpacked in another folder, and called from there. */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "bloodmark-npm-"));
execFileSync("npm", ["pack", "--silent", "--pack-destination", folder], { cwd: join(root, "npm") });
const { version } = JSON.parse(readFileSync(join(root, "npm/package.json"), "utf8"));
execFileSync("tar", ["-xzf", `bloodmark-${version}.tgz`], { cwd: folder });
const own = join(folder, "package");
const run = (...args) => spawnSync(process.execPath, [join(own, "cli.mjs"), ...args], { encoding: "utf8", cwd: folder });
const example = (name) => join(root, "examples", name);

test("renders an example with the font next to the template", () => {
  const { status, stderr } = run("render", example("poster.template.json"), "--data", example("poster.data.json"), "-o", "poster.pdf", "--strict", "--embed-source");
  assert.deepEqual([status, stderr], [0, ""]);
  assert.equal(readFileSync(join(folder, "poster.pdf")).subarray(0, 5).toString(), "%PDF-");
  assert.equal(JSON.parse(run("pdf2json", "poster.pdf").stdout).pages.length, 1);
});

test("the example in its README works, and a typing mistake makes no PDF", () => {
  const [template, data] = readFileSync(join(own, "README.md"), "utf8").split("```json\n").slice(1).map((part) => part.split("\n```")[0]);
  writeFileSync(join(folder, "invoice.json"), template);
  writeFileSync(join(folder, "data.json"), data);
  assert.equal(run("check", "invoice.json", "--data", "data.json").stdout, "invoice.json is good: 1 page.\n");
  writeFileSync(join(folder, "wrong.json"), template.replace("total", "totl"));
  const { status, stderr } = run("render", "wrong.json", "--data", "data.json", "-o", "wrong.pdf");
  assert.equal(status, 1);
  assert.match(stderr, /^wrong\.json:\d+:\d+  error  The data has no "totl"\. Did you mean "total"\?/);
  assert.equal(existsSync(join(folder, "wrong.pdf")), false);
  assert.equal(run("draw").status, 2);
});

test("loads its engine in Node without a source", async () => {
  const { loadEngine } = await import(pathToFileURL(join(own, "node.mjs")).href);
  const engine = await loadEngine();
  assert.equal(engine.check({ version: 1, kind: "template", pages: [{ size: "A4", elements: [] }] }).ok, true);
});
