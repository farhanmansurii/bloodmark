/** Node helpers: native CLI when present, otherwise the TypeScript PDF extractor. */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pdfToJson, pdfToJsonBestEffort } from "../../core/src/pdf.ts";

export { pdfToJson, pdfToJsonBestEffort };

function nativeBin(): string | null {
  const named = process.env.RENDER_BIN;
  if (named && existsSync(named)) return named;
  for (const candidate of ["/tmp/render", "render"]) {
    if (candidate === "render") continue;
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function renderPdfFile(input: string, output: string): void {
  const bin = nativeBin();
  if (!bin) throw new Error("native renderer missing; set RENDER_BIN or build with blood build engine.main --release -o /tmp/render");
  const result = spawnSync(bin, ["render", input, "-o", output], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "render failed");
}

export function extractPdfFile(path: string): unknown {
  const bin = nativeBin();
  if (bin) {
    const result = spawnSync(bin, ["pdf2json", path], { encoding: "utf8" });
    if (result.status === 0) return JSON.parse(result.stdout);
  }
  return pdfToJson(new Uint8Array(readFileSync(path)));
}

export async function extractPdfBestEffort(path: string): Promise<unknown> {
  return pdfToJsonBestEffort(new Uint8Array(readFileSync(path)));
}

export function writeJson(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2));
}
