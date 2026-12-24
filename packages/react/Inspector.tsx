/** The right panel: the selected elements, or the page when nothing is selected. */

import type { ReactNode } from "react";
import { newId } from "@bloodmark/editor";
import { Icon, Menu } from "./ui";
import { ColorField } from "./ColorField";
import { ExportButton } from "./ExportButton";
import { Group } from "./fields";
import { MM, number } from "./geometry.ts";
import { Groups } from "./groups";
import { blockAround } from "./insert/make.ts";
import { useNow, useSession, useView } from "./session.ts";

export function Inspector({ notice, actions }: { notice?: string; actions?: ReactNode }) {
  const session = useSession();
  const { t } = session;
  const selection = useNow((s) => s.selection);
  // The place of an element is known when the pages are drawn.
  useNow((s) => s.doc);
  useNow((s) => s.ready);
  // Someone who types in a block still works on the block.
  const block = selection.length === 1 && blockAround(session.now.doc, selection[0]);
  const els = block ? [block] : session.elements(selection);
  return (
    <section className="ed-panel ed-inspector" aria-label={t("Properties")}>
      <header className="ed-top">{actions}{session.plugins.flatMap((plugin) => plugin.menus ?? []).map(({ label, icon, actions }) => <Menu key={label} label={t(label)} square items={[{ title: t(label) }, ...actions.map((action) => ({ label: t(action.label), icon: action.icon, onSelect: () => session.act(action.id) }))]}><Icon name={icon} /></Menu>)}<span className="ed-gap" /><ExportButton /></header>
      <div className="ed-body">{els.length ? <Groups els={els} /> : <Nothing notice={notice} />}</div>
    </section>
  );
}

function Nothing({ notice }: { notice?: string }) {
  const session = useSession();
  const { t } = session;
  const doc = useNow((s) => s.doc);
  const page = Math.min(useView((v) => v.page), doc.pages.length - 1);
  const problems = useNow((s) => s.problems);
  const empty = doc.pages.every((one) => !one.elements.length);
  const { w, h } = session.sizeOf(doc.pages[page]);
  const { size } = doc.pages[page];
  // The colour of the paper is an element that fills the page behind all others.
  const [first] = doc.pages[page].elements;
  const paper = first?.type === "rect" && number(first.x) <= 0 && number(first.y) <= 0 && number(first.w) >= w - 1 && number(first.h) >= h - 1 ? first : null;
  function paint(fill: string, done: boolean) {
    if (paper) session.change(fill === "none" ? [{ op: "delete", ids: [paper.id!] }] : [{ op: "patch", id: paper.id!, patch: { fill } }], done);
    else if (fill !== "none") {
      const id = newId("rect");
      session.change([{ op: "add", page, element: { type: "rect", id, x: 0, y: 0, w, h, fill } }, { op: "reorder", id, dir: "back" }], done);
    }
  }
  return (
    <>
      <Group title={doc.pages.length > 1 ? `${t("Page")} ${page + 1} ${t("of")} ${doc.pages.length}` : t("Page")} tail={<span className="ed-dim">{typeof size === "string" && `${size}, `}{Math.round(w / MM)} × {Math.round(h / MM)} mm</span>}>
        <ColorField key={page} name={t("Paper")} label={t("Colour of the paper")} none={t("White")} value={paper ? paper.fill : "#ffffff"} onChange={paint} />
      </Group>
      <div className="ed-hint">
        <p>{t(empty ? "Pick a tool below the page to add the first element." : "Click something on the page to change it. Drag it to move it.")}</p>
        {notice && <p>{notice}</p>}
      </div>
      {problems.length > 0 && (
        <Group title={t(problems.length === 1 ? "1 problem" : "Problems")}>
          <ul className="ed-problems">
            {problems.map((problem, i) => {
              const id = session.about(problem);
              return (
                <li key={i}>
                  <button type="button" data-level={problem.level} disabled={!id} onClick={() => { session.select([id!]); session.show(id!); }}>
                    <Icon name={problem.level === "error" ? "problem" : "warning"} />
                    <span>{problem.message}{problem.hint && <small>{problem.hint}</small>}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Group>
      )}
    </>
  );
}
