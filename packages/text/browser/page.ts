/** A page with the text box, made from the same files as the npm package. There is no server: the test answers for all addresses. */

import type { Page } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const bundle = async (entry: string, plugins = []) => (await build({ entryPoints: [at(entry)], bundle: true, write: false, format: "esm", target: "es2022", plugins })).outputFiles[0].text;
let files: Promise<Record<string, string | Buffer>> | undefined;
const load = async () => ({
  "/text.js": await bundle("packages/text/index.ts", [{ name: "core", setup: (b) => { b.onResolve({ filter: /^@bloodmark\/core$/ }, () => ({ path: "./index.js", external: true })); } }]),
  "/index.js": await bundle("packages/core/src/index.ts"),
  "/engine.wasm": readFileSync(at("demo/public/engine.wasm")),
  "/hindi.ttf": readFileSync(at("examples/fonts/NotoSansDevanagari-Regular.ttf")),
});
const TYPES = { js: "text/javascript", wasm: "application/wasm", ttf: "font/ttf" };

export const asked: string[] = [];
export async function open(page: Page, body: string) {
  const all = await (files ??= load());
  asked.length = 0;
  await page.route("http://text.test/**", (route) => {
    const { pathname } = new URL(route.request().url());
    asked.push(pathname);
    if (pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="en"><title>Test</title><style>h1, li { color: red; font-size: 60px }</style><script type="module" src="/text.js"></script><body>${body}` });
    const file = all[pathname];
    return file ? route.fulfill({ contentType: TYPES[pathname.split(".").pop()!], body: file }) : route.fulfill({ status: 404, body: "" });
  });
  await page.goto("http://text.test/");
  await page.waitForFunction(() => customElements.get("bloodmark-text"));
}
export const value = (page: Page, box = "bloodmark-text") => page.locator(box).first().evaluate((one: any) => one.value);
/** What a program would put on the clipboard. */
export const paste = (page: Page, html: string, plain = "") => page.evaluate(([html, plain]) => {
  const data = new DataTransfer();
  if (html) data.setData("text/html", html);
  data.setData("text/plain", plain);
  const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
  // Firefox gives a made up event an empty clipboard.
  if (!event.clipboardData?.types.length) Object.defineProperty(event, "clipboardData", { value: data });
  document.activeElement!.dispatchEvent(event);
}, [html, plain]);

export { expect, test } from "@playwright/test";
