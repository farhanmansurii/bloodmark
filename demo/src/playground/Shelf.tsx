import { useEffect, useRef, useState, type CSSProperties } from "react";
import { paintPage } from "@bloodmark/core";
import { Button, Icon } from "@bloodmark/react/ui";
import { EXAMPLES } from "./examples";
import { goBack, openFiles, startEmpty, tryExample } from "./open";
import "./shelf.css";
import { drawExample, settled } from "./store";
import { calm, look, show, useView } from "./view";

export const SHELF = "shelf";
const shelf = () => document.getElementById(SHELF)!;
export const openShelf = () => shelf().showPopover();
/** The small pages are ready before the shelf opens. */
export const prepareShelf = () => show({ shelf: true });

/** The first page of an example, drawn by the engine from the same files that a click opens. */
function Small({ id }: { id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let gone = false;
    drawExample(id).then((picture) => {
      if (gone || !picture || !canvas.current) return;
      const { w, h } = picture.pages[0];
      // At least two pixels for each one on the screen, because this picture grows when it opens.
      paintPage(canvas.current, picture, 0, 172 / Math.max(w, h), Math.max(2, devicePixelRatio));
      setShape({ w, h });
    }, () => undefined);
    return () => { gone = true; };
  }, [id]);
  return <span className="pg-small" data-ready={shape ? "" : undefined} style={shape ? ({ "--w": shape.w, "--h": shape.h } as CSSProperties) : undefined}><canvas ref={canvas} /></span>;
}

const paper = () => document.querySelector<HTMLElement>(".pg-paper");
const nextTurn = () => new Promise((next) => { setTimeout(next); });

/** The small page grows into the large one, so it is clear where it went. */
async function take(button: HTMLElement, start: () => Promise<unknown>) {
  const small = button.querySelector<HTMLElement>(".pg-small[data-ready]");
  if (!small || calm.matches || !document.startViewTransition) {
    shelf().hidePopover();
    return start();
  }
  const name = (element: HTMLElement | null, value: string) => element?.style.setProperty("view-transition-name", value);
  name(small, "sheet");
  shelf().dataset.instant = "";
  const move = document.startViewTransition(async () => {
    name(small, "none");
    shelf().hidePopover();
    await start();
    await nextTurn();
    name(paper(), "sheet");
  });
  await move.finished.catch(() => undefined);
  name(paper(), "none");
  delete shelf().dataset.instant;
}

/** The room for all small pages in one row, or in two when there are many. See `shelf.css`. */
const PAGES = EXAMPLES.length + 1;
const WIDTH = 24 + 144 * (PAGES > 7 ? Math.ceil(PAGES / 2) : PAGES);

/** Everything to start with: the examples as real pages, an empty page, own files, and the work from before. */
export function Shelf() {
  const wanted = useView((v) => v.shelf);
  const before = useView((v) => v.before);

  function place(open: boolean) {
    if (!open) return;
    prepareShelf();
    const button = document.querySelector(`[popovertarget="${SHELF}"]`)?.getBoundingClientRect();
    const { style } = shelf();
    const middle = button ? button.left + button.width / 2 : innerWidth / 2;
    const width = Math.min(WIDTH, innerWidth - 16);
    const left = Math.max(8, Math.min(middle - width / 2, innerWidth - width - 8));
    style.width = `${width}px`;
    style.top = `${button ? button.bottom + 6 : 58}px`;
    style.left = `${left}px`;
    style.setProperty("--from", button ? `${middle - left}px top` : "top");
  }
  const go = (run: () => unknown) => () => {
    shelf().hidePopover();
    void run();
  };
  return (
    <div id={SHELF} popover="auto" role="dialog" aria-label="Examples and files" className="bm-menu pg-shelf" onBeforeToggle={(e) => place(e.newState === "open")}>
      <div className="pg-shelf-pages">
        {EXAMPLES.map(({ id, name, note }) => (
          <button key={id} type="button" className="pg-shelf-page" onClick={(e) => void take(e.currentTarget, () => tryExample(id))}>
            <span className="pg-stand">{wanted ? <Small id={id} /> : <span className="pg-small" />}</span>
            <b>{name}</b>
            <small>{note}</small>
          </button>
        ))}
        <button type="button" className="pg-shelf-page" onClick={(e) => void take(e.currentTarget, async () => { await startEmpty(); await settled(); })}>
          <span className="pg-stand"><span className="pg-small" data-ready=""><Icon name="plus" /></span></span>
          <b>Start empty</b>
          <small>An empty page, for a design of your own</small>
        </button>
      </div>
      <footer>
        <Button kind="ghost" size="s" icon="upload" onClick={go(openFiles)}>Open files...</Button>
        {before.length > 0 && <Button kind="ghost" size="s" icon="undo" className="pg-shelf-back" onClick={go(() => goBack(look().before.at(-1)!))}>{`Go back to ${before.at(-1)!.name}`}</Button>}
        <a className="bm-btn" data-kind="ghost" data-size="s" href="docs.html">Guide</a>
      </footer>
    </div>
  );
}
