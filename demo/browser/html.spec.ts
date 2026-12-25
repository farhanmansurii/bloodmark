/** A web page that someone opens in the playground becomes a template. */

import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";

test.describe.configure({ timeout: 120_000 });
const wait = expect.configure({ timeout: 30_000 });
const root = fileURLToPath(new URL("..", import.meta.url));
let server: ViteDevServer;
test.beforeAll(async () => { server = await (await createServer({ root, logLevel: "error", server: { port: 0, watch: null } })).listen(); });
test.afterAll(() => server.close());

test("a web page opens with its picture and data, says what does not print, and gives a PDF", async ({ page }) => {
  await page.goto(`${server.resolvedUrls!.local[0]}playground.html?example=certificate`);
  await wait(page.getByLabel("Name of the document")).toHaveValue("Certificate");
  const files = {
    "letter.html": `<h1>Hello {{name}}</h1>\n<p style="float:left">Words</p>\n<img src="img/dot.svg">`,
    "letter.data.json": `{ "name": "Zoë" }`,
    "dot.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="40" height="20" fill="#0b5cad"/></svg>`,
  };
  // As when someone drops all three on the window.
  await page.evaluate((all) => {
    const dataTransfer = new DataTransfer();
    for (const [name, text] of Object.entries(all)) dataTransfer.items.add(new File([text], name, { type: name.endsWith("svg") ? "image/svg+xml" : "" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer, cancelable: true, bubbles: true }));
  }, files);
  const dialog = page.getByRole("dialog", { name: "What does not print" });
  await wait(dialog.getByText(/Line 2 "float" has no effect/)).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "OK" }).click();
  await wait(page.getByLabel("Name of the document")).toHaveValue("letter");
  await wait(page.getByText("No problems")).toBeVisible();
  await page.getByRole("tab", { name: "Template" }).click();
  await wait(page.getByRole("group", { name: /images and fonts/ }).getByText("dot.svg")).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace(".png", "-page.png") });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export PDF/ }).click();
  const pdf = await download;
  expect(pdf.suggestedFilename()).toBe("letter.pdf");
  expect(readFileSync(await pdf.path()).subarray(0, 5).toString()).toBe("%PDF-");
});
