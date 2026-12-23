/** The left panel: whose tool this is, what people can put on a page, the elements of the page in front, and all pages. */

import { useId, useRef, type ReactNode } from "react";
import { Icon, Mark, Menu, Tabs } from "./ui";
import { Elements } from "./Elements";
import { Insert } from "./insert/Insert";
import { Pages } from "./Pages";
import { openJson, saveJson } from "./save.ts";
import { useNow, useSession, type SideTab } from "./session.ts";

/** `id` makes it a window of its own that a button opens, for when there is no room for it beside the pages. */
export function Side({ id, brand }: { id?: string; brand?: ReactNode }) {
  const session = useSession();
  const { t } = session;
  const tab = useNow((s) => s.side);
  const count = useNow((s) => s.doc.pages.length);
  const wrong = useNow((s) => s.problems.some((problem) => problem.level === "error"));
  const body = useId();
  const panel = useRef<HTMLElement>(null);
  return (
    <section className="ed-panel ed-side" ref={panel} id={id} popover={id ? "auto" : undefined} aria-label={t("Insert, elements and pages")}>
      <header className="ed-top">
        <div className="ed-brand"><Mark size={18} off={wrong} />{brand}</div>
        <Menu
          label={t("More")} square align="end"
          items={[
            { label: t("New document"), icon: "file-plus", onSelect: () => { if (id) panel.current!.hidePopover(); session.act("new"); } },
            { label: t("Open a document"), icon: "upload", onSelect: () => void openJson(session) },
            { label: t("Save a copy as JSON"), icon: "file", note: t("With its images, to open it here again."), onSelect: () => saveJson(session) },
            ...(session.versions.on ? [{ label: t("Versions"), icon: "clock" as const, onSelect: () => { if (id) panel.current!.hidePopover(); session.versions.open(true); } }] : []),
            ...(matchMedia("(any-pointer: fine)").matches ? [{ label: t("All keys"), icon: "keyboard" as const, shortcut: "?", onSelect: () => { if (id) panel.current!.hidePopover(); session.act("keys"); } }] : []),
          ]}
        ><Icon name="more" /></Menu>
      </header>
      <div className="ed-tabs">
        <Tabs
          kind="line" label={t("What to show")} value={tab} controls={`${body}-${tab}`} onChange={(side) => session.store.set({ side: side as SideTab })}
          options={[{ value: "insert", label: t("Insert") }, { value: "elements", label: t("Elements") }, { value: "pages", label: count > 1 ? `${t("Pages")} (${count})` : t("Pages") }]}
        />
      </div>
      {/* Its many pictures stay drawn, and its place stays where people left it. */}
      <div className="ed-body" id={`${body}-insert`} role="tabpanel" aria-label={t("Insert")} hidden={tab !== "insert"}><Insert /></div>
      {tab !== "insert" && <div className="ed-body" id={`${body}-${tab}`} role="tabpanel" aria-label={t(tab === "elements" ? "Elements" : "Pages")}>{tab === "elements" ? <Elements /> : <Pages />}</div>}
    </section>
  );
}
