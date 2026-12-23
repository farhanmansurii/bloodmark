import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const wrapper = fileURLToPath(new URL("./bin/bloodmark.mjs", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "bloodmark-test-"));
after(() => rmSync(folder, { recursive: true }));

/** A folder for PATH in which `bloodmark` leads to `target`. */
function pathWith(name, target) {
  mkdirSync(join(folder, name));
  symlinkSync(target, join(folder, name, "bloodmark"));
  return join(folder, name);
}
const npmFolder = pathWith("npm", wrapper);
// Node stands in for the program, because it is a native file too.
const nativeFolder = pathWith("native", process.execPath);

const run = (env, ...args) =>
  spawnSync(process.execPath, [wrapper, ...args], { env, encoding: "utf8", timeout: 20_000 });

test("passes the arguments, the output and the exit code through", () => {
  const code = "console.log(process.argv.slice(1).join()); process.exit(2)";
  for (const env of [
    { BLOODMARK_BIN: process.execPath },
    { PATH: [npmFolder, nativeFolder].join(delimiter) },
  ]) {
    const { status, stdout } = run(env, "-e", code, "--", "check", "a file.json");
    assert.deepEqual([status, stdout], [2, "check,a file.json\n"]);
  }
});

test("ends the way the program ends when it is stopped", () => {
  const { signal } = run({ BLOODMARK_BIN: process.execPath }, "-e", "process.kill(process.pid)");
  assert.equal(signal, "SIGTERM");
});

test("says in one sentence that the program is missing, and does not call itself", () => {
  const missing = run({ PATH: npmFolder }, "check");
  assert.equal(missing.status, 127);
  assert.match(missing.stderr, /^There is no bloodmark program on PATH\. .+\n$/);
  const wrong = run({ BLOODMARK_BIN: "/nowhere", PATH: nativeFolder }, "check");
  assert.equal(wrong.stderr, 'BLOODMARK_BIN is "/nowhere", but there is no such file.\n');
});
