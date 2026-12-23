/** Checks, fills and makes PDFs from Node with the native program. */

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findProgram } from "@bloodmark/cli/program.mjs";
import type { CheckReport, FillReport, Problem } from "@bloodmark/core";

type Json = string | object;
export type PdfReport =
  | { ok: true; pdf: Uint8Array; problems: Problem[] }
  | { ok: false; problems: Problem[] };

const exec = promisify(execFile);
const text = (json: Json) => (typeof json === "string" ? json : JSON.stringify(json));

async function run(args: string[]): Promise<string> {
  return (await exec(findProgram(), args, { maxBuffer: Infinity })).stdout;
}

async function report(args: string[]): Promise<CheckReport> {
  try {
    return JSON.parse(await run([...args, "--json"]));
  } catch (error) {
    // Exit code 1 comes with a report when the problem is in the files.
    const report = error.code === 1 && error.stdout ? JSON.parse(error.stdout) : { ok: true };
    if (report.ok) throw error;
    return report;
  }
}

/** Runs `work` with the two files and a third name in a folder that is always removed. */
async function withFiles<T>(
  template: Json,
  data: Json,
  work: (files: string[], out: string) => Promise<T>,
): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "bloodmark-"));
  try {
    const [templateFile, dataFile] = [join(folder, "template.json"), join(folder, "data.json")];
    await writeFile(templateFile, text(template));
    await writeFile(dataFile, text(data));
    return await work([templateFile, "--data", dataFile], join(folder, "out.pdf"));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * Lists everything that is wrong or looks wrong. Makes no PDF.
 * Images and fonts must be in `assets`: the program does not see your folder.
 */
export function check(template: Json, data: Json = {}): Promise<CheckReport> {
  return withFiles(template, data, (files) => report(["check", ...files]));
}

/** Fills a template with data. The result is a document. */
export function fill(template: Json, data: Json = {}): Promise<FillReport> {
  return withFiles(template, data, async (files) => {
    const { ok, problems } = await report(["check", ...files]);
    if (!ok) return { ok: false, problems };
    return { ok: true, document: JSON.parse(await run(["fill", ...files])), problems };
  });
}

/** Fills a template with data and makes the PDF. A document needs no data. */
export function renderPdf(
  template: Json,
  data: Json = {},
  { embedSource = false } = {},
): Promise<PdfReport> {
  return withFiles(template, data, async (files, out) => {
    const embed = embedSource ? ["--embed-source"] : [];
    const { ok, problems } = await report(["render", ...files, "-o", out, ...embed]);
    return ok ? { ok: true, pdf: await readFile(out), problems } : { ok: false, problems };
  });
}
