/** What people can change about an element, in a few groups. Only the groups that fit the selection show. */

import { Fragment, useState, type ComponentProps } from "react";
import { findElement, type Element } from "@bloodmark/editor";
import { Button, Icon, IconButton, Menu, mod, Slider } from "./ui";
import { ActNumber } from "./canvas/controls";
import { ColorField } from "./ColorField";
import { isGroup, kidsOf } from "./draw.ts";
import { Sign } from "./Elements";
import { bringFamily } from "./fonts/bring.ts";
import { FontPicker, useFamilies } from "./fonts/FontPicker";
import { readName, WEIGHTS } from "./fonts/names.ts";
import { pickFiles } from "./files.ts";
import { Choice, Group, NumberField, NumberInput, Options } from "./fields";
import { between, MM, number, type Edge, type Rect } from "./geometry.ts";
import { canTurn, gripOf, moveBy, sizeAll, sizeTo, turnOf, turnTo } from "./moves.ts";
import { BlockForm, BlockLook, CodeLook } from "./insert/Form";
import { blockOf, comesApart, makesHeight } from "./insert/make.ts";
import { ShapeField } from "./insert/ChangeShape";
import { isShape } from "./insert/shapes.ts";
import { kindOf, manyOf, nameOf, wordsOf } from "./names.ts";
import { rowsOf } from "./rows.ts";
import { boxAround, useNow, useSession, type Session } from "./session.ts";
import { setUnit, UNITS, useUnit, type Unit } from "./units.ts";
import { paragraphsOf, patchOf, retype } from "./words.ts";

type Props = { els: Element[] };

const SHAPES = ["rect", "ellipse", "circle", "star", "path", "polygon"];
/** Lengths that belong to a look are in millimetres. */
const LENGTH = { step: 1, grain: 0.5, digits: 1 };

/** The value that all elements share, `null` when they differ. */
export function shared<T>(els: Element[], read: (el: Element) => T): T | null {
  const [first, ...others] = els.map(read);
  return others.every((value) => JSON.stringify(value) === JSON.stringify(first)) ? first : null;
}
const inMm = (points: number | null) => (points === null ? null : points / MM);

function Place({ els }: Props) {
  const session = useSession();
  const { t } = session;
  const unit = useUnit();
  const [linked, setLinked] = useState(false);
  const { per, name: _, ...length } = UNITS[unit];
  const ids = els.map((el) => el.id!);
  const frames = session.framesOf(ids);
  if (!frames.length) return null;
  const [frame] = frames;
  const [one] = els;
  const single = els.length === 1;
  const box = boxAround(frames);
  const own = single ? gripOf(frame).box : box;
  const tall = !(single && makesHeight(session, one));
  const flat = !own.w || !own.h;
  const saved = () => session.savedFrames(ids);
  const move = (axis: "x" | "y") => (value: number, done: boolean) => {
    const by = value * per - boxAround(saved())[axis];
    session.change(moveBy(saved(), axis === "x" ? by : 0, axis === "y" ? by : 0), done);
  };
  const size = (side: "w" | "h") => (value: number, done: boolean) => {
    const from = saved();
    const to = (now: Rect) => {
      const by = linked && tall && !flat ? (value * per) / now[side] : 0;
      return by ? { ...now, w: now.w * by, h: now.h * by } : { ...now, [side]: value * per };
    };
    session.change(single ? sizeTo(from[0], to(gripOf(from[0]).box)) : sizeAll(from, boxAround(from), to(boxAround(from))), done);
  };
  const turn = (to: number, done = true) => session.change(turnTo(saved()[0], to), done);
  const least = (single ? (one.type === "line" ? 0 : 1) : 3) / per;
  const units = <Menu size="s" align="end" label={`${t("Unit")}: ${t(UNITS[unit].name)}`} items={Object.entries(UNITS).map(([id, { name }]) => ({ label: t(name), shortcut: id, checked: id === unit, onSelect: () => setUnit(id as Unit) }))}>{unit}<Icon name="down" size={12} /></Menu>;
  return (
    <Group title={t("Position and size")} tail={<div className="ed-unit">{units}</div>}>
      <Edges many={!single} />
      <div className="ed-place">
        <NumberField name="X" label={t("From the left edge of the page")} value={box.x / per} {...length} onChange={move("x")} />
        <span />
        <NumberField name="Y" label={t("From the top edge of the page")} value={box.y / per} {...length} onChange={move("y")} />
        <NumberField name="W" label={t("Width")} value={own.w / per} {...length} min={least} onChange={size("w")} />
        {tall && !flat ? <IconButton size="s" className="ed-linked" label={t("Keep width and height in proportion")} icon="link" aria-pressed={linked} onClick={() => setLinked(!linked)} /> : <span />}
        {/* The words of a text and the rows of a table make their own height. */}
        <NumberField name="H" label={t(tall ? "Height" : "The height follows from what is inside")} value={own.h / per} {...length} min={least} disabled={!tall} onChange={size("h")} />
        {single && canTurn(one) && (
          <>
            <NumberField name={<Icon name="rotate" size={14} />} label={t("Angle")} value={turnOf(one)} unit="°" digits={1} onChange={turn} />
            <span />
            <div className="ed-keys" role="group" aria-label={t("Turn")}>
              <IconButton size="s" label={t("Turn 90° to the left")} icon="turn-left" onClick={() => turn(turnOf(saved()[0].el) - 90)} />
              <IconButton size="s" label={t("Turn 90° to the right")} icon="turn-right" onClick={() => turn(turnOf(saved()[0].el) + 90)} />
            </div>
          </>
        )}
      </div>
      <Layers />
    </Group>
  );
}

export const EDGES: { edge: Edge; label: string }[] = [
  { edge: "left", label: "Left edges" }, { edge: "center", label: "Centres" }, { edge: "right", label: "Right edges" },
  { edge: "top", label: "Top edges" }, { edge: "middle", label: "Middles" }, { edge: "bottom", label: "Bottom edges" },
];
const SIDES: Record<Edge, string> = {
  left: "To the left side of the page", center: "To the centre of the page", right: "To the right side of the page",
  top: "To the top of the page", middle: "To the middle of the page", bottom: "To the bottom of the page",
};

/** Lines things up with each other, or one thing with the page. */
function Edges({ many }: { many: boolean }) {
  const session = useSession();
  const { t } = session;
  return (
    <div className="ed-keys" role="group" aria-label={t(many ? "Line up" : "Line up with the page")}>
      {EDGES.map(({ edge, label }, i) => <Fragment key={edge}>{i === 3 && <span className="ed-rule" />}<IconButton size="s" label={t(many ? label : SIDES[edge])} icon={`edge-${edge}`} onClick={() => session.align(edge)} /></Fragment>)}
    </div>
  );
}

/** What lies over what. */
function Layers() {
  const session = useSession();
  const { t } = session;
  return (
    <div className="ed-line-of ed-layers">
      <span className="ed-dim">{t("Layer")}</span>
      <div className="ed-keys" role="group" aria-label={t("Layer")}>
        <IconButton size="s" label={t("Send to the back")} shortcut="[" icon="back" onClick={() => session.order("back")} />
        <IconButton size="s" label={t("One step back")} shortcut={`${mod}[`} icon="backward" onClick={() => session.pass(-1)} />
        <IconButton size="s" label={t("One step forward")} shortcut={`${mod}]`} icon="forward" onClick={() => session.pass(1)} />
        <IconButton size="s" label={t("Bring to the front")} shortcut="]" icon="front" onClick={() => session.order("front")} />
      </div>
    </div>
  );
}

/** A number with a slider beside it, for what people set by eye. */
function Slide({ name, least = 0, most, grain, ...num }: ComponentProps<typeof NumberInput> & { name: string; least?: number; most: number; grain?: number }) {
  return (
    <div className="ed-slide">
      <span>{name}</span>
      <Slider label={num.label} value={between(num.value ?? least, least, most)} min={least} max={most} step={grain ?? num.step} onChange={num.onChange} />
      <label className="ed-well"><NumberInput {...num} /></label>
    </div>
  );
}

function Opacity({ els, bare }: Props & { bare?: boolean }) {
  const session = useSession();
  const { t } = session;
  const num = {
    label: t("Opacity"), value: shared(els, (el) => Math.round(number(el.opacity, 1) * 100)), unit: "%", min: 0, max: 100,
    onChange: (next: number, done: boolean) => session.patch({ opacity: next === 100 ? null : next / 100 }, done),
  };
  return bare ? <NumberInput {...num} /> : <Slide name={t("Opacity")} most={100} {...num} />;
}

const familyOf = (el: Element) => (el.font === "Helvetica-Bold" ? "Helvetica" : String(el.font ?? "Helvetica"));

function Words({ el }: { el: Element }) {
  const session = useSession();
  const { t } = session;
  return (
    <textarea
      className="ed-words" aria-label={t("Words")} placeholder={t("Type the text")} dir="auto" rows={1} value={wordsOf(el)}
      onChange={(e) => session.patch(patchOf(el, retype(paragraphsOf(el), e.target.value, e.target.selectionEnd)))}
      onBlur={() => session.editor.endStep()}
    />
  );
}

/** From thin to black, for a family that has more than one weight. */
function Weight({ font }: { font: string }) {
  const session = useSession();
  const { t } = session;
  const families = useFamilies();
  const plain = font.replace(/ Full$/, "");
  // Archivo Black is a family of its own, and not only a weight of Archivo.
  const exact = families?.find(({ name }) => name === plain);
  const now = exact ? { family: plain, weight: exact.weights.includes(400) ? 400 : exact.weights[0] } : readName(font);
  const family = exact ?? families?.find(({ name }) => name === now.family.replace(/ Full$/, ""));
  if (!family || family.weights.length < 2) return null;
  const pick = async (weight: string) => { const name = await bringFamily(session, family, Number(weight)); if (name) session.patch({ font: name }); };
  return <Choice name={t("Weight")} label={t("Weight")} value={`${now.weight}`} options={family.weights.map((weight) => ({ value: `${weight}`, label: t(WEIGHTS[weight]) }))} onChange={(weight) => void pick(weight)} />;
}

/** How the letters look, for texts and for tables. */
function Type({ els }: Props) {
  const session = useSession();
  const { t } = session;
  useNow((s) => s.doc);
  const family = shared(els, familyOf);
  const table = els.every((el) => el.type === "table");
  const align = shared(els, (el) => String((el.paragraphs as { align?: string }[] | undefined)?.[0]?.align ?? el.align ?? "left"));
  const bold = shared(els, (el) => el.font === "Helvetica-Bold");
  return (
    <Group title={t("Type")}>
      <div className="ed-choice"><FontPicker value={family} onPick={(font) => session.patch({ font })} /></div>
      {family && <Weight font={family} />}
      <div className={table ? "ed-pair" : "ed-three"}>
        <NumberField name={table ? t("Size") : <Icon name="letter" size={14} />} label={t("Size of the letters, in points")} value={shared(els, (el) => number(el.font_size, number(el.size, table ? 9 : 12)))} unit={table ? " pt" : ""} digits={1} min={2} max={400} onChange={(size, done) => session.patch({ font_size: size }, done)} />
        {table ? (
          <NumberField name={t("Rows")} label={t("Smallest height of a row, in mm")} value={inMm(shared(els, (el) => number(el.row_height, 18)))} {...LENGTH} min={1} onChange={(height, done) => session.patch({ row_height: Math.round(height * MM * 100) / 100 }, done)} />
        ) : (
          <>
          <NumberField
            name={<Icon name="row-space" size={14} />} label={t("Height of a line")} step={0.05} min={0.6} max={4}
            value={shared(els, (el) => { const line = number(el.line_height, 1.2); return line > 4 ? line / number(el.font_size, 12) : line; })}
            onChange={(line, done) => session.patch({ line_height: line }, done)}
          />
          <NumberField name={<Icon name="spacing" size={14} />} label={t("Space between the letters, in points")} step={0.1} min={-20} max={100} value={shared(els, (el) => number(el.letter_spacing))} onChange={(space, done) => session.patch({ letter_spacing: space || null }, done)} />
          </>
        )}
      </div>
      {!table && (
        <div className="ed-line-of">
          <Options label={t("Align")} value={align} options={[{ value: "left", label: t("Left"), icon: "align-left" }, { value: "center", label: t("Centre"), icon: "align-center" }, { value: "right", label: t("Right"), icon: "align-right" }]} onChange={(to) => session.act(`text-${to}`)} />
          {family === "Helvetica" && <IconButton className="ed-bold" label={t("Bold")} icon="bold" aria-pressed={bold === true} onClick={() => session.patch({ font: bold ? "Helvetica" : "Helvetica-Bold" })} />}
        </div>
      )}
    </Group>
  );
}

function Shape({ els }: Props) {
  const session = useSession();
  const { t } = session;
  const stroke = shared(els, (el) => el.stroke ?? "none");
  return (
    <>
      {els.every(isShape) && <ShapeField />}
      <ColorField name={t("Fill")} label={t("Fill")} none={t("None")} value={shared(els, (el) => el.fill ?? "none")} onChange={(fill, done) => session.patch({ fill }, done)} />
      <ColorField name={t("Outline")} label={t("Outline")} none={t("None")} value={stroke} onChange={(color, done) => session.patch({ stroke: color }, done)}>{stroke !== "none" && <Thickness els={els} />}</ColorField>
      {els.every((el) => el.type === "rect") && <Corners els={els} />}
      <Opacity els={els} />
    </>
  );
}
function Corners({ els }: Props) {
  const session = useSession();
  const { t } = session;
  // At the most, two corners make a half circle.
  const most = Math.max(0.5, Math.min(...els.flatMap((el) => [number(el.w), number(el.h)])) / 2 / MM);
  return <Slide name={t("Corners")} label={t("Radius of the corners, in mm")} most={most} value={inMm(shared(els, (el) => number(el.radius, number((el.radii as number[] | undefined)?.[0]))))} {...LENGTH} grain={0.1} min={0} onChange={(radius, done) => session.patch({ radius: Math.round(radius * MM * 100) / 100, radii: null }, done)} />;
}
function Thickness({ els }: Props) {
  const session = useSession();
  return <NumberInput label={session.t("Thickness of the line")} unit=" pt" step={0.25} min={0} max={100} value={shared(els, (el) => number(el.stroke_width, 1))} onChange={(width, done) => session.patch({ stroke_width: width }, done)} />;
}

function Line({ els }: Props) {
  const session = useSession();
  const { t } = session;
  return (
    <>
      <ColorField name={t("Colour")} label={t("Colour of the line")} value={shared(els, (el) => el.stroke ?? "#000000")} onChange={(stroke, done) => session.patch({ stroke }, done)}><Thickness els={els} /></ColorField>
      <Opacity els={els} />
    </>
  );
}

function Picture({ els }: Props) {
  const session = useSession();
  const { t } = session;
  const [el] = els;
  const fit = shared(els, (one) => String(one.fit ?? "fill"));
  const focus = (Array.isArray(el.focus) ? el.focus : [0.5, 0.5]) as number[];
  const aim = (axis: 0 | 1) => (value: number, done: boolean) => session.patch({ focus: axis ? [focus[0], value / 100] : [value / 100, focus[1]] }, done);
  return (
    <>
      {els.length === 1 && (
        <div className="ed-well ed-file">
          <Icon name="image" /><span title={String(el.src ?? "")}>{String(el.src ?? "")}</span>
          <Button kind="ghost" size="s" onClick={() => void replaceImage(session)}>{t("Replace")}</Button>
        </div>
      )}
      <Choice name={t("Fit")} label={t("Fit")} value={fit} options={[{ value: "cover", label: t("Fill the frame") }, { value: "contain", label: t("Show all of it") }, { value: "fill", label: t("Stretch") }]} onChange={(next) => session.patch({ fit: next })} />
      {fit === "cover" && els.length === 1 && (
        <div className="ed-pair">
          <NumberField name={t("Across")} label={t("Which part of the image shows, from left to right")} value={Math.round(focus[0] * 100)} unit="%" min={0} max={100} onChange={aim(0)} />
          <NumberField name={t("Down")} label={t("Which part of the image shows, from top to bottom")} value={Math.round(focus[1] * 100)} unit="%" min={0} max={100} onChange={aim(1)} />
        </div>
      )}
      <Opacity els={els} />
    </>
  );
}

function Table({ els }: Props) {
  const session = useSession();
  const { t } = session;
  const colour = (key: string, other: string) => ({ value: shared(els, (el) => el[key] ?? other), onChange: (value: string, done: boolean) => session.patch({ [key]: value }, done) });
  return (
    <>
      <ColorField name={t("Text")} label={t("Text colour")} {...colour("color", "#1a202c")} />
      <ColorField name={t("Lines")} label={t("Colour of the lines")} none={t("None")} {...colour("rule_color", "#e2e8f0")} />
      <ColorField name={t("Head")} label={t("Fill of the first row")} none={t("None")} {...colour("header_fill", "#edf2f7")} />
      <ColorField name={t("Head text")} label={t("Text colour of the first row")} {...colour("header_color", "#2d3748")} />
    </>
  );
}

/** What several elements can do together. */
function Together({ els }: Props) {
  const session = useSession();
  const { t } = session;
  const can = (id: string) => session.actions.find((one) => one.id === id)!.when!(session);
  return (
    <>
      <div className="ed-together">
        <Button icon="group" disabled={!session.canGroup} onClick={() => session.group()}>{t("Group")}</Button>
        {can("tidy") ? <Button icon="grid" onClick={() => session.act("tidy")}>{t("Tidy up")}</Button> : els.length > 2 && !can("gap-across") && !can("gap-down") && (["across", "down"] as const).map((way) => {
          const name = t(way === "across" ? "Same space between them, across" : "Same space between them, down");
          return <IconButton key={way} kind="secondary" label={name} icon={`space-${way}`} onClick={() => session.spread(way === "across" ? "x" : "y")} />;
        })}
      </div>
      {(can("gap-across") || can("gap-down")) && <div className="ed-pair"><ActNumber id="gap-across" /><ActNumber id="gap-down" /></div>}
    </>
  );
}

/** So many rows of a group show in the panel. The list of elements has them all. */
const ROWS = 8;
/** What is in a group. A click goes to it, so nobody has to look for the way in. */
function Inside({ el }: { el: Element }) {
  const session = useSession();
  const { t } = session;
  const rows = rowsOf(kidsOf(el), new Set()).toReversed();
  return (
    <ul className="ed-inside" aria-label={t("In this group")} onPointerLeave={() => session.hover()}>
      {rows.slice(0, ROWS).map(({ key, els }) => (
        <li key={key}>
          <button type="button" onClick={() => session.select(els.map((one) => one.id!))} onPointerEnter={() => session.hover(...els.map((one) => one.id!))}>
            <Sign els={els} /><span>{els.length > 1 ? `${els.length} ${t(manyOf(els[0]))}` : nameOf(els[0], t)}</span><Icon name="right" size={12} />
          </button>
        </li>
      ))}
      {rows.length > ROWS && <li className="ed-dim">{t("and")} {rows.length - ROWS} {t("more")}</li>}
    </ul>
  );
}

/** The way back out of a group: `Group › Text`. */
function Trail({ el }: { el: Element }) {
  const session = useSession();
  const { t } = session;
  const above: Element[] = [];
  for (let up = findElement(session.now.doc, el.id!)?.parent; up; up = findElement(session.now.doc, up.id!)?.parent) above.unshift(up);
  if (!above.length) return null;
  return (
    <nav className="ed-trail" aria-label={t("Around it")}>
      {above.map((one) => <Fragment key={one.id}><button type="button" onClick={() => session.select([one.id!])}><Icon name="group" size={14} />{t(kindOf(one))}</button><Icon name="right" size={12} /></Fragment>)}
      <span>{nameOf(el, t)}</span>
    </nav>
  );
}

/** The groups that fit these elements. Elements of different kinds share only their place. */
export function Groups({ els }: Props) {
  const session = useSession();
  const { t } = session;
  const ids = els.map((el) => el.id!);
  const locked = session.isLocked(ids);
  const many = els.length > 1;
  const all = (...types: string[]) => els.every((el) => types.includes(el.type));
  const block = many ? undefined : blockOf(session, els[0]);
  const form = Boolean(block?.form?.length);
  const apart = !many && comesApart(session, els[0]) && <Button icon="ungroup" onClick={() => session.ungroup()}>{t("Ungroup")}</Button>;
  const look = all(...SHAPES) ? <Shape els={els} /> : all("line") ? <Line els={els} /> : all("image") ? <Picture els={els} /> : all("table") ? <Table els={els} />
    : els.every((el) => isGroup(el)) ? <>{block ? <BlockLook el={els[0]}><Opacity els={els} /></BlockLook> : <>{!many && <Inside el={els[0]} />}<Opacity els={els} /></>}{apart}</>
    : !many && all("qr", "barcode") ? <CodeLook el={els[0]}><Opacity els={els} /></CodeLook> : null;
  const acts = (
    <div className="ed-acts">
      <IconButton label={t(locked ? "Unlock" : "Lock")} icon={locked ? "lock" : "unlock"} size="s" aria-pressed={locked} onClick={() => session.lock(!locked)} />
      <IconButton label={t("Duplicate")} shortcut={`${mod}D`} icon="copy" size="s" onClick={() => session.duplicate()} />
      <IconButton label={t("Delete")} shortcut="⌫" icon="trash" size="s" onClick={() => session.remove()} />
    </div>
  );
  return (
    <>
      <Trail el={els[0]} />
      <Group title={many ? `${els.length} ${t("elements")}` : t(kindOf(els[0]))} tail={acts}>
        {locked && (
          <div className="ed-locked">
            <p>{t("Locked. Nothing can move or change.")}</p>
            <Button size="s" onClick={() => session.unlock(ids)}>{t("Unlock")}</Button>
          </div>
        )}
        <div className="ed-fields" inert={locked}>{many ? <Together els={els} /> : form ? <BlockForm key={ids[0]} el={els[0]} /> : all("text") ? <Words el={els[0]} /> : look}</div>
      </Group>
      <div className="ed-fields" inert={locked}>
        {form && look && <Group title={t("Look")}>{look}</Group>}
        <Place els={els} />
        {(all("text") || all("table")) && <Type els={els} />}
        {all("text") && (
          <Group title={t("Colour")}>
            <ColorField label={t("Text colour")} value={shared(els, (el) => el.color ?? "#000000")} onChange={(color, done) => session.patch({ color }, done)}><Opacity els={els} bare /></ColorField>
          </Group>
        )}
        {many && look && <Group title={t("Look")}>{look}</Group>}
      </div>
    </>
  );
}

/** Asks for another image. */
export async function replaceImage(session: Session) {
  const [file] = await pickFiles(IMAGES);
  const image = file && await session.takeImage(file);
  if (image) session.patch({ src: image.src });
}
export const IMAGES = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
