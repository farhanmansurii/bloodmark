/** Makes the sample PDFs of the Indian formats and the pictures that a link shows in a chat. Needs `pdftoppm` (Poppler). Run it after a change of these templates. */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEngine } from "../packages/core/src/index.ts";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url)), work = mkdtempSync(join(tmpdir(), "bloodmark-"));
const uri = (path, kind) => `data:${kind};base64,${readFileSync(path).toString("base64")}`;
const engine = await loadEngine(readFileSync(at("demo/public/engine.wasm")));
const fonts = Object.fromEntries(["Inter", "NotoSansDevanagari"].map((name) => [`fonts/${name}-Regular.ttf`, uri(at(`examples/fonts/${name}-Regular.ttf`), "font/ttf")]));
for (const folder of ["formats", "og"]) mkdirSync(at(`demo/public/${folder}`), { recursive: true });

/** `wide` is the width in pixels. A chat app can leave out a picture of more than about 300 KB. */
function picture(pdf, to, wide, quality = 84) {
  const file = join(work, "page.pdf");
  writeFileSync(file, pdf);
  execFileSync("pdftoppm", ["-singlefile", "-jpeg", "-jpegopt", `quality=${quality},optimize=y,progressive=y`, "-scale-to-x", String(wide), "-scale-to-y", "-1", file, to]);
}

const SKY = "#c9dfeb", INK = "#1c1f26", RED = "#d0121d";
const NAMES = { gst: ["GST invoice", "format"], rent: ["Rent receipt", "format for HRA"], salary: ["Salary slip", "format"], upi: ["UPI QR code", "poster"], biodata: ["Biodata", "format"] };
const files = { "gloock.ttf": uri(at("demo/public/fonts/Gloock-Regular.ttf"), "font/ttf"), "text.ttf": uri(at("demo/public/fonts/FamiljenGrotesk-Regular.ttf"), "font/ttf") };
const high = {};
for (const id of Object.keys(NAMES)) {
  const [template, data] = ["template", "data"].map((part) => readFileSync(at(`examples/${id}.${part}.json`), "utf8"));
  const { document } = engine.fill(template, data, fonts), pdf = Buffer.from(engine.pdf(document, { files: fonts }));
  writeFileSync(at(`demo/public/formats/${id}.pdf`), pdf);
  picture(pdf, at(`demo/public/formats/${id}`), 600);
  picture(pdf, join(work, id), 1000, 92);
  files[id] = uri(join(work, `${id}.jpg`), "image/jpeg");
  const [w, h] = Array.isArray(document.pages[0].size) ? document.pages[0].size : [595.28, 841.89];
  high[id] = h / w;
}

const big = (text, x, y, font_size, more = {}) => ({ type: "text", x, y, text, font: "Gloock", font_size, letter_spacing: -font_size * 0.015, line_height: 1.02, color: INK, ...more });
const small = (text, x, y, font_size = 32, more = {}) => ({ type: "text", x, y, text, font: "Familjen", font_size, line_height: 1.3, color: INK, ...more });
const mark = (x, y, size) => ({
  type: "group", transform: { translate: [x, y], scale: size / 184, origin_x: 0, origin_y: 0 }, elements: [
    { type: "path", d: "M82 14H184V36H170V126H148V36H128V186H106V110H82A48 48 0 0 1 82 14Z", fill: INK },
    { type: "path", d: "M159 134C159 134 141 156 141 170A18 18 0 0 0 177 170C177 156 159 134 159 134Z", fill: RED },
  ],
});
const brand = (y) => [mark(38, y - 10, 62), big("Bloodmark", 112, y, 40)];
const sheet = (id, x, y, w, turn) => {
  const h = w * high[id], transform = { rotate: turn, origin_x: x + w / 2, origin_y: y + h / 2 };
  return [{ type: "rect", x: x + 7, y: y + 12, w, h, fill: "#7f98a6", opacity: 0.45, transform }, { type: "image", x, y, w, h, src: id, transform }];
};
/** The word behind bars, as on the landing page. */
const bars = (x, y, w, h, count) => [
  ...Array.from({ length: count }, (_, i) => x + (w * i) / (count - 1)).flatMap((at) => [{ type: "line", x1: at, y1: y, x2: at, y2: y + h, stroke: "#ffffff", stroke_width: 11 }, { type: "line", x1: at, y1: y, x2: at, y2: y + h, stroke: INK, stroke_width: 6 }]),
  ...[y, y + h].map((at) => ({ type: "line", x1: x - 4, y1: at, x2: x + w + 4, y2: at, stroke: INK, stroke_width: 8 })),
];
const cards = {
  home: [
    { type: "rect", x: 47, y: 44, w: 1120, h: 400, fill: "#7f98a6", opacity: 0.45 }, { type: "rect", x: 40, y: 34, w: 1120, h: 400, fill: "#ffffff" },
    big("You owe us", 84, 52, 150), big("{{totl}}.", 84, 212, 176, { color: RED }), ...bars(80, 232, 500, 172, 8),
    big("Makes PDFs,\nand stops the\nwrong ones.", 676, 216, 62),
    ...brand(500), small("Free PDF editor, tools and templates", 640, 506, 32),
  ],
  formats: [big("Free PDF formats\nfor India", 48, 44, 88), small("GST invoice, rent receipt, salary slip and more", 52, 244, 30), ...sheet("biodata", 28, 372, 220, -4), ...sheet("rent", 262, 340, 230, 2), ...sheet("salary", 512, 352, 230, -2), ...sheet("gst", 752, 250, 250, 3), ...sheet("upi", 978, 118, 210, -3)],
  ...Object.fromEntries(Object.entries(NAMES).map(([id, [first, second]]) => [id, [big(`${first}\n${second}`, 48, 100, 92), small("Free PDF. Fill it in and save it.\nNo login, nothing is uploaded.", 52, 330), ...brand(512), ...sheet(id, 742, 44, 390, 3)]])),
};
for (const [name, elements] of Object.entries(cards)) {
  const document = { version: 1, kind: "document", dpi: 300, font_files: [{ name: "Gloock", src: "gloock.ttf" }, { name: "Familjen", src: "text.ttf" }], pages: [{ size: [1200, 630], fill: SKY, elements }] };
  const { problems } = engine.check(document, null, files);
  if (problems.length) throw new Error(`${name}: ${JSON.stringify(problems)}`);
  picture(Buffer.from(engine.pdf(document, { files })), at(`demo/public/og/${name}`), 1200);
}
rmSync(work, { recursive: true });
