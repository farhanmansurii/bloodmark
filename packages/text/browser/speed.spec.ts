/** The limits of the text box. A slow test computer can go over them, so each number is the middle of many. */

import { expect, open, test } from "./page.ts";

test("a long text, many boxes and a PDF stay quick", async ({ page, browserName }) => {
  await open(page, "<main></main>");
  const times = await page.evaluate(async () => {
    const middle = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1];
    const main = document.querySelector("main")!;
    const add = () => { const box: any = document.createElement("bloodmark-text"); main.append(box); return box; };
    const from = performance.now();
    for (let i = 0; i < 20; i++) add().value = "- one\n- **two**";
    main.getBoundingClientRect();
    const boxes = performance.now() - from;
    main.replaceChildren();
    const out: Record<string, number> = { "20 boxes": boxes };
    const words = (count: number) => Array.from({ length: count }, (_, i) => (i % 9 ? "word" : "**bold**")).join(" ");
    for (const [name, text] of [["a letter in 100 lines", Array(100).fill(words(50)).join("\n")], ["a letter in one line", words(5000)]] as const) {
      const box = add();
      box.value = text;
      box.focus();
      const field = box.querySelector("[role=textbox]");
      const line = field.childNodes[field.childNodes.length >> 1];
      const node = line.childNodes[line.childNodes.length >> 1].firstChild;
      getSelection()!.setPosition(node, 2);
      await new Promise((done) => setTimeout(done, 50));
      const all: number[] = [];
      for (let i = 0; i < 21; i++) { const start = performance.now(); document.execCommand("insertText", false, "x"); field.getBoundingClientRect(); all.push(performance.now() - start); await new Promise((done) => setTimeout(done)); }
      if (!box.value.includes("xxxxxxxxxxxxxxxxxxxxx")) throw new Error("The letters did not arrive.");
      out[name] = middle(all);
      box.remove();
    }
    const box = add();
    box.value = "# Offer\nPay **before Friday**";
    const start = performance.now();
    await box.toPdf();
    out["first PDF"] = performance.now() - start;
    const pdfs: number[] = [];
    for (let i = 0; i < 9; i++) { box.value = `# Offer ${i}\nPay **before Friday**`; const start = performance.now(); await box.toPdf(); pdfs.push(performance.now() - start); }
    out["next PDF"] = middle(pdfs);
    return out;
  });
  console.log(browserName, Object.entries(times).map(([name, ms]) => `${name} ${ms.toFixed(1)} ms`).join(", "));
  if (process.env.NO_LIMITS) return;
  expect(times["20 boxes"]).toBeLessThan(100);
  expect(times["a letter in 100 lines"]).toBeLessThan(16);
  expect(times["a letter in one line"]).toBeLessThan(16);
  expect(times["next PDF"]).toBeLessThan(50);
});
