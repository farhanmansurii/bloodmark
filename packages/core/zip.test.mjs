import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, zip } from "./src/zip.ts";

test("other programs can open the ZIP", { skip: process.platform === "win32" }, () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const file = join(mkdtempSync(join(tmpdir(), "bloodmark-zip-")), "a.zip");
  writeFileSync(file, zip([{ name: "Seite 1.pdf", bytes: new TextEncoder().encode("one") }, { name: "två.pdf", bytes: new Uint8Array(0) }]));
  assert.match(execFileSync("unzip", ["-t", file], { encoding: "utf8" }), /No errors detected/);
  assert.equal(execFileSync("unzip", ["-p", file, "Seite 1.pdf"], { encoding: "utf8" }), "one");
});
