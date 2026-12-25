/** The script of the desktop app, in a normal browser with a stand-in for the app: files and links go to it, and nothing is downloaded or opened twice. */

import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";

test.describe.configure({ timeout: 120_000 });
const wait = expect.configure({ timeout: 30_000 });
const root = fileURLToPath(new URL("..", import.meta.url));
let server: ViteDevServer;
test.beforeAll(async () => { server = await (await createServer({ root, logLevel: "error", server: { port: 0, watch: null } })).listen(); });
test.afterAll(() => server.close());

test("the desktop app gets each file once with its name, and opens links outside", async ({ page }) => {
  await page.addInitScript(() => {
    const asked: unknown[] = [];
    Object.assign(window, { asked, __TAURI_INTERNALS__: { invoke: async (what: string, given: Uint8Array & { path: string; link: string }, options?: { headers: Record<string, string> }) => {
      if (what !== "keep_file") { asked.push([what, given.path ?? given.link]); return; }
      const length = Number(options!.headers["name-length"]), name = new TextDecoder().decode(given.slice(0, length));
      asked.push([what, options!.headers.folder, name, new TextDecoder().decode(given.slice(length, length + 5))]);
      return `/home/me/Downloads/${name}`;
    } } });
  });
  await page.addInitScript({ path: fileURLToPath(new URL("../../desktop/src/page.js", import.meta.url)) });
  const asked = () => page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);
  let downloads = 0;
  page.on("download", () => { downloads += 1; });

  await page.goto(`${server.resolvedUrls!.local[0]}playground.html?example=certificate`);
  await wait(page.getByLabel("Name of the document")).toHaveValue("Certificate");
  await page.getByLabel("Name of the document").fill("Zoë");
  await page.getByRole("button", { name: /Export PDF/ }).click();
  await wait.poll(asked).toEqual([["keep_file", "downloads", "Zoë.pdf", "%PDF-"]]);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await wait.poll(asked).toContainEqual(["open_file", "/home/me/Downloads/Zoë.pdf"]);

  await page.goto(`${server.resolvedUrls!.local[0]}tools.html`);
  await page.getByRole("link", { name: "Read the code" }).evaluate((link: HTMLAnchorElement) => { link.target = "_blank"; });
  await page.getByRole("link", { name: "Read the code" }).click();
  await wait.poll(asked).toEqual([["open_link", "https://github.com/farhanmansurii/bloodmark"]]);
  expect(page.url()).toContain("tools.html");
  expect(downloads).toBe(0);
});
