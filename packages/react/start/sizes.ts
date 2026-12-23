/** The sizes that a page can have. A new document, the page itself and the search offer this one list. */

const MM = 72 / 25.4;

export type PageSize = {
  id: string;
  name: string;
  /** What people make with it, to find it by. */
  words: string;
  /** Its sides as people know them. A screen has only a proportion. */
  sides: [number, number, "mm" | "in" | ""];
  /** As it stands in the file. */
  size: string | [number, number];
  /** In points, the way it usually lies. */
  w: number;
  h: number;
};

const make = (name: string, sides: PageSize["sides"], words: string, w: number, h: number, isKnown = false): PageSize => ({ id: name.toLowerCase(), name, words, sides, size: isKnown ? name : [w, h], w, h });

/** From the largest to the smallest, then the ones with a use of their own. */
export const SIZES: PageSize[] = [
  make("A3", [297, 420, "mm"], "poster large", 841.89, 1190.55, true),
  make("A4", [210, 297, "mm"], "letter report paper", 595.28, 841.89, true),
  make("A5", [148, 210, "mm"], "flyer booklet menu", 419.53, 595.28, true),
  make("A6", [105, 148, "mm"], "postcard invitation", 297.64, 419.53, true),
  make("Letter", [8.5, 11, "in"], "us american paper", 612, 792, true),
  make("Legal", [8.5, 14, "in"], "us american contract", 612, 1008, true),
  make("Square", [210, 210, "mm"], "post picture social", 595.28, 595.28),
  make("Slide", [16, 9, ""], "presentation screen talk video", 960, 540),
  make("Story", [9, 16, ""], "phone social status", 540, 960),
  make("Card", [85, 55, "mm"], "business visiting name", 240.94, 155.91),
];

/** "210 × 297 mm", or "16 : 9" for a screen. */
export const sidesOf = ({ sides: [a, b, unit] }: PageSize, landscape = false) => (landscape ? [b, a] : [a, b]).join(unit ? " × " : " : ") + (unit && ` ${unit}`);

const near = (a: number, b: number) => Math.abs(a - b) < 1;
/** What people call a page of this size: "A4", "A5 landscape", or "210 × 80 mm". */
export function sizeName(w: number, h: number, t = (words: string) => words): string {
  const known = SIZES.find((one) => (near(one.w, w) && near(one.h, h)) || (near(one.w, h) && near(one.h, w)));
  if (!known) return `${Math.round(w / MM)} × ${Math.round(h / MM)} mm`;
  return near(known.w, w) ? known.name : `${known.name} ${t(w > h ? "landscape" : "portrait")}`;
}

/** Such a page without anything on it. */
export const emptyPage = (size: PageSize["size"], landscape = false) => ({ size, ...(landscape ? { landscape } : {}), elements: [] });
export const inPoints = (mm: number) => Math.round(mm * MM * 100) / 100;
