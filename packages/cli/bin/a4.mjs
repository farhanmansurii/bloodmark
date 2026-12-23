#!/usr/bin/env node
/** CLI wrapper around the native renderer, with a PDF-to-JSON fallback. */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pdfToJsonBestEffort } from "../../core/src/pdf.ts";

const args = process.argv.slice(2);
const bin = process.env.RENDER_BIN || (existsSync("/tmp/render") ? "/tmp/render" : "render");

if (args[0] === "pdf2json" && args[1] && !existsSync(bin) && bin === "render") {
  const doc = await pdfToJsonBestEffort(new Uint8Array(readFileSync(args[1])));
  process.stdout.write(JSON.stringify(doc, null, 2) + "\n");
  process.exit(0);
}

const result = spawnSync(bin, args, { stdio: "inherit" });
if (result.error) {
  console.error("native renderer missing; build with: blood build engine.main --release -o /tmp/render");
  process.exit(1);
}
process.exit(result.status ?? 1);
