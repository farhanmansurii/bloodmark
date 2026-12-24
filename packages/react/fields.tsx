/** The controls of the right panel. A value of `null` means that the selected elements differ. */

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { calculate } from "@bloodmark/editor/formulas";
import { Icon, Menu, type IconName } from "./ui";
import { between, round } from "./geometry.ts";
import { useSession } from "./session.ts";

/** `tail` stands at the right end of the title. */
export function Group({ title, tail, children }: { title: string; tail?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="ed-group" aria-labelledby={id}>
      <header><h3 id={id}>{title}</h3>{tail}</header>
      {children}
    </section>
  );
}

type Num = {
  /** The full name, for a screen reader and the tooltip. */
  label: string;
  value: number | null;
  /** Stands right behind the number, such as `%`. */
  unit?: string;
  /** What an arrow key adds. */
  step?: number;
  /** The smallest change when people drag the name. */
  grain?: number;
  /** Decimals on screen. */
  digits?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** The first field of a panel that opens. */
  focus?: boolean;
  /** Shows the value on the page. `done` keeps it as one undo step. */
  onChange: (value: number, done: boolean) => void;
};

/** Changes a number by dragging its name. Two pixels are one step. */
function Pull({ name, label, value, step = 1, grain = step, digits = 2, min = -Infinity, max = Infinity, disabled, onChange }: Num & { name: ReactNode }) {
  const session = useSession();
  const moved = useRef(false);
  function press(event: PointerEvent<HTMLElement>) {
    moved.current = false;
    if (event.button || value === null || disabled) return;
    const pulled = event.currentTarget;
    const from = event.clientX;
    let now = value;
    pulled.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      const by = Math.trunc(((e.clientX - from) * step) / 2 / grain) * grain * (e.shiftKey ? 10 : 1);
      if (!by && !moved.current) return;
      moved.current = true;
      const next = round(between(value + by, min, max), digits);
      if (next !== now) onChange((now = next), false);
    };
    const stop = () => {
      pulled.removeEventListener("pointermove", move);
      pulled.removeEventListener("lostpointercapture", stop);
      removeEventListener("keydown", escape, true);
      if (now !== value) onChange(now, true);
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      now = value;
      session.cancel();
      pulled.releasePointerCapture(event.pointerId);
    };
    pulled.addEventListener("pointermove", move);
    pulled.addEventListener("lostpointercapture", stop);
    addEventListener("keydown", escape, true);
  }
  return (
    <span
      className="ed-pull" data-off={value === null || disabled || undefined} data-tip={label === name ? undefined : label} onPointerDown={press}
      // A click on the name goes to the field. The end of a drag does not.
      onClick={(e) => { if (moved.current) e.preventDefault(); }}
    >{name}</span>
  );
}

/** What someone typed: `12,5`, or a sum such as `210/3`. */
function numberOf(typed: string): number {
  if (!/\d\s*[-+*/]\s*[\d(]/.test(typed)) return parseFloat(typed.replace(",", "."));
  const { text, wrong } = calculate(typed.replace(/(\d),(\d)/g, "$1.$2"));
  return wrong ? NaN : parseFloat(text.replace(/,/g, ""));
}

/** Only the number, for a place that already has a name. */
export function NumberInput({ label, value, unit = "", step = 1, digits = 2, min = -Infinity, max = Infinity, disabled, focus, onChange }: Num) {
  const { t } = useSession();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = useRef<number | null>(null);

  const finish = () => {
    const typed = draft === null ? NaN : numberOf(draft);
    const next = Number.isFinite(typed) ? round(between(typed, min, max)) : shown.current;
    setDraft(null);
    shown.current = null;
    if (next !== null && (next !== value || draft === null)) onChange(next, true);
  };
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") finish();
    else if (event.key === "Escape") setDraft(null);
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const typed = parseFloat((draft ?? "").replace(",", "."));
      const from = shown.current ?? (Number.isFinite(typed) ? typed : value ?? 0);
      setDraft(null);
      shown.current = round(between(from + (event.key === "ArrowUp" ? 1 : -1) * step * (event.shiftKey ? 10 : event.altKey ? 0.1 : 1), min, max));
      onChange(shown.current, false);
    }
  }
  return (
    <input
      type="text" inputMode="decimal" autoComplete="off" spellCheck={false} enterKeyHint="done" aria-label={label} disabled={disabled} data-focus={focus || undefined}
      value={draft ?? (value === null ? "" : `${round(value, digits)}${unit}`)} placeholder={value === null ? t("Mixed") : undefined}
      onFocus={(e) => e.currentTarget.select()} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        if (shown.current !== null && e.key.startsWith("Arrow")) finish();
        if (e.key === "Enter" || e.key === "Escape" || e.key.startsWith("ArrowU") || e.key.startsWith("ArrowD")) e.currentTarget.select();
      }}
      onBlur={() => { if (draft !== null || shown.current !== null) finish(); }}
    />
  );
}

/** A number with its name or its sign inside the field. */
export function NumberField({ name, ...num }: Num & { name: ReactNode }) {
  return (
    <label className="ed-well" data-off={num.disabled || undefined}>
      <Pull name={name} {...num} />
      <NumberInput {...num} />
    </label>
  );
}

/** Opens a list and shows the choice of now. */
export function Choice<T extends string>({ name, label, value, options, onChange }: { name?: string; label: string; value: T | null; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const { t } = useSession();
  const now = options.find((option) => option.value === value)?.label ?? value ?? t("Mixed");
  return (
    <div className="ed-choice">
      <Menu label={`${label}: ${now}`} items={options.map((option) => ({ label: option.label, checked: option.value === value, onSelect: () => onChange(option.value) }))}>
        {name && <i>{name}</i>}<span>{now}</span><Icon name="down" />
      </Menu>
    </div>
  );
}

/** A few choices side by side. */
export function Options<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: { value: T; label: string; icon: IconName }[]; onChange: (value: T) => void }) {
  return (
    <div className="ed-options" role="radiogroup" aria-label={label}>
      {options.map((option, i) => (
        <button
          key={option.value} type="button" role="radio" aria-checked={option.value === value} aria-label={option.label} data-tip={option.label}
          tabIndex={option.value === value || (!options.some((one) => one.value === value) && !i) ? 0 : -1}
          onClick={() => onChange(option.value)}
          onKeyDown={(e) => {
            const way = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!way) return;
            e.preventDefault();
            const next = (i + way + options.length) % options.length;
            (e.currentTarget.parentElement!.children[next] as HTMLElement).focus();
            onChange(options[next].value);
          }}
        ><Icon name={option.icon} /></button>
      ))}
    </div>
  );
}
