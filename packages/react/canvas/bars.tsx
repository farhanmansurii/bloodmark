/** What stands in the bar. Every part that fits the selection shows, in this order. The head of `Bar.tsx` says how to add one. */

import type { Element } from "@bloodmark/editor";
import { isGroup } from "../draw.ts";
import { MM, number } from "../geometry.ts";
import { blockAround, keptOf } from "../insert/make.ts";
import { isShape } from "../insert/shapes.ts";
import { ShapeGrid } from "../insert/ChangeShape";
import { useSession, type Session } from "../session.ts";
import { TABLE_BAR } from "../table/bar";
import { Act, ActColor, ActNumber, ActRow, ActSlide, ActSteps, BarPop, Try, type BarPart } from "./controls";

const all = (...types: string[]) => (els: Element[]) => els.every((el) => types.includes(el.type));

export const BARS: BarPart[] = [
  { id: "up", when: (els, session) => Boolean(session.framesOf([els[0].id!])[0]?.group) && !blockAround(session.now.doc, els[0].id!), body: () => <Act id="out" words="Group" /> },
  { id: "shape", when: all("rect", "ellipse", "circle", "star", "path", "polygon"), body: Shape },
  { id: "line", when: all("line"), body: () => <ActColor id="color" look="ring"><Thickness /></ActColor> },
  { id: "image", when: all("image"), body: () => <Act id="replace-image" words="Replace" /> },
  { id: "text", when: all("text"), body: Text },
  TABLE_BAR,
  { id: "code", when: all("qr", "barcode"), body: () => <ActColor id="color" /> },
  { id: "block", when: (els) => els.length === 1 && isGroup(els[0]) && keptOf(els[0]) !== null, body: () => <><ActColor id="color" /><Act id="inside" words="Change" /></> },
  { id: "group", when: (els) => els.length === 1 && isGroup(els[0]) && !keptOf(els[0]), body: () => <><Act id="inside" words="Open" /><Act id="ungroup" words="Ungroup" /></> },
  { id: "several", when: (els) => els.length > 1, body: Several },
];

/** The parts for a selection. Something locked can only be unlocked, and something hidden can only come back. */
export function barOf(els: Element[], session: Session): BarPart[] {
  const ids = els.map((el) => el.id!);
  if (session.isLocked(ids) || session.isHidden(ids)) return [{ id: "still", when: () => true, body: () => <><Act id="unlock" words="Unlock" /><Act id="unhide" words="Show" /></> }];
  return [...BARS, ...session.plugins.flatMap((plugin) => plugin.bar ?? [])].filter((part) => part.when(els, session));
}

const Thickness = () => <ActSlide id="thickness" name="Thickness" most={12} />;

function Shape({ els }: { els: Element[] }) {
  const { t } = useSession();
  // At the most, two corners make a half circle.
  const most = Math.min(...els.flatMap((el) => [number(el.w, number(el.width)), number(el.h, number(el.height))])) / 2 / MM;
  return (
    <>
      <ActColor id="fill" />
      <ActColor id="outline" look="ring"><Thickness /></ActColor>
      {els.every((el) => el.type === "rect") && <BarPop label={t("Round corners")} icon="corner"><div className="ed-card"><ActSlide id="corners" name="Round corners" most={most} grain={0.1} /></div></BarPop>}
      {els.every(isShape) && <BarPop label={t("Change the shape")} icon="replace">{(close) => <ShapeGrid close={close} />}</BarPop>}
    </>
  );
}

function Text() {
  const session = useSession();
  const align = ["left", "center", "right"].find((to) => session.actions.find(({ id }) => id === `text-${to}`)?.on?.(session)) ?? "left";
  return (
    <>
      <ActSteps id="size" less="smaller" more="larger" />
      <Act id="bold" />
      <ActColor id="color" look="letter" />
      <BarPop label={session.t("Align")} icon={`align-${align as "left"}`}><ActRow label="Align" ids={["text-left", "text-center", "text-right"]} /></BarPop>
    </>
  );
}

/** What several elements can do together. */
function Several({ els }: { els: Element[] }) {
  const { t } = useSession();
  return (
    <>
      <BarPop label={t("Line up")} icon="edge-left"><ActRow label="Line up" ids={["align-left", "align-center", "align-right", "align-top", "align-middle", "align-bottom", ...(els.length > 2 ? ["space-across", "space-down"] : [])]} /></BarPop>
      <Try id="tidy" />
      <ActNumber id="gap-across" />
      <ActNumber id="gap-down" />
      <Act id="group" />
    </>
  );
}
