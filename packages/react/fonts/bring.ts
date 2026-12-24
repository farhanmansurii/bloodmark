/** Gets font files and gives them to the document: from Google Fonts, from this computer or from a file. */

import type { Session } from "../session.ts";
import { fileOf, fontName, type Family } from "./names.ts";

const toUri = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).replace(/^data:[^;,]*/, "data:font/ttf"));
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});
const load = async (family: string, weight: number) => {
  const answer = await fetch(fileOf(family, weight));
  if (!answer.ok) throw new Error(`${answer.status}`);
  return toUri(await answer.blob());
};

/** Returns the name that texts use, or null when the file did not come. The normal weight brings its bold letters along. */
export async function bringFamily(session: Session, { name: family, weights }: Family, wanted?: number): Promise<string | null> {
  const weight = wanted ?? (weights.includes(400) ? 400 : weights[0]);
  // A PDF can hold a font of this name with only the few letters that it prints.
  const base = session.hasLetters(fontName(family, weight)) ? family : `${family} Full`;
  const name = fontName(base, weight);
  try {
    const all = weight === 400 && weights.includes(700) ? [400, 700] : [weight];
    const missing = all.filter((one) => !session.hasFont(fontName(base, one)));
    const files = await Promise.all(missing.map(async (one) => ({ name: fontName(base, one), uri: await load(family, one) })));
    await session.shelve(files);
    return name;
  } catch {
    session.say({ icon: "problem", text: `${family} ${session.t("did not load. Check the internet connection and try again.")}` });
    return null;
  }
}

/** A font file of someone's own. */
export async function bringFile(session: Session, file: Blob, called: string): Promise<string | null> {
  const name = called.replace(/\.\w+$/, "").replace(/[-_ ]*Regular$/i, "").replace(/[-_]+/g, " ").trim() || "Font";
  const [a, b, c, d] = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isTrueType = (a === 0 && b === 1 && c === 0 && d === 0) || String.fromCharCode(a, b, c, d) === "true";
  try {
    if (!isTrueType) throw new Error("Not TrueType");
    if (!session.hasFont(name)) await session.shelve([{ name, uri: await toUri(file) }]);
    return name;
  } catch {
    session.say({ icon: "problem", text: `${called} ${session.t("cannot be used. Pick a TrueType font, a file that ends in .ttf.")}` });
    return null;
  }
}

type OwnFont = { family: string; fullName: string; style: string; blob(): Promise<Blob> };
const ask = () => (window as { queryLocalFonts?: () => Promise<OwnFont[]> }).queryLocalFonts;
export const canAskComputer = () => Boolean(ask());
/** The fonts of this computer. The browser asks first. Null when people say no. */
export const askComputer = (): Promise<OwnFont[] | null> => ask()!.call(window).catch(() => null);
export type { OwnFont };
