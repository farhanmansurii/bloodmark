import { IconButton, Menu, mod } from "./ui";
import { FULL } from "./desk.ts";
import { usePages } from "./pages/list.ts";
import { useNow, useSession, useView } from "./session.ts";

export function Zoom() {
  const session = useSession();
  const { t, desk } = session;
  const scale = useView((v) => v.scale);
  const fit = useView((v) => v.fit);
  const spread = usePages(session, (s) => s.spread);
  const several = useNow((s) => s.doc.pages.length > 1);
  const percent = `${Math.round((scale / FULL) * 100)}%`;
  const size = (label: string, to: number | "page" | "width", checked: boolean) => ({ label, checked: checked && !spread, onSelect: () => { session.pages.spread(false); desk.zoomTo(to); } });
  const share = (part: number) => size(`${part}%`, part / 100, !fit && percent === `${part}%`);
  return (
    <div className="ed-zoom">
      <IconButton label={t("Zoom out")} shortcut={`${mod}-`} icon="minus" disabled={spread} onClick={() => session.act("zoom-out")} />
      <Menu
        label={`${spread ? t("All pages") : percent}. ${t("Size of the pages")}`}
        items={[
          size(t("Whole page"), "page", fit === "page"), size(t("Fit width"), "width", fit === "width"),
          ...(several ? [{ label: t("All pages"), checked: spread, onSelect: () => session.pages.spread(true) }] : []),
          "-", share(50), share(100), share(200),
        ]}
      ><span className="ed-percent">{spread ? t("All pages") : percent}</span></Menu>
      <IconButton label={t("Zoom in")} shortcut={`${mod}+`} icon="plus" onClick={() => session.act("zoom-in")} />
      {several && <IconButton label={t("All pages at a glance")} icon="grid" aria-pressed={spread} onClick={() => session.act("all-pages")} />}
    </div>
  );
}
