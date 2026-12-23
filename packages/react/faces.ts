/** The fonts of a document as CSS, for the field that people type in. The pages do not need them: there the engine draws the letters. */

import type { Files } from "@bloodmark/core";
import type { Doc } from "@bloodmark/editor";

/** The same families as in `paintPage`. */
const OWN: Record<string, string> = { "Times-Roman": "Times New Roman, Times, serif", Courier: "Courier New, Courier, monospace" };
/** How far the letters of the fonts without a file rise, in font sizes. */
const RISE: Record<string, number> = { "Times-Roman": 0.683, Courier: 0.629 };
const families = new Map<string, string>();
const ruler = document.createElement("canvas").getContext("2d")!;

const filesOf = (doc: Doc) => (doc.font_files ?? []) as { name: string; src?: string }[];
/** The fonts that a text can have: three without a file, then the ones that the document brings. */
export const fontsOf = (doc: Doc) => [
  { value: "Helvetica", label: "Helvetica" }, { value: "Times-Roman", label: "Times" }, { value: "Courier", label: "Courier" },
  ...filesOf(doc).map(({ name }) => ({ value: name, label: name })),
];

/** Makes the font files of a document known to the browser. */
export function loadFaces(doc: Doc, files: Files) {
  for (const { src } of filesOf(doc)) {
    const uri = files[src!];
    if (!uri || families.has(uri)) continue;
    const family = `bm-${families.size}`;
    families.set(uri, family);
    const face = new FontFace(family, `url(${uri})`);
    document.fonts.add(face);
    face.load().catch(() => {});
  }
}

export type Face = { fontFamily: string; fontWeight: number; fontKerning: "normal" | "none"; fontVariantLigatures: "normal" | "none" };
/** The engine moves and joins letters only when the font has a file. */
const setBy = (rule: "normal" | "none") => ({ fontKerning: rule, fontVariantLigatures: rule });

/** A font without its own bold file gets thick letters, in the engine as in the browser. */
export function faceOf(name: unknown, bold: boolean | undefined, doc: Doc, files: Files): Face {
  const family = (wanted: string) => families.get(files[filesOf(doc).find((font) => font.name === wanted)?.src ?? ""]);
  const own = family(String(name));
  const thick = own && bold ? family(`${name} Bold`) ?? family(`${name}-Bold`) : undefined;
  if (own) return { fontFamily: thick ?? own, fontWeight: bold && !thick ? 700 : 400, ...setBy("normal") };
  return { fontFamily: OWN[String(name)] ?? "Helvetica, Arial, sans-serif", fontWeight: name === "Helvetica-Bold" || (bold && !OWN[String(name)]) ? 700 : 400, ...setBy("none") };
}

/** How far the letters rise above the line they stand on, in font sizes. */
export function riseOf(name: unknown, { fontFamily }: Face): number {
  if (!fontFamily.startsWith("bm-")) return RISE[String(name)] ?? 0.718;
  ruler.font = `1000px ${fontFamily}`;
  return ruler.measureText("x").fontBoundingBoxAscent / 1000;
}
