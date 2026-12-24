/** Files that come in and go out. */

import { formatJson } from "@bloodmark/core";
import { toast } from "./ui";
import { pickFiles } from "./files.ts";
import type { Session } from "./session.ts";

export const fileName = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").trim() || "document";
export const inBytes = (count: number) => (count < 1e6 ? `${Math.max(1, Math.round(count / 1000))} KB` : `${(count / 1e6).toFixed(1)} MB`);

/** Gives a file to people. Returns its address, to open it from here. */
export function save(name: string, content: Blob): string {
  const url = URL.createObjectURL(content);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
  return url;
}

export function saveJson(session: Session) {
  const file = `${fileName(session.now.name)}.json`;
  save(file, new Blob([formatJson(session.document)], { type: "application/json" }));
  toast(file, { note: session.t("Open it here again to go on.") });
}

/** Shows other work, and offers the way back to the work from before. */
export async function instead(session: Session, next: () => Promise<string | null>) {
  const before = { id: session.versions.id, doc: session.document, name: session.now.name, empty: session.isEmpty };
  const wrong = await next();
  if (wrong) return void toast(session.t("This file did not open"), { note: wrong, tone: "problem" });
  session.changed();
  if (before.empty) return;
  const back = () => { session.versions.next = before.id; void session.open(before.doc, before.name).then(() => session.changed()); };
  toast(session.isEmpty ? session.t("New document") : `${session.t("Opened")} ${session.now.name}`, { action: { label: session.t("Go back"), run: back } });
}

/** Opens a document, or a file of a kind that a plugin reads. */
export const openFile = (session: Session, file: File) => instead(session, async () => {
  const reader = session.plugins.flatMap((plugin) => plugin.readers ?? []).find(({ fits }) => fits(file));
  try {
    return await session.open(reader ? await reader.read(file) : await file.text(), file.name.replace(/(?:(?:\.(?:template|document))?\.json|\.\w+)$/i, ""));
  } catch (error) {
    return (error as Error).message;
  }
});
export async function openJson(session: Session) {
  const [file] = await pickFiles([".json,application/json", ...session.plugins.flatMap((plugin) => plugin.readers ?? []).map(({ accept }) => accept)].join());
  if (file) await openFile(session, file);
}
