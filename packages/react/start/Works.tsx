/** The documents that this browser keeps, the newest first. */

import { useEffect, useState, type ReactNode } from "react";
import { newId } from "@bloodmark/editor";
import { allWorks, forget, read, saveWork, type Work } from "../pages/room.ts";
import { momentOf, Picture } from "../pages/VersionsPanel";
import { openJson } from "../save.ts";
import { useSession } from "../session.ts";
import { Button, Icon, Mark, Menu, toast } from "../ui";

/** Deleted a moment ago. They leave the browser together with the message that offers them back. */
const going = new Set<string>();

/** `onTake` gets no work for the document that is open already. */
export function Works({ brand, onTake }: { brand?: ReactNode; onTake: (paper: HTMLElement, work: Work | null) => void }) {
  const session = useSession();
  const { t, versions, host: { locale } } = session;
  const [works, setWorks] = useState<Work[] | null>(null);
  // A design that somebody only looked at is not their document.
  const load = () => allWorks().then((all) => {
    const isOpen = (work: Work) => work.id === versions.id;
    setWorks([...all.filter(isOpen), ...all.filter((work) => work.touched && !isOpen(work) && !going.has(work.id))]);
  }, () => setWorks([]));
  useEffect(() => { void versions.flush().then(load); }, []);

  async function copy(work: Work) {
    const kept = await read(work.id);
    if (kept) await saveWork({ ...work, id: newId("work"), name: `${work.name}, ${t("copy")}`, time: Date.now(), touched: true }, kept);
    await load();
  }
  function remove(work: Work) {
    going.add(work.id);
    void load();
    const done = () => { going.delete(work.id); };
    toast(`${work.name} ${t("is deleted")}`, { action: { label: t("Undo"), run: () => { done(); void load(); } }, gone: () => void forget([work.id]).then(done, done) });
  }
  return (
    <section className="ed-panel ed-side ed-versions ed-works" aria-label={t("Your documents")}>
      <header className="ed-top"><div className="ed-brand"><Mark size={18} />{brand}</div></header>
      <div className="ed-body">
        <h2>{t("Your documents")}</h2>
        {works && works.every((work) => work.id === versions.id) && <p className="ed-hint">{t("What you change is kept here, in this browser.")}</p>}
        <ul>
          {works?.map((work) => {
            const isOpen = work.id === versions.id;
            return (
              <li key={work.id} data-chosen={isOpen || undefined}>
                <button type="button" className="ed-version" aria-current={isOpen || undefined} onClick={(e) => onTake(e.currentTarget.querySelector<HTMLElement>("img, .ed-shot")!, isOpen ? null : work)}>
                  <Picture blob={work.picture} />
                  <span><b>{work.name}</b><small>{isOpen ? t("Open now") : momentOf(work.time, locale)}{work.pages > 1 && `, ${work.pages} ${t("pages")}`}</small></span>
                </button>
                {!isOpen && (
                  <span className="ed-work-more">
                    <Menu label={`${t("More")}: ${work.name}`} square size="s" align="end" items={[{ label: t("Make a copy"), icon: "copy", onSelect: () => void copy(work) }, { label: t("Delete"), icon: "trash", onSelect: () => remove(work) }]}><Icon name="more" /></Menu>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <footer><Button icon="upload" onClick={() => { session.store.set({ window: null }); void openJson(session); }}>{t("Open a file...")}</Button></footer>
    </section>
  );
}
