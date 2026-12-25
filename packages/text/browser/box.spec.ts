import { readFileSync } from "node:fs";
import { asked, expect, open, paste, test, value } from "./page.ts";
import { loadEngine } from "../../core/src/index.ts";

const mod = "ControlOrMeta";
const field = (page) => page.getByRole("textbox", { name: "Note" });
const ONE = `<bloodmark-text name="note" label="Note" placeholder="Write here"></bloodmark-text>`;

test("typing, Enter, Backspace, marks, lists and headings", async ({ page }) => {
  await open(page, ONE);
  await field(page).click();
  await page.keyboard.type("Pay ");
  await page.keyboard.press(`${mod}+b`);
  await page.keyboard.type("before Friday");
  await page.keyboard.press(`${mod}+b`);
  await page.keyboard.type(" plx");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("lease");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("## Bank");
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. first");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second");
  expect(await value(page)).toBe("Pay **before Friday** please\n- one\n- two\n## Bank\n1. first\n2. second");
  await expect(page.getByRole("list")).toHaveCount(2);
  await expect(page.getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Bank", level: 2 })).toHaveCSS("font-size", "20px");
  await page.screenshot({ path: `node_modules/.cache/text-${test.info().project.name}.png` });
});

test("deleting over lists and headings leaves the right lines", async ({ page }) => {
  const text = "top\n- one\n- two\n# Big\nend";
  await open(page, ONE);
  const box = page.locator("bloodmark-text");
  for (const [from, to, want] of [["top".length, 7, "top\n- two\n# Big\nend"], [5, 13, "top\n- oig\nend"], [0, 19, ""], [2, 17, "tond"], [7, 8, "top\n- onetwo\n# Big\nend"]] as const) {
    await box.evaluate((one: any, text) => { one.value = text; }, text);
    await field(page).click();
    await page.keyboard.press(`${mod}+Home`);
    for (let i = 0; i < from; i++) await page.keyboard.press("ArrowRight");
    for (let i = from; i < to; i++) await page.keyboard.press("Shift+ArrowRight");
    await page.keyboard.press("Delete");
    expect(await value(page), `${from} to ${to}`).toBe(want);
    await page.keyboard.type("X");
    expect((await value(page)).replace(/^X$|X/, ""), "typing goes on there").toBe(want);
  }
  await box.evaluate((one: any) => { one.value = "a\n- b\nc"; });
  await field(page).click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("-");
  expect(await value(page)).toBe("a\n- b-c");
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  expect(await value(page), "the line leaves the list first").toBe("a\nb-c");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("Shift+Home");
  await page.keyboard.type("new");
  expect(await value(page)).toBe("newb-c");
});

test("undo and redo", async ({ page }) => {
  await open(page, ONE);
  await field(page).click();
  await page.keyboard.type("one");
  await page.waitForTimeout(700);
  await page.keyboard.type(" two");
  await page.keyboard.press(`${mod}+z`);
  expect(await value(page)).toBe("one");
  await page.keyboard.press(`${mod}+Shift+z`);
  expect(await value(page)).toBe("one two");
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press(`${mod}+i`);
  expect(await value(page)).toBe("*one two*");
  await page.keyboard.press(`${mod}+z`);
  expect(await value(page)).toBe("one two");
});

const WORD = `<html><body><!--StartFragment--><h1>Offer</h1><p class=MsoNormal>Dear <b>Asha</b>,<o:p></o:p></p><p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·<span>&nbsp;&nbsp;</span></span>Paint</p><p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·</span>Wood <i>oak</i></p><!--EndFragment--></body></html>`;
const DOCS = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700;color:#ff0000">Hello</span><span style="font-weight:400"> there</span></p><ol><li dir="ltr"><p dir="ltr"><span style="font-style:italic">first</span></p></li><li><p><a href="https://example.org/a"><span style="text-decoration:underline">second</span></a></p></li></ol></b>`;
const WEB = `<div><h4>News</h4><p>See <a href="javascript:alert(1)">this</a> and <a href="mailto:a@x.org">mail</a><img src="https://text.test/spy.png" onerror="window.hacked=1"><script>window.hacked = 1</script></p><table><tr><td>A</td><td>B</td></tr></table></div>`;
for (const [name, html, want] of [
  ["Word", WORD, "# Offer\nDear **Asha**,\n- Paint\n- Wood *oak*"],
  ["Google Docs", DOCS, "**Hello** there\n1. *first*\n2. [second](https://example.org/a)"],
  ["a web page", WEB, "### News\nSee this and [mail](mailto:a@x.org)\nA\nB"],
]) test(`paste from ${name}`, async ({ page }) => {
  await open(page, ONE);
  await field(page).click();
  await paste(page, html);
  expect(await value(page)).toBe(want);
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
  expect(asked).not.toContain("/spy.png");
  await paste(page, "", "\nplain **bold**");
  expect(await value(page)).toBe(`${want}\nplain **bold**`);
});

test("the page keeps what Markdown cannot say out of the box", async ({ page }) => {
  await open(page, ONE);
  const back = await page.locator("bloodmark-text").evaluate((one: any) => {
    one.html = `<p><u>a</u> <s>b</s> <span style="color:red">c</span></p>`;
    const kept = [one.value, one.html];
    one.value = "[hi](javascript:alert) <img src=x onerror=alert(1)> [ok](https://x.org)";
    return [...kept, one.html];
  });
  expect(back).toEqual(["a b c", "<p>a b c</p>", `<p>hi &lt;img src=x onerror=alert(1)&gt; <a href="https://x.org">ok</a></p>`]);
});

test("a letter that is made of several keys, such as a Japanese or a Hindi one", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test type like this. It is an imitation of a real keyboard.");
  await open(page, ONE);
  await field(page).click();
  await page.keyboard.type("a ");
  const keyboard = await page.context().newCDPSession(page);
  for (const [steps, done] of [[["に", "にほ", "にほん"], "日本"], [["न", "नम", "नमस"], "नमस्ते"]] as const) {
    for (const text of steps) await keyboard.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await keyboard.send("Input.insertText", { text: done });
    await page.keyboard.type(" ");
  }
  expect(await value(page)).toBe("a 日本 नमस्ते ");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("!");
  expect(await value(page)).toBe("a 日本 नमस्ते!");
});

test("a link with the keyboard only", async ({ page }) => {
  await open(page, `<form onsubmit="window.sent = 1; return false">${ONE}<button>Send</button></form>`);
  await field(page).click();
  await page.keyboard.type("see docs");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press(`${mod}+k`);
  await expect(page.getByRole("textbox", { name: "Address of the link" })).toBeFocused();
  await page.keyboard.type("no address");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Address of the link" })).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.type("example.org/(x");
  await page.keyboard.press("Enter");
  expect(await value(page)).toBe("see [docs](https://example.org/%28x)");
  await expect(field(page)).toBeFocused();
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("!");
  expect(await value(page)).toBe("see [docs](https://example.org/%28x)!");
  expect(await page.evaluate(() => (window as any).sent)).toBeUndefined();
});

test("the toolbar with the mouse and with the keyboard", async ({ page }) => {
  await open(page, `<button>before</button>${ONE}<button>after</button>`);
  await field(page).click();
  await page.keyboard.type("Total");
  await page.keyboard.press(`${mod}+a`);
  await page.getByRole("button", { name: "Bold" }).click();
  await expect(page.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Kind of line" }).selectOption("Heading 1");
  expect(await value(page)).toBe("# **Total**");
  await page.getByRole("combobox").selectOption("Text");
  await page.getByRole("button", { name: "Numbered list" }).click();
  expect(await value(page)).toBe("1. **Total**");
  await page.getByRole("button", { name: "before" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("End");
  await expect(page.getByRole("button", { name: "Numbered list" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "after" })).toBeFocused();
});

test("it is a field of its form", async ({ page }) => {
  await open(page, `<form><label for="t">Terms</label><bloodmark-text id="t" name="terms" value="old **one**" required></bloodmark-text><fieldset><bloodmark-text name="b" label="B"></bloodmark-text></fieldset></form>`);
  const form = page.locator("form");
  const data = () => form.evaluate((one: HTMLFormElement) => Object.fromEntries(new FormData(one)));
  const terms = page.getByRole("textbox", { name: "Terms" });
  expect(await data()).toEqual({ terms: "old **one**", b: "" });
  await page.evaluate(() => { (window as any).heard = []; for (const type of ["input", "change"]) document.addEventListener(type, (event) => (window as any).heard.push(`${type} ${(event.target as any).name} ${(event.target as any).value}`)); });
  await page.getByText("Terms").click();
  await expect(terms).toBeFocused();
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press("Backspace");
  expect(await form.evaluate((one: HTMLFormElement) => one.checkValidity())).toBe(false);
  await page.keyboard.type("x");
  await page.getByRole("textbox", { name: "B" }).click();
  expect(await page.evaluate(() => (window as any).heard)).toEqual(["input terms ", "input terms x", "change terms x"]);
  expect(await form.evaluate((one: HTMLFormElement) => one.checkValidity())).toBe(true);
  await form.evaluate((one: HTMLFormElement) => one.reset());
  expect(await data()).toEqual({ terms: "old **one**", b: "" });
  await page.locator("fieldset").evaluate((one: HTMLFieldSetElement) => { one.disabled = true; });
  expect(await data()).toEqual({ terms: "old **one**" });
  await expect(page.locator("[name=b] [role=textbox]")).toHaveAttribute("contenteditable", "false");
  // The browser takes people to the field that is empty.
  await page.locator("#t").evaluate((one: any) => { one.value = ""; one.reportValidity(); });
  await expect(terms).toBeFocused();
});

test("a box that only shows its text", async ({ page }) => {
  await open(page, `<bloodmark-text label="Note" readonly value="- fixed"></bloodmark-text>`);
  await field(page).focus();
  await page.keyboard.type("x");
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press(`${mod}+b`);
  await page.keyboard.press("Delete");
  await paste(page, "<p>no</p>", "no");
  expect(await value(page)).toBe("- fixed");
  await expect(page.getByRole("toolbar")).toBeHidden();
  await page.locator("bloodmark-text").evaluate((one: any) => { one.readOnly = false; });
  await field(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  expect(await value(page)).toBe("- fixed!");
});

test("twenty boxes on a page do not touch each other", async ({ page }) => {
  await open(page, Array.from({ length: 20 }, (_, i) => `<bloodmark-text label="Box ${i}"></bloodmark-text>`).join(""));
  const box = (i: number) => page.getByRole("textbox", { name: `Box ${i}`, exact: true });
  await box(3).click();
  await page.keyboard.type("three");
  await box(17).click();
  await page.keyboard.type("seventeen");
  await page.keyboard.press(`${mod}+z`);
  const values = await page.locator("bloodmark-text").evaluateAll((all: any[]) => all.map((one) => one.value));
  expect(values.filter(Boolean)).toEqual(["three"]);
  await box(3).click();
  await page.keyboard.press(`${mod}+z`);
  await expect(box(3)).toHaveText("");
});

test("it can be taken away and put back, and a program can set its value early", async ({ page }) => {
  await open(page, `<main></main>`);
  const got = await page.evaluate(async () => {
    const box: any = document.createElement("bloodmark-text");
    box.label = "Note";
    box.value = "early";
    const main = document.querySelector("main")!;
    main.append(box);
    box.focus();
    box.insert("and ");
    box.remove();
    const html = document.createElement("div");
    html.append(box);
    main.append(html);
    return [box.value, box.querySelectorAll(".bmt-field").length, (box.cloneNode(true) as Element).tagName];
  });
  expect(got[1]).toBe(1);
  await field(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press(`${mod}+b`);
  expect(await value(page)).toMatch(/^\*\*.*!\*\*$/);
  // A framework gives back what it hears. The caret stays.
  await page.locator("bloodmark-text").evaluate((one: any) => { one.value = "abcd"; one.addEventListener("input", () => { one.value = one.value; }); });
  await field(page).click();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("12");
  expect(await value(page)).toBe("a12bcd");
});

test("a button of your own", async ({ page }) => {
  await open(page, ONE);
  await page.locator("bloodmark-text").evaluate((one: any) => { (window as any).gone = one.addButton({ label: "Add thanks", run: (box) => box.insert("**Thanks**") }); });
  await field(page).click();
  await page.keyboard.type("Hi ");
  await page.getByRole("button", { name: "Add thanks" }).click();
  await page.keyboard.type("!");
  expect(await value(page)).toMatch(/^Hi \*\*Thanks!?\*\*!?$/);
  await page.evaluate(() => (window as any).gone());
  await expect(page.getByRole("button", { name: "Add thanks" })).toHaveCount(0);
});

const engine = loadEngine(readFileSync(new URL("../../../demo/public/engine.wasm", import.meta.url)));
const wordsOf = (node: any): any[] => (Array.isArray(node) ? node.flatMap(wordsOf) : node && typeof node === "object" ? [...(typeof node.text === "string" ? [node] : []), ...Object.values(node).flatMap(wordsOf)] : []);

test("the PDF says what the box says, and all boxes share one engine", async ({ page }) => {
  await open(page, `${ONE}<bloodmark-text label="Other" value="two"></bloodmark-text>`);
  const text = "# Offer\nPay **before Friday** at [our bank](https://example.org/pay)\n- one\n- two\n[bad](javascript:alert)";
  const bytes = await page.locator("bloodmark-text").first().evaluate(async (one: any, text) => {
    one.value = text;
    const other: any = document.querySelectorAll("bloodmark-text")[1];
    const [pdf] = await Promise.all([one.toPdf(), other.toPdf()]);
    return [...pdf];
  }, text);
  expect(asked.filter((path) => path === "/engine.wasm")).toHaveLength(1);
  const pdf = Uint8Array.from(bytes as number[]);
  const read = (await engine).importPdf(pdf);
  expect(read.ok).toBe(true);
  const all = wordsOf((read as any).document.pages);
  expect(all.map((one) => one.text).join("").replace(/\s+/g, "")).toBe("OfferPaybeforeFridayatourbank•one•twobad");
  expect(all.filter((one) => /Bold/.test(one.font ?? "") || one.bold).map((one) => one.text).join(" ")).toMatch(/Offer.*before Friday/);
  const raw = Buffer.from(pdf).toString("latin1");
  expect(raw).toContain("https://example.org/pay");
  expect(raw).not.toContain("javascript");
});

test("a long text goes on over the next pages", async ({ page }) => {
  await open(page, ONE);
  const bytes = await page.locator("bloodmark-text").evaluate(async (one: any) => { one.value = Array.from({ length: 200 }, (_, i) => `Line ${i}`).join("\n"); return [...await one.toPdf()]; });
  const read: any = (await engine).importPdf(Uint8Array.from(bytes as number[]));
  expect(read.document.pages.length).toBeGreaterThan(3);
  expect(wordsOf(read.document.pages).map((one) => one.text).join(" ")).toContain("Line 199");
});

test("a letter without a font is a message and no PDF, and a font helps", async ({ page }) => {
  await open(page, `<bloodmark-text label="Note" value="नमस्ते"></bloodmark-text>`);
  const box = page.locator("bloodmark-text");
  expect(await box.evaluate((one: any) => one.toPdf().then(() => "made", (error) => error.message))).toMatch(/no "?न.*fonts/s);
  expect(await box.evaluate((one: any) => one.toPdf({ fonts: { Hindi: "/hindi.ttf" } }).then((pdf) => String.fromCharCode(...pdf.slice(0, 5))))).toBe("%PDF-");
});

test("a template of your own, and an engine that comes back after a failure", async ({ page }) => {
  await open(page, `<bloodmark-text label="Note" value="**Hi**"></bloodmark-text>`);
  await page.route("**/engine.wasm", (route) => route.abort(), { times: 1 });
  const box = page.locator("bloodmark-text");
  expect(await box.evaluate((one: any) => one.toPdf().then(() => "made", (error) => error.message))).toMatch(/could not be loaded.*setEngine/);
  const template = { version: 1, kind: "template", pages: [{ size: "A5", elements: [{ type: "text", x: 20, y: 20, text: "For {{who}}" }, { type: "text", x: 20, y: 60, markdown: "{{note}}" }] }] };
  const bytes = await box.evaluate(async (one: any, template) => [...await one.toPdf({ template, name: "note", data: { who: "Asha" } })], template);
  const read: any = (await engine).importPdf(Uint8Array.from(bytes as number[]));
  expect(wordsOf(read.document.pages).map((one) => one.text).join(" ")).toBe("For Asha Hi");
  expect(await box.evaluate((one: any, template) => one.toPdf({ template, name: "note" }).then(() => "made", (error) => error.message), template)).toContain("who");
});
