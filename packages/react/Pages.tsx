/** The tab Pages: all pages as pictures. */

import { Thumbs } from "./pages/Thumbs";
import { useNow, useSession, useSettled } from "./session.ts";
import { Button, IconButton } from "./ui";

/** Every page keeps to this box. All have the same scale, so a small page looks small. */
const ROOM = { w: 176, h: 208 };

export function Pages() {
  const session = useSession();
  const { t } = session;
  const { pages } = useSettled();
  useNow((s) => s.ready);
  const sizes = pages.map(session.sizeOf);
  const scale = Math.min(ROOM.w / Math.max(...sizes.map((size) => size.w)), ROOM.h / Math.max(...sizes.map((size) => size.h)));
  return (
    <div className="ed-pages">
      <Thumbs kind="list" scale={scale} />
      <footer>
        <Button icon="plus" onClick={() => session.pages.add()}>{t("Add a page")}</Button>
        <IconButton label={t("All pages at a glance")} icon="grid" disabled={pages.length < 2} onClick={() => session.pages.spread()} />
      </footer>
    </div>
  );
}
