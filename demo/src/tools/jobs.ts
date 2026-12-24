/**
 * Everything that the PDF tools can do. A new tool is one entry here: it then has a card on the first page, and a place in the menu and in the search of the editor.
 * `run` gets the desk after the files are open.
 */

import type { IconName } from "@bloodmark/react/ui";

/** What a tool can ask of the desk. All of it works on the pages that are open. */
export type Desk = {
  edit(): unknown; template(): unknown;
  /** Opens the first page to write, sign or black out. */
  mark(): unknown;
  ask(what: "numbers" | "watermark" | "lock"): unknown;
  save(as?: "small"): unknown;
  split(): unknown; pictures(): unknown; text(kind: "txt" | "md"): unknown;
};
export type Job = {
  id: string; name: string; says: string; icon: IconName;
  /** More words that people search for. */
  words: string;
  /** It takes several files. */
  many?: boolean;
  /** It also takes pictures. */
  photos?: boolean;
  /** It has no use for the pages of the editor. */
  own?: boolean;
  /** Nothing: the desk is all that it needs. */
  run?: (desk: Desk) => unknown;
};

export const JOBS: Job[] = [
  { id: "edit", name: "Edit by hand", says: "Click a text and type. Move or delete anything.", icon: "pencil", words: "change write", own: true, run: (desk) => desk.edit() },
  { id: "order", name: "Merge and sort pages", says: "Join files, move, turn and remove pages.", icon: "layers", words: "join combine merge order rotate delete reorder", many: true, photos: true },
  { id: "sign", name: "Sign or write", says: "Draw your name, or type on a page.", icon: "signature", words: "signature fill form", run: (desk) => desk.mark() },
  { id: "small", name: "Make it smaller", says: "For mail and for forms with a limit.", icon: "fit", words: "compress size reduce", run: (desk) => desk.save("small") },
  { id: "split", name: "Split", says: "Each page becomes its own PDF.", icon: "copy", words: "separate extract pages", run: (desk) => desk.split() },
  { id: "photos", name: "Pictures to PDF", says: "Each photo becomes a page.", icon: "image", words: "jpg png photo convert scan", many: true, photos: true, own: true },
  { id: "pictures", name: "PDF to pictures", says: "Sharp PNG files, one for each page.", icon: "eye", words: "jpg png image convert", run: (desk) => desk.pictures() },
  { id: "text", name: "Take out the text", says: "As Markdown, for notes and for AI.", icon: "text", words: "word extract copy markdown convert", run: (desk) => desk.text("md") },
  { id: "black-out", name: "Black out", says: "What you cover is gone for good.", icon: "eye-off", words: "redact hide remove private", run: (desk) => desk.mark() },
  { id: "numbers", name: "Page numbers", says: "On every page, where you want them.", icon: "numbers", words: "count", run: (desk) => desk.ask("numbers") },
  { id: "watermark", name: "Watermark", says: "A word across every page.", icon: "drop", words: "stamp draft copy", run: (desk) => desk.ask("watermark") },
  { id: "lock", name: "Lock", says: "Nobody opens it without the password.", icon: "lock", words: "password protect encrypt", run: (desk) => desk.ask("lock") },
  { id: "unlock", name: "Unlock", says: "Save it without the password you know.", icon: "unlock", words: "password remove decrypt", own: true, run: (desk) => desk.save() },
  { id: "template", name: "Make a template", says: "An old invoice becomes a form to fill.", icon: "blocks", words: "invoice form fill data", run: (desk) => desk.template() },
];
