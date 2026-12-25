/** The package as people get it: packed, installed in an empty folder, and used with the code of its README as it stands. */

import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer, preview } from "vite";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const readme = readFileSync(join(root, "npm/README.md"), "utf8").split("## A text box for your page")[1];
const code = (kind: string) => readme.split(`\`\`\`${kind}\n`)[1].split("\n```")[0];
const folder = mkdtempSync(join(tmpdir(), "bloodmark-text-"));
const write = (name: string, text: string) => writeFileSync(join(folder, name), text);
let seconds = 0;

test.beforeAll(() => {
  test.setTimeout(240_000);
  if (!process.env.PACKED) execFileSync("npm", ["pack", "--silent", "--pack-destination", folder], { cwd: join(root, "npm") });
  const file = process.env.PACKED ?? join(folder, readdirSync(folder).find((name) => name.endsWith(".tgz"))!);
  write("package.json", `{ "private": true, "type": "module" }`);
  const from = performance.now();
  execFileSync("npm", ["install", "--offline", "--no-audit", "--no-fund", file], { cwd: folder });
  seconds = (performance.now() - from) / 1000;
  // The other parts of an app come from this repository, so the test needs no internet.
  for (const name of ["react", "react-dom", "scheduler"]) symlinkSync(join(root, "node_modules", name), join(folder, "node_modules", name));
  mkdirSync(join(folder, "src"));
});

async function works(page, address: string) {
  const from = performance.now();
  await page.goto(address);
  await page.getByRole("textbox", { name: "Note" }).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("!");
  const box = page.locator("bloodmark-text");
  expect(await box.evaluate((one: any) => one.value)).toMatch(/^Pay \*\*before Friday!\*\*$/);
  const ready = performance.now();
  expect(await box.evaluate(async (one: any) => String.fromCharCode(...(await one.toPdf()).slice(0, 5)))).toBe("%PDF-");
  console.log(`${address}: install ${seconds.toFixed(1)} s, typing works after ${((ready - from) / 1000).toFixed(1)} s, first PDF ${((performance.now() - ready) / 1000).toFixed(1)} s later`);
}

test("the plain page of the README", async ({ page, context }) => {
  await page.route("https://cdn.jsdelivr.net/npm/bloodmark/**", (route) => route.fulfill({ path: join(folder, "node_modules/bloodmark", new URL(route.request().url()).pathname.replace("/npm/bloodmark/", "")), headers: { "access-control-allow-origin": "*" } }));
  await page.route("http://my.test/", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: code("html") }));
  await works(page, "http://my.test/");
  const opened = context.waitForEvent("page");
  await page.getByRole("button", { name: "Save as PDF" }).click();
  await opened;
});

const page = (body: string, script: string) => `<!doctype html><meta charset="utf-8">${body}<script type="module" src="/src/${script}"></script>`;
const common = () => ({ root: folder, logLevel: "error" as const, configFile: false as const, server: { port: 0, fs: { strict: false } }, preview: { port: 0 } });
for (const kind of ["Vite", "React"]) {
  const prepare = () => {
    if (kind === "Vite") {
      write("src/main.js", `${code("js")}\nwindow.made = pdf.length;`);
      write("index.html", page(`<bloodmark-text label="Note" value="Pay **before Friday**"></bloodmark-text>`, "main.js"));
    } else {
      write("src/Note.jsx", code("jsx"));
      write("src/main.jsx", `import { createElement, useState } from "react";\nimport { createRoot } from "react-dom/client";\nimport { Note } from "./Note.jsx";\nfunction App() { const [note, setNote] = useState("Pay **before Friday**"); return createElement("main", null, createElement(Note, { note, setNote }), createElement("output", null, note)); }\ncreateRoot(document.querySelector("#app")).render(createElement(App));`);
      write("index.html", page(`<div id="app"></div>`, "main.jsx"));
    }
  };
  const jsx = { esbuild: { jsx: "automatic" as const } };
  test(`${kind} while people develop`, async ({ page }) => {
    prepare();
    const server = await (await createServer({ ...common(), ...jsx, cacheDir: join(folder, "node_modules/.vite") })).listen();
    try { await works(page, server.resolvedUrls!.local[0]); if (kind === "React") await expect(page.locator("output")).toHaveText("Pay **before Friday!**"); }
    finally { await server.close(); }
  });
  test(`${kind} after its build`, async ({ page }) => {
    prepare();
    await build({ ...common(), ...jsx, build: { target: "es2022" } });
    const server = await preview(common());
    try { await works(page, server.resolvedUrls!.local[0]); }
    finally { await server.close(); }
  });
}
