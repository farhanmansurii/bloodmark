/** One PDF for each line of a spreadsheet, in the playground as people use it. */

import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { createServer, type ViteDevServer } from "vite";
import { unzip } from "../../packages/core/src/unzip.ts";
import { zip } from "../../packages/core/src/zip.ts";

// The first page waits until Vite has made all files, which takes long on a busy computer.
test.describe.configure({ timeout: 120_000 });
const wait = expect.configure({ timeout: 30_000 });
const root = fileURLToPath(new URL("..", import.meta.url));
let server: ViteDevServer;
test.beforeAll(async () => { server = await (await createServer({ root, logLevel: "error", server: { port: 0, watch: null } })).listen(); });
test.afterAll(() => server.close());

/** An Excel file that is packed like those of Excel. */
function excel(rows: (string | number)[][]) {
  const cells = rows.map((row) => `<row>${row.map((one) => (typeof one === "number" ? `<c><v>${one}</v></c>` : `<c t="inlineStr"><is><t>${one}</t></is></c>`)).join("")}</row>`).join("");
  const parts = {
    "_rels/.rels": `<Relationships><Relationship Id="a" Type="x/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook><sheets><sheet name="Class" sheetId="1" r:id="b"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="b" Type="x/worksheet" Target="sheet.xml"/></Relationships>`,
    "xl/sheet.xml": `<worksheet><sheetData>${cells}</sheetData></worksheet>`,
  };
  const file = Buffer.from(zip(Object.entries(parts).map(([name, text]) => ({ name, bytes: deflateRawSync(text) }))));
  for (let at = file.indexOf("PK\x03\x04"); at >= 0; at = file.indexOf("PK\x03\x04", at + 1)) file[at + 8] = 8;
  for (let at = file.indexOf("PK\x01\x02"); at >= 0; at = file.indexOf("PK\x01\x02", at + 1)) file[at + 10] = 8;
  return file;
}
async function openWith(page: Page, name: string, buffer: Buffer) {
  await page.goto(`${server.resolvedUrls!.local[0]}playground.html?example=certificate`);
  await wait(page.getByRole("button", { name: /Export PDF/ })).toBeEnabled();
  await wait(page.getByLabel("Name of the document")).toHaveValue("Certificate");
  await page.getByRole("button", { name: "More ways to save" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /One PDF for each line/ }).click();
  await (await chooser).setFiles({ name, mimeType: "", buffer });
}

test("an Excel file becomes a ZIP with one PDF for each line", async ({ page }) => {
  await openWith(page, "class.xlsx", excel([["Student", "Mark", "Phone"], ...Array.from({ length: 45 }, (_, i) => [`Person ${i + 1}`, 50 + i, 900 + i])]));
  const dialog = page.getByRole("dialog", { name: "One PDF for each line" }), make = dialog.getByRole("button", { name: "Download 45 PDFs" });
  await wait(dialog.getByText("2 columns need a place")).toBeVisible();
  await wait(make).toBeDisabled();
  await dialog.getByLabel("Place of Student").selectOption("person");
  await dialog.getByLabel("Place of Phone").selectOption("-");
  await wait(dialog.getByText("All 45 lines can be printed.")).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const download = page.waitForEvent("download");
  await make.click();
  const file = await download, files = unzip(new Uint8Array(readFileSync(await file.path())))!;
  expect(file.suggestedFilename()).toBe("Certificate.zip");
  expect([files.size, [...files.keys()][44]]).toEqual([45, "45 Person 45.pdf"]);
  expect(Buffer.from(await files.get("45 Person 45.pdf")!()).subarray(0, 5).toString()).toBe("%PDF-");
  const joined = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "One PDF to print" }).click();
  expect((await joined).suggestedFilename()).toBe("Certificate.pdf");
});

test("a wrong line stops all PDFs and says where it is", async ({ page }) => {
  await openWith(page, "class.csv", Buffer.from("Person,Mark\nZoë,90\nआशा,80\nBo,?\n"));
  const dialog = page.getByRole("dialog", { name: "One PDF for each line" });
  await wait(dialog.getByText(/Line 4, Mark "\?" is not a clear number/)).toBeVisible();
  await wait(dialog.getByText(/Line 3 The font .* has no "आ"/)).toBeVisible();
  await wait(dialog.getByRole("button", { name: "Download 3 PDFs" })).toBeDisabled();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace(".png", "-wrong.png") });
});

test("a file that is no spreadsheet says what to do", async ({ page }) => {
  await openWith(page, "old.xls", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2]));
  await wait(page.getByText(/Save it as "Excel Workbook/)).toBeVisible();
});

test("the styles of the window stay out of the table in the data panel", async ({ page }) => {
  await page.goto(`${server.resolvedUrls!.local[0]}playground.html?example=gst`);
  const table = page.getByRole("table").first();
  await wait(table).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace(".png", "-table.png") });
  expect(await table.evaluate((el) => [getComputedStyle(el).display, getComputedStyle(el).rowGap])).toEqual(["block", "normal"]);
});
