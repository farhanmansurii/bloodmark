/** Writes the list of Google fonts that the editor offers: `node scripts/fonts.mjs`. A family is in it only when its whole file is there. */

import { writeFileSync } from "node:fs";
import { fileOf, idOf } from "../packages/react/fonts/names.ts";

const KINDS = { "sans-serif": "s", serif: "r", "slab-serif": "r", display: "d", handwriting: "h", monospace: "m" };
const all = await (await fetch("https://api.fontsource.org/v1/fonts")).json();
const list = all.filter((font) => font.type === "google" && KINDS[font.category] && font.styles.includes("normal") && idOf(font.family) === font.id);
const lines = [];
let next = 0;
await Promise.all(Array.from({ length: 40 }, async () => {
  while (next < list.length) {
    const { family, weights, subsets, category } = list[next++];
    const { ok } = await fetch(fileOf(family, weights.includes(400) ? 400 : weights[0]), { method: "HEAD", signal: AbortSignal.timeout(30_000) });
    const scripts = subsets.filter((one) => !/^(latin|vietnamese|math|symbols)/.test(one));
    if (ok) lines.push(`${family}|${KINDS[category]}|${weights.map((weight) => weight / 100).join("")}|${scripts.join(" ")}`);
  }
}));
const name = (line) => line.split("|")[0];
lines.sort((a, b) => name(a).localeCompare(name(b), "en"));
writeFileSync(new URL("../packages/react/fonts/google.ts", import.meta.url), `/** Made by \`scripts/fonts.mjs\`. Each line is a family, its kind, its weights in hundreds and the scripts beside Latin. */\nexport const GOOGLE = \`${lines.join("\n")}\`;\n`);
console.log(`${lines.length} families, ${all.length - lines.length} left out`);
