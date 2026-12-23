/** The examples in the folder `examples/`: `<id>.template.json`, `<id>.data.json` and the files that they use. The first one opens on a first visit. `size` is the first page in points, when it is not an upright A4. */
const INTER = "fonts/Inter-Regular.ttf";

export const EXAMPLES: { id: string; name: string; note: string; size?: [number, number]; files: string[] }[] = [
  { id: "report", name: "Report", note: "A picture, and a chart from lists of numbers", files: [INTER] },
  { id: "year", name: "Year in numbers", note: "Three graphs and a table from the same rows", files: [] },
  { id: "parts", name: "Parts list", note: "A drawing, and a table over three pages", files: [INTER] },
  { id: "certificate", name: "Certificate", note: "A line pattern, and text for high marks only", files: [] },
  { id: "letter", name: "Letter", note: "Write it here, with bold words and lists", files: [] },
  { id: "badges", name: "Name badges", note: "Every name gets its own signal flag", files: [] },
  { id: "poster", name: "Poster", note: "Two boats, one lantern, three inks", size: [841.89, 1190.55], files: [] },
  { id: "menu", name: "Menu", note: "Dishes from lists, prices on a fishing line", size: [419.53, 595.28], files: [] },
  { id: "ticket", name: "Ticket", note: "One bar for each minute at sea", size: [595.28, 226.77], files: [] },
  { id: "course", name: "Booklet", note: "Four pages, held together by one rope", size: [595.28, 419.53], files: [INTER] },
  { id: "card", name: "Invitation", note: "The last word pushes the boat", size: [419.53, 297.64], files: [] },
];
