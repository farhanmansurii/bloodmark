/** The part about PDFs that people already have: a sheet with a price to change, the tools, and the way for a file into the editor. */

import { handOver } from "../handoff";
import { JOBS } from "../tools/jobs";
import type { Sent } from "../tools/plugin";
import { INK } from "./colors";
import { listen, make, paint, say, shout, type Node, type Page } from "./paper";

const find = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** What people need most comes first. A new tool comes after them by itself. */
const FIRST = ["edit", "sign", "black-out", "order", "small"];
const rank = (id: string) => (FIRST.indexOf(id) + 1 || FIRST.length + 1);

const uri = (file: File) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(file.type ? file : new Blob([file], { type: "application/pdf" }));
});
/** The tools page opens the file and begins the job. The file does not leave the browser. */
async function send(file: File | undefined, job: string) {
  if (!file) return;
  if (!isPdf(file)) return tell(`${file.name} is not a PDF.`);
  tell(`Opening ${file.name}.`);
  try {
    await handOver("bloodmark:tools", { name: file.name.replace(/\.pdf$/i, ""), job, pdf: await uri(file), home: true } satisfies Sent, "tools.html");
  } catch {
    // A private window can refuse to store it. The tools page takes the file by itself.
    location.assign("tools.html");
  }
}
function tell(text: string) {
  document.querySelectorAll(".told").forEach((one) => { one.textContent = text; });
  listen(text);
}

/** Works without the engine too. */
export function openers() {
  const input = find<HTMLInputElement>("file");
  let job = "edit";
  const choose = (next: string) => { job = next; input.value = ""; input.click(); };
  input.onchange = () => void send(input.files?.[0], job);
  document.querySelectorAll<HTMLElement>("[data-open]").forEach((one) => { one.onclick = () => choose("edit"); });
  find("tools").append(...[...JOBS].sort((a, b) => rank(a.id) - rank(b.id)).map((one) => {
    const words = [make("b", { textContent: one.name }), make("span", { textContent: one.id === "black-out" ? `It names names. ${one.says}` : one.says })];
    // These take several files or pictures, so they begin on their own page.
    return make("li", {}, one.many ? make("a", { href: "./tools.html" }, ...words) : make("button", { type: "button", onclick: () => choose(one.id) }, ...words));
  }));
  // The sheet shows that it takes the file.
  const over = (on: boolean) => find("hero").classList.toggle("over", on);
  addEventListener("dragover", (event) => { if (event.dataTransfer?.types.includes("Files")) { event.preventDefault(); over(true); } });
  addEventListener("dragleave", (event) => { if (!event.relatedTarget) over(false); });
  addEventListener("drop", (event) => {
    over(false);
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    void send(event.dataTransfer.files[0], "edit");
  });
  const names = find("redacted");
  names.onclick = () => { if (!names.classList.toggle("tried")) return; listen(names.querySelector("span")!.textContent!); };
}

const TINS = 12;
const cash = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** `save` makes the PDF of the sheet. */
export function price(save: (page: Page) => Promise<void>) {
  const host = find("paper"), input = find<HTMLInputElement>("price"), button = find<HTMLButtonElement>("keep"), sheet = host.querySelector("canvas")!, note = find("sum");
  let page: Page;
  function draw() {
    const w = host.clientWidth, side = w < 420 ? 22 : 40, right = w - side, text = input.value.replace(/[$,\s]/g, ""), each = Number(text), fine = /^\d{1,6}(\.\d{1,2})?$/.test(text);
    // The column of the price is as wide as the box over it.
    const column = 112, row = (id: string, left: string, x: string, y: number, more: Node = {}) => [say(id, left, side, y, 17, more), say(`${id}.n`, x, side, y, 17, { ...more, max_width: right - side, align: "right" })];
    const line = (y: number) => ({ type: "rect", x: side, y, w: right - side, h: 1, fill: INK });
    page = {
      w, h: 372, bg: "#ffffff", elements: [
        shout("head", "Invoice", side, 30, 44), say("from", "Harbour Boatyard", side, 86, 15),
        line(130), ...row("tins", "Hull paint, tins", String(TINS), 146), line(184), ...row("each", "Price of one", input.value || " ", 200), line(238),
        shout("total", "Total", side, 268, 34), shout("total.n", fine ? cash(TINS * each) : "?", side, 268, 34, { max_width: right - side, align: "right", color: fine ? INK : "#d0121d" }),
        say("due", "Due on 14 January.", side, 324, 15),
      ],
    };
    paint(sheet, page);
    Object.assign(input.style, { left: `${right - column}px`, top: "194px", width: `${column}px` });
    note.textContent = fine ? "The total follows by itself." : "That is not a price, so this one does not go out.";
    note.classList.toggle("wrong", !fine);
    button.disabled = !fine;
  }
  // The sheet that stayed behind turns over when somebody comes to it.
  new IntersectionObserver(([one], self) => { if (one.isIntersecting) { host.classList.add("turned"); self.disconnect(); } }, { threshold: 0.3 }).observe(host.parentElement!);
  input.oninput = draw;
  button.onclick = async () => { button.disabled = true; await save(page); draw(); };
  return draw;
}
