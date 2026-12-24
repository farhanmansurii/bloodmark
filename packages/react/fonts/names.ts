/** How the families of Google Fonts, their weights and their files are called. */

export const WEIGHTS: Record<number, string> = { 100: "Thin", 200: "Extra Light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semi Bold", 700: "Bold", 800: "Extra Bold", 900: "Black" };

export const idOf = (family: string) => family.toLowerCase().replace(/ /g, "-");
/** The whole font as a TrueType file. The files for web pages are cut into pieces, and `₹` is in another piece than `A`. */
export function fileOf(family: string, weight: number): string {
  const name = `${weight}${WEIGHTS[weight].replace(" ", "")}`;
  return `https://cdn.jsdelivr.net/npm/@expo-google-fonts/${idOf(family)}/${name}/${family.replace(/ /g, "")}_${name}.ttf`;
}
/** A small file with the Latin letters, to show the name of the family in its own look. */
export const sampleOf = (family: string, weight: number) => `https://cdn.jsdelivr.net/fontsource/fonts/${idOf(family)}@latest/latin-${weight}-normal.woff2`;

/** The name of a font in a document. The engine finds the bold letters of `Inter` as `Inter Bold`. */
export const fontName = (family: string, weight: number) => (weight === 400 ? family : `${family} ${WEIGHTS[weight]}`);
/** `Inter Semi Bold` is the family Inter in the weight 600. */
export function readName(font: string): { family: string; weight: number } {
  const found = Object.entries(WEIGHTS).filter(([, name]) => font.endsWith(` ${name}`)).sort((a, b) => b[1].length - a[1].length)[0];
  return found ? { family: font.slice(0, -found[1].length - 1), weight: Number(found[0]) } : { family: font, weight: 400 };
}

export type Kind = "s" | "r" | "d" | "h" | "m";
export type Family = { name: string; kind: Kind; weights: number[]; scripts: string };
/** What people type when they look for a script. */
const ALSO: Record<string, string> = { devanagari: "hindi marathi nepali", bengali: "bangla assamese", gurmukhi: "punjabi", oriya: "odia", "chinese-simplified": "mandarin", "chinese-traditional": "mandarin" };
export const readList = (lines: string): Family[] => lines.split("\n").map((line) => {
  const [name, kind, weights, scripts] = line.split("|");
  return { name, kind: kind as Kind, weights: [...weights].map((one) => Number(one) * 100), scripts: scripts.split(" ").flatMap((one) => [one, ALSO[one] ?? []]).join(" ") };
});
/** The families for what someone typed. Names that begin with it come first. */
export function findFamilies(list: Family[], typed: string, kind: Kind | ""): Family[] {
  const wanted = typed.trim().toLowerCase();
  const rank = ({ name, scripts }: Family) => { const at = name.toLowerCase().indexOf(wanted); return at === 0 ? 0 : at > 0 ? 1 : wanted.length > 2 && scripts.includes(wanted) ? 2 : 3; };
  const fits = list.filter((one) => !kind || one.kind === kind);
  return wanted ? [0, 1, 2].flatMap((place) => fits.filter((one) => rank(one) === place)) : fits;
}
