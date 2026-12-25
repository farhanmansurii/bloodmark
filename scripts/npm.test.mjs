/** The npm package as people get it: packed, unpacked in another folder, and called from there. */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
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

test("makes one PDF for each line of a spreadsheet, as in the README", () => {
  writeFileSync(join(folder, "customers.csv"), readFileSync(join(own, "README.md"), "utf8").split("```csv\n")[1].split("```")[0]);
  const each = (...more) => run("each", "invoice.json", "customers.csv", "--data", "data.json", ...more);
  assert.match(each().stdout, /All 2 lines are good/);
  assert.equal(each("-o", "bills").status, 0);
  assert.deepEqual(readdirSync(join(folder, "bills")), ["01 Zoë Berg.pdf", "02 Ada Holm.pdf"]);
  each("-o", "bills.pdf", "--strict");
  assert.equal(run("pages", "bills.pdf", "--pick", "2", "-o", "second.pdf").status, 0);
  // One wrong line stops all of them, and so does a column that nobody placed.
  writeFileSync(join(folder, "customers.csv"), "Name,Sum\nZoë,5\nआशा,x\n");
  assert.match(each("-o", "none").stderr, /One column has no place[\s\S]*--match "Sum=place"/);
  const { status, stderr } = each("-o", "none", "--match", "Sum=total");
  assert.equal(status, 1);
  assert.match(stderr, /line 3, Sum: "x" is not a clear number/);
  assert.match(each("-o", "none", "--match", "Sum=").stderr, /line 3: The font "Helvetica" has no "आ"/);
  assert.equal(existsSync(join(folder, "none")), false);
});

test("prints a web page, as in the README, and names what does not print", () => {
  const page = readFileSync(join(own, "README.md"), "utf8").split("```html\n<style>")[1].split("```")[0];
  writeFileSync(join(folder, "hello.html"), `<style>${page}`);
  const good = run("html", "hello.html", "-o", "hello.pdf", "--strict");
  assert.equal(good.stderr, "");
  assert.match(good.stdout, /wrote hello\.pdf {2}pages=1/);
  // Data fills the page, and the template that it makes is one for the other commands.
  writeFileSync(join(folder, "letter.html"), `<p>Dear {{name}}</p>\n<p style="float:left">x</p>`);
  writeFileSync(join(folder, "letter.json"), `{"name":"Zoë"}`);
  const letter = run("html", "letter.html", "--data", "letter.json", "-o", "letter.pdf", "--template", "letter.template.json");
  assert.match(letter.stderr, /letter\.html:2 {2}warning {2}"float" has no effect/);
  assert.equal(run("check", "letter.template.json", "--data", "letter.json").status, 0);
  assert.equal(run("html", "letter.html", "--data", "letter.json", "-o", "strict.pdf", "--strict").status, 1);
  assert.equal(existsSync(join(folder, "strict.pdf")), false);
  assert.equal(run("html", "letter.html").status, 2);
  assert.equal(run("html", "gone.html", "-o", "x.pdf").status, 1);
});

test("loads its engine in Node without a source", async () => {
  const { loadEngine } = await import(pathToFileURL(join(own, "node.mjs")).href);
  const engine = await loadEngine();
  assert.equal(engine.check({ version: 1, kind: "template", pages: [{ size: "A4", elements: [] }] }).ok, true);
});

test("has the text box with its types, and a server can import it", async () => {
  const { BloodmarkText, setEngine } = await import(pathToFileURL(join(own, "dist/text.js")).href);
  assert.deepEqual([typeof BloodmarkText, typeof setEngine], ["function", "function"]);
  const types = readFileSync(join(own, "dist/types/text/index.d.ts"), "utf8");
  assert.match(types, /toPdf\(options\?: PdfOptions\)/);
  writeFileSync(join(folder, "use.ts"), `import { loadEngine } from "bloodmark"; import { type BloodmarkText } from "bloodmark/text";\nexport const make = async (box: BloodmarkText): Promise<Uint8Array> => box.toPdf({ name: "a" });\ndocument.querySelector("bloodmark-text")!.value = "a"; void loadEngine;\n`);
  mkdirSync(join(folder, "node_modules"));
  symlinkSync(own, join(folder, "node_modules/bloodmark"));
  const { status, stdout } = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "--strict", "--module", "esnext", "--moduleResolution", "bundler", "--target", "es2023", "use.ts"], { encoding: "utf8", cwd: folder });
  assert.deepEqual([status, stdout], [0, ""]);
});

/** A PDF of somebody else: nobody told Bloodmark what is in it. */
test("splits and joins PDFs, and says which page is wrong", () => {
  run("render", example("invoice.json"), "-o", "one.pdf");
  run("render", example("parts.template.json"), "--data", example("parts.data.json"), "-o", "many.pdf");
  assert.equal(run("pages", "many.pdf", "one.pdf", "--pick", "4,1-2", "-o", "new.pdf").stdout, "wrote new.pdf  pages=3\n");
  assert.match(run("pages", "one.pdf", "--pick", "2", "-o", "x.pdf").stderr, /does not name pages from 1 to 1/);
  assert.equal(run("import", "one.pdf", "-o", "one.json").status, 0);
  assert.equal(run("check", "one.json", "--strict").status, 0);
  assert.match(run("import", "data.json", "-o", "x.json").stderr, /data\.json: This file is not a PDF/);
  assert.match(run("guide").stdout, /^# Bloodmark/);
});

test("an AI agent makes a new PDF from an old one", () => {
  const file = (name) => join(folder, name), send = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params });
  const call = (id, name, args) => send(id, "tools/call", { name, arguments: args });
  const talk = (...lines) => spawnSync(process.execPath, [join(own, "cli.mjs"), "mcp"], { encoding: "utf8", input: `${lines.join("\n")}\n` }).stdout.trim().split("\n").map((line) => JSON.parse(line));
  const [hello, tools, made, wrong, none] = talk(
    send(1, "initialize", { protocolVersion: "2025-06-18" }), JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), send(2, "tools/list"),
    call(3, "template_from_pdf", { pdf: file("one.pdf"), template: file("old.template.json"), data: file("old.data.json") }), call(4, "template_from_pdf", { pdf: file("data.json"), template: "x", data: "y" }), send(5, "nothing"),
  );
  assert.equal(hello.result.protocolVersion, "2025-06-18");
  assert.ok(tools.result.tools.every((tool) => tool.name && tool.description && tool.inputSchema.type === "object" && !("run" in tool)));
  const { data, texts } = JSON.parse(made.result.content[0].text);
  assert.ok(texts.length > 10 && data.total);
  assert.equal(wrong.result.isError, true);
  assert.equal(none.error.code, -32601);
  writeFileSync(file("old.data.json"), JSON.stringify({ ...data, total: "EUR 1.00" }));
  const [done] = talk(call(1, "render", { template: file("old.template.json"), data: file("old.data.json"), out: file("again.pdf") }));
  assert.equal(JSON.parse(done.result.content[0].text).ok, true);
  assert.equal(readFileSync(file("again.pdf")).subarray(0, 5).toString(), "%PDF-");
});
