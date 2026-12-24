/** The pages on the desk, and everything that lies on them. */

import { useEffect, useLayoutEffect, useRef, type PointerEvent, type SyntheticEvent } from "react";
import { openFile } from "./save.ts";
import { Button } from "./ui";
import { Bar } from "./canvas/Bar";
import { addImage } from "./clipboard.ts";
import { openMenu } from "./canvas/Menu";
import { measure, point, press, rest, tap, twice } from "./gestures.ts";
import { Marks } from "./Marks";
import { Paper } from "./Paper";
import { Rulers } from "./Rulers";
import { useHistory } from "./pages/VersionsPanel";
import { TableMarks } from "./table/TableMarks";
import { Typing } from "./Typing";
import { useNow, useSession, useView } from "./session.ts";

export function Stage() {
  const session = useSession();
  const { t, desk } = session;
  const pages = useNow((s) => s.doc.pages);
  const ready = useNow((s) => s.ready);
  const tool = useNow((s) => s.tool);
  const copying = useNow((s) => s.acting === "copy");
  const empty = useNow((s) => s.ready && !s.acting && s.tool === "select" && s.doc.pages.every((page) => !page.elements.length));
  const past = useHistory((s) => s.shown !== null);
  const first = useView((v) => v.first);
  const last = useView((v) => v.last);
  const scroller = useRef<HTMLDivElement>(null);
  const sizes = pages.map((page) => ({ id: page.id!, ...session.sizeOf(page) }));

  useLayoutEffect(() => desk.attach(scroller.current!), []);
  // Another document has other papers. A paper without a place has no size.
  useLayoutEffect(() => desk.setPages(sizes), [sizes.map(({ id, w, h }) => `${id} ${w} ${h}`).join()]);

  // Alt shows distances, also when the pointer does not move.
  const spot = useRef<{ clientX: number; clientY: number } | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Alt" || !spot.current || event.repeat) return;
      point(session, { ...spot.current, altKey: event.type === "keydown", metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey });
      // Alone it would open the menu of the browser on Windows.
      if (session.now.guides.length) event.preventDefault();
    };
    addEventListener("keydown", onKey, { signal: stop.signal });
    addEventListener("keyup", onKey, { signal: stop.signal });
    addEventListener("blur", () => measure(session), { signal: stop.signal });
    return () => stop.abort();
  }, []);

  /** These parts of a page have their own keys and clicks. A version from before has none. */
  const isOwn = (event: SyntheticEvent) => past || Boolean((event.target as Element).closest(".ed-start, [data-words], [data-beside]"));

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    const page = (event.target as Element).closest<HTMLElement>(".ed-paper")?.dataset.page;
    if (page && !past) session.pages.only(Number(page));
    if (isOwn(event)) return;
    if (session.formula?.press(event.nativeEvent)) return;
    // The focus goes to the pages first. A field that is in use then saves what was typed, for the element that was selected.
    scroller.current!.focus({ preventScroll: true });
    if (event.pointerType === "touch" && event.isPrimary) rest(event.nativeEvent, () => openMenu(session, event.clientX, event.clientY, true));
    if (press(session, event.nativeEvent)) event.preventDefault();
  }
  return (
      <div
        className="ed-scroll" ref={scroller} tabIndex={0} role="group" aria-label={t("Pages")} data-tool={tool === "select" ? undefined : tool} data-copy={copying || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => {
          if (past) return;
          const isFree = !isOwn(e) && e.pointerType === "mouse" && !e.buttons;
          spot.current = isFree ? { clientX: e.clientX, clientY: e.clientY } : null;
          if (isFree) point(session, e);
          else if (!e.buttons) { session.hover(); measure(session); }
        }}
        onPointerLeave={() => { spot.current = null; if (!past) { session.hover(); measure(session); } }}
        onClick={(e) => { if (past) session.versions.hint(); else if ((e.nativeEvent as globalThis.PointerEvent).pointerType === "touch" && !session.now.menu && !isOwn(e) && !(e.target as Element).closest("[data-handle]")) tap(session, e.clientX, e.clientY); }}
        onDoubleClick={(e) => { if (!isOwn(e) && !session.formula) twice(session, e); }}
        onContextMenu={(e) => {
          // The words that someone types keep the menu of the browser, with its help for spelling.
          if ((e.target as Element).closest("[data-words]")) return;
          e.preventDefault();
          if (past) return;
          // A keyboard can have a key for the menu too.
          if (!desk.byHand) session.act("menu");
          else if (!isOwn(e) && !session.now.menu) openMenu(session, e.clientX, e.clientY, (e.nativeEvent as globalThis.PointerEvent).pointerType === "touch");
        }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
        onDrop={(e) => {
          e.preventDefault();
          const files = [...e.dataTransfer.files];
          const image = files.find((file) => file.type.startsWith("image/"));
          if (image) void addImage(session, image, desk.spot(e.clientX, e.clientY));
          else if (files[0]) void openFile(session, files[0]);
        }}
      >
        <div className="ed-space">
          <div className="ed-desk" data-ready={ready || undefined}>
            {pages.map((page, i) => {
              const near = i >= first && i <= last;
              return (
                <Paper key={page.id} index={i} count={pages.length} near={near}>
                  {near && <><Typing index={i} /><Rulers index={i} /><Marks index={i} /><TableMarks index={i} /><Bar index={i} /></>}
                  {empty && i === 0 && (
                    <div className="ed-start">
                      <h2>{t("Nothing on this page yet")}</h2>
                      <p>{t("Pick something on the left, or a tool below and draw on the page.")}</p>
                      <div><Button onClick={() => session.act("new")}>{t("See all designs")}</Button><Button kind="ghost" onClick={() => session.act("open")}>{t("Open a file...")}</Button></div>
                    </div>
                  )}
                </Paper>
              );
            })}
          </div>
        </div>
      </div>
  );
}
