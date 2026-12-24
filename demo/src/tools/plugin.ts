/** Brings PDFs into the editor, and takes the work of the editor to the other PDF tools. */

import type { Doc } from "@bloodmark/editor";
import type { Action, Plugin } from "@bloodmark/react";
import { handOver } from "../handoff";
import { byHand } from "./byhand";
import { JOBS } from "./jobs";

/** What waits on the desk of the tools. */
export type Sent = { name: string; job: string; pdf: string; /** It comes from the landing page, not from the editor. */ home?: true };
const toBase64 = (bytes: Uint8Array) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
});

const actions: Action[] = JOBS.filter((job) => !job.own).map((job) => ({
  id: `pdf-${job.id}`, label: job.name, group: "file", icon: job.icon, words: `pdf ${job.words}`,
  async run(session) {
    try {
      await handOver("bloodmark:tools", { name: session.now.name, job: job.id, pdf: await toBase64(await session.pdf()) } satisfies Sent, "tools.html");
    } catch (error) {
      session.say({ icon: "problem", text: (error as Error).message });
    }
  },
}));

export const pdfTools: Plugin = {
  name: "pdf-tools",
  menus: [{ label: "PDF tools", icon: "blocks", actions }],
  readers: [{
    accept: ".pdf,application/pdf",
    fits: (file) => /\.pdf$/i.test(file.name) || file.type === "application/pdf",
    async read(file) {
      const { run } = await import("./engine");
      const read = await run("read", new Uint8Array(await file.arrayBuffer()), true);
      if (read.ok === false) throw new Error("locked" in read && read.locked ? "It has a password. Open it with Unlock in the PDF tools first." : read.message);
      return byHand(read.document!) as unknown as Doc;
    },
  }],
};
