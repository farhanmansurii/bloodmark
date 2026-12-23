/**
 * The controls of the bar beside the selection. Each one belongs to a command of `actions.ts` and gets its name, its value and its limits from there.
 * They are 28px high (38px for a finger), with a tooltip in place of a label. A control is only there while its command can act.
 */

import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { Element, Json } from "@bloodmark/editor";
import { shortcutOf, type Action, type Input } from "../actions.ts";
import { Picker } from "../ColorField";
import { cssOf, readHex } from "../color.ts";
import { NumberField, NumberInput } from "../fields";
import { boxAround, useSession, type Session } from "../session.ts";
import { Button, Icon, IconButton, Pop, Slider, type IconName } from "../ui";

/** One part of the bar: a few controls for one kind of selection. `Bar.tsx` says how to add one. */
export type BarPart = {
  id: string;
  /** Does it fit what is selected? */
  when: (els: Element[], session: Session) => boolean;
  body: ComponentType<{ els: Element[] }>;
  /** Room for own handles, in pixels above and below the elements. */
  clear?: [number, number];
};

/** A command that can act now, and what it needs. */
function useAct(id: string) {
  const session = useSession();
  const action = session.actions.find((one) => one.id === id);
  if (!action || (action.when && !action.when(session))) return null;
  const input = typeof action.input === "function" ? action.input(session) : action.input;
  return {
    action, input, label: session.t(action.label), shortcut: shortcutOf(action),
    /** `null` when the selected elements differ. */
    value: action.value?.(session) ?? null,
    /** Shows a value on the page, or keeps it when people are `done`. */
    change: (value: Json, done: boolean) => (done ? take(session, action, value) : session.try(action, value)),
  };
}
/** What people pointed at is on the page already. The command counts from the saved document. */
export function take(session: Session, action: Action, value?: Json) {
  session.cancel();
  void action.run(session, value);
}

/** The button of a command. `words` stand on it in place of its icon. */
export function Act({ id, icon, words }: { id: string; icon?: IconName; words?: string }) {
  const session = useSession();
  const act = useAct(id);
  if (!act) return null;
  const { action, label, shortcut } = act;
  const rest = { "aria-pressed": action.on?.(session), onClick: () => void action.run(session) };
  if (words) return <Button size="s" kind="ghost" aria-label={label} data-tip={label === session.t(words) ? undefined : label} data-key={shortcut} {...rest}>{session.t(words)}</Button>;
  return <IconButton size="s" label={label} shortcut={shortcut} icon={icon ?? action.icon ?? "more"} {...rest} />;
}

/** A button with a small panel. It keeps off the selection, so people see on the page what they point at. When it closes, what they only pointed at goes back. */
export function BarPop({ label, icon, face, children }: { label: string; icon?: IconName; face?: ReactNode; children: ReactNode | ((close: () => void) => ReactNode) }) {
  const session = useSession();
  const free = () => {
    const { selection } = session.now;
    if (!selection.length) return null;
    const { x, y, w, h } = session.desk.inWindow(session.pageOf(selection[0]), boxAround(session.framesOf(selection)));
    return { left: x, top: y, right: x + w, bottom: y + h };
  };
  return <Pop size="s" align="center" {...{ label, icon, face, free }} onLeave={() => session.cancel()}>{children}</Pop>;
}

/** A colour on its button: a dot for a fill, a ring for an outline, a line under a letter for words. `children` stand below the colours in the panel. */
export function ActColor({ id, look = "dot", children }: { id: string; look?: "dot" | "ring" | "letter"; children?: ReactNode }) {
  const act = useAct(id);
  if (!act) return null;
  const { label, value, input, change } = act;
  const { none } = input as Input & { type: "color" };
  const paint = cssOf(value ?? undefined);
  return (
    <BarPop label={label} face={<i className="ed-ink" data-look={look} data-none={(!paint && value !== null) || undefined} data-mixed={value === null || undefined} style={{ "--paint": paint } as CSSProperties}>{look === "letter" && "A"}</i>}>
      <div className="ed-card">
        <Picker label={label} none={none} hex={typeof value === "string" ? readHex(value) : null} onChange={change} />
        {children}
      </div>
    </BarPop>
  );
}

/** A number between a step down and a step up, which are commands too, so they also work while the elements differ. */
export function ActSteps({ id, less, more }: { id: string; less: string; more: string }) {
  const act = useAct(id);
  if (!act) return null;
  const { min, max } = act.input as Input & { type: "number" };
  return (
    <span className="ed-count" role="group" aria-label={act.label}>
      <Act id={less} icon="minus" />
      <span data-tip={act.label}><NumberInput label={act.label} value={act.value as number | null} {...{ min, max }} digits={1} onChange={act.change} /></span>
      <Act id={more} icon="plus" />
    </span>
  );
}

/** A number for the eye, in a panel: pull the slider up to `most`, or type any number. */
export function ActSlide({ id, name, most, grain = 0.25 }: { id: string; name: string; most: number; grain?: number }) {
  const { t } = useSession();
  const act = useAct(id);
  if (!act) return null;
  const { unit, step, min, max } = act.input as Input & { type: "number" };
  const value = act.value as number | null;
  return (
    <div className="ed-pulled">
      <label><h4>{t(name)}</h4><NumberInput label={act.label} unit={unit && ` ${unit}`} {...{ value, step, min, max }} onChange={act.change} /></label>
      <Slider label={act.label} value={Math.min(value ?? 0, most)} max={most} step={grain} onChange={act.change} />
    </div>
  );
}

/** A number with its sign. Pull at the sign, or type. */
export function ActNumber({ id }: { id: string }) {
  const act = useAct(id);
  if (!act) return null;
  const { step, min, max } = act.input as Input & { type: "number" };
  return <NumberField name={<Icon name={act.action.icon ?? "ruler"} />} label={act.label} value={act.value as number | null} {...{ step, min, max }} grain={0.1} digits={1} onChange={act.change} />;
}

/** Commands side by side in a panel. The page shows what each one does while people point at it. */
export function ActRow({ label, ids }: { label: string; ids: string[] }) {
  const { t } = useSession();
  return <div className="ed-tries" role="group" aria-label={t(label)}>{ids.map((id) => <Try key={id} id={id} />)}</div>;
}
/** The button of a command that people can look at before they take it. */
export function Try({ id }: { id: string }) {
  const session = useSession();
  const act = useAct(id);
  if (!act) return null;
  const { action, label, shortcut } = act;
  return (
    <IconButton
      size="s" {...{ label, shortcut }} icon={action.icon ?? "more"} aria-pressed={action.on?.(session)} onClick={() => take(session, action)}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") session.try(action); }} onPointerLeave={() => session.cancel()}
      onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) session.try(action); }} onBlur={() => session.cancel()}
    />
  );
}
