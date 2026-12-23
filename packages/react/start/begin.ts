/** The ways into a document: an empty page, a design, or a document that this browser kept. */

import type { Doc } from "@bloodmark/editor";
import { putFiles } from "../files.ts";
import { read, type Work } from "../pages/room.ts";
import { instead } from "../save.ts";
import type { Session } from "../session.ts";
import { emptyPage, SIZES, type PageSize } from "./sizes.ts";

/** A finished page that people can begin with. An app gives its own to the editor. */
export type Design = {
  /** Also its name for agents: `bloodmark.run("new-from", "ticket")`. */
  id: string;
  name: string;
  /** Width and height of its first page in points, so that nothing jumps when its picture arrives. A4 without it. */
  size?: [number, number];
  load: () => Promise<Doc>;
};

const loads = new WeakMap<Design, Promise<Doc>>();
/** Loads a design once, for its picture and for the document. */
export function documentOf(design: Design): Promise<Doc> {
  if (!loads.has(design)) loads.set(design, design.load().catch((cause) => { loads.delete(design); throw cause; }));
  return loads.get(design)!;
}

export const beginEmpty = (session: Session, size: PageSize["size"], landscape?: boolean) =>
  instead(session, () => session.open({ version: 1, kind: "document", pages: [emptyPage(size, landscape)] }, session.t("Untitled")));

export async function beginWith(session: Session, design: Design) {
  let doc: Doc;
  try {
    doc = await documentOf(design);
  } catch {
    return session.say({ icon: "problem", text: session.t("This design did not load. Check the connection and try again.") });
  }
  await instead(session, () => session.open(doc, design.name));
}

/** Goes on with a document of this browser, with its own versions. */
export async function goOn(session: Session, { id, name }: Work) {
  const kept = await read(id);
  if (!kept) return;
  session.versions.next = id;
  await instead(session, () => session.open(putFiles(kept.doc, kept.files), name));
}

const LANDSCAPE = " landscape";
/** Everything to begin with, for the search and for agents. */
export const beginnings = ({ designs, t }: Session) => [
  ...designs.map(({ id, name }) => ({ value: id, label: name })),
  ...SIZES.flatMap(({ id, name, w, h }) => [{ value: id, label: `${t("Empty")} ${name}` }, ...(h > w ? [{ value: id + LANDSCAPE, label: `${t("Empty")} ${name} ${t("landscape")}` }] : [])]),
];
export function begin(session: Session, what: string) {
  const design = session.designs.find(({ id }) => id === what);
  if (design) return beginWith(session, design);
  const size = SIZES.find(({ id }) => id === what.replace(LANDSCAPE, ""));
  if (size) return beginEmpty(session, size.size, what.endsWith(LANDSCAPE));
}
