/** The two fonts of the page. To change the display font, change `DISPLAY`. The rest of the page takes its name, its file and its measures from here. */

export const DISPLAY = { name: "Gloock", file: "Gloock-Regular.ttf", weight: 400, tracking: -0.015 };
export const TEXT = { name: "Familjen", file: "FamiljenGrotesk-Regular.ttf", weight: 400, tracking: 0 };

/** The display font has thin strokes, so smaller words are set in the text font. */
export const SMALLEST = 24;

/** In parts of the font size: from the top of the line to the baseline, from there to the lowest tail, and the height of a capital. */
export type Measures = { rise: number; fall: number; cap: number };
export const measures: Record<string, Measures> = { Helvetica: { rise: 0.72, fall: 0.21, cap: 0.72 } };

function measure(font: ArrayBuffer): Measures {
  const view = new DataView(font), tables: Record<string, number> = {};
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + 16 * i;
    tables[String.fromCharCode(...new Uint8Array(font, at, 4))] = view.getUint32(at + 8);
  }
  const unit = view.getUint16(tables.head + 18);
  return { rise: view.getInt16(tables.hhea + 4) / unit, fall: -view.getInt16(tables.hhea + 6) / unit, cap: view.getInt16(tables["OS/2"] + 88) / unit };
}
/** The browser and the engine get the same file. */
export async function loadFonts() {
  const files = await Promise.all([DISPLAY, TEXT].map(async ({ name, file, weight }) => {
    const answer = await fetch(`fonts/${file}`);
    if (!answer.ok) throw new Error(`${file} did not load.`);
    const font = await answer.arrayBuffer();
    measures[name] = measure(font);
    const reader = new FileReader();
    reader.readAsDataURL(new Blob([font]));
    await new Promise((done, fail) => { reader.onload = done; reader.onerror = fail; });
    document.fonts.add(await new FontFace(name, font, { weight: String(weight) }).load());
    return [file, reader.result as string];
  }));
  const { style } = document.documentElement;
  style.setProperty("--display", DISPLAY.name);
  style.setProperty("--weight", String(DISPLAY.weight));
  return Object.fromEntries(files) as Record<string, string>;
}
