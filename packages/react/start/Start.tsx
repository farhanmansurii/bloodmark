/** The desk before work: the documents of this browser, empty pages, and designs. The papers have one scale, so a ticket is small next to a letter. */

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { NumberInput } from "../fields";
import { useNow, useSession } from "../session.ts";
import { Button, grow, IconButton, Papers, Pop, Standing, Tabs } from "../ui";
import { beginEmpty, beginWith, documentOf, goOn, type Design } from "./begin.ts";
import { inPoints, sidesOf, sizeName, SIZES } from "./sizes.ts";
import { Works } from "./Works";

export function Start({ brand }: { brand?: ReactNode }) {
  return useNow((s) => s.window === "start") ? <Desk brand={brand} /> : null;
}

function Desk({ brand }: { brand?: ReactNode }) {
  const session = useSession();
  const { t, designs, versions } = session;
  const dialog = useRef<HTMLDialogElement>(null);
  const [landscape, setLandscape] = useState(false);
  const close = () => session.store.set({ window: null });
  useLayoutEffect(() => {
    const own = dialog.current!;
    own.showModal();
    return () => own.close();
  }, []);

  /** The paper that people take becomes the page. */
  const take = (paper: HTMLElement, begin: () => unknown) =>
    void grow(paper, () => session.root.querySelector(".ed-paper"), () => { flushSync(close); return begin(); }).then(() => session.desk.focus());

  return (
    <dialog ref={dialog} className="ed-begin" aria-label={t("New document")} onClose={close} onKeyDown={(e) => e.stopPropagation()}>
      {versions.on && <Works brand={brand} onTake={(paper, work) => (work ? take(paper, () => goOn(session, work)) : close())} />}
      <div className="ed-papers">
        <header>
          <h2>{t("New document")}</h2>
          <IconButton label={t("Close")} shortcut="Esc" icon="close" onClick={close} />
        </header>
        <section>
          <header>
            <h3>{t("Empty page")}</h3>
            <Tabs label={t("How the page lies")} value={landscape ? "landscape" : "portrait"} onChange={(way) => setLandscape(way === "landscape")} options={[{ value: "portrait", label: t("Portrait") }, { value: "landscape", label: t("Landscape") }]} />
          </header>
          <Papers label={t("Empty page")} className="ed-sizes">
            {SIZES.map((one) => {
              // A screen has only one way up.
              const turned = landscape && one.h > one.w && one.sides[2] !== "";
              return <Standing key={one.id} name={one.name} note={sidesOf(one, turned)} size={[one.w, one.h]} turned={turned} focus={one.id === "a4"} onTake={(paper) => take(paper, () => beginEmpty(session, one.size, turned))} />;
            })}
            <OwnSize onTake={(paper, size) => take(paper, () => beginEmpty(session, size))} />
          </Papers>
        </section>
        {designs.length > 0 && (
          <section>
            <header><h3>{t("Designs")}</h3></header>
            <Papers label={t("Designs")}>
              {designs.map((design) => <Drawn key={design.id} design={design} onTake={(paper) => void documentOf(design).catch(() => undefined).then(() => take(paper, () => beginWith(session, design)))} />)}
            </Papers>
          </section>
        )}
      </div>
    </dialog>
  );
}

function Drawn({ design, onTake }: { design: Design; onTake: (paper: HTMLElement) => void }) {
  const session = useSession();
  const { t } = session;
  const { name, size = [595.28, 841.89] } = design;
  // A poster stands only a little above the others, or it takes the whole shelf.
  const share = Math.min(1, 900 / Math.max(...size));
  const [pages, setPages] = useState(1);
  const draw = async () => {
    const doc = await documentOf(design);
    setPages(doc.pages.length);
    return session.cover(doc);
  };
  return <Standing name={name} note={[sizeName(...size, t), pages > 1 && `${pages} ${t("pages")}`].filter(Boolean).join(", ")} size={[size[0] * share, size[1] * share]} draw={draw} onTake={onTake} />;
}

/** A page as people type it, in millimetres. The dashed paper shows its proportion. */
function OwnSize({ onTake }: { onTake: (paper: HTMLElement, size: [number, number]) => void }) {
  const { t } = useSession();
  const [[w, h], set] = useState<[number, number]>([200, 200]);
  const paper = useRef<HTMLSpanElement>(null);
  const long = Math.max(w, h);
  const face = <><span ref={paper} className="bm-small" style={{ "--w": (w / long) * 595, "--h": (h / long) * 595 } as object} /><b>{t("Own size")}</b><small>{w} × {h} mm</small></>;
  return (
    <Pop label={t("Own size")} face={face} className="bm-standing">
      {(leave) => (
        <form className="ed-own" onSubmit={(e) => { e.preventDefault(); leave(); onTake(paper.current!, [inPoints(w), inPoints(h)]); }}>
          <label className="ed-well"><span>{t("Width")}</span><NumberInput label={t("Width")} value={w} unit=" mm" min={10} max={5000} focus onChange={(next) => set([next, h])} /></label>
          <label className="ed-well"><span>{t("Height")}</span><NumberInput label={t("Height")} value={h} unit=" mm" min={10} max={5000} onChange={(next) => set([w, next])} /></label>
          <Button kind="primary" type="submit">{t("Use this size")}</Button>
        </form>
      )}
    </Pop>
  );
}
