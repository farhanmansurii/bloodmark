/** The panel on a phone: a sheet that follows the finger and rests at one of three heights. There is one sheet, and `Sheet` hands it its element. */

import { byHand, cover, uncover } from "./desk";
import { resist, restAt } from "./layout";
import { spring } from "./spring";
import { look, show, type Stop } from "./view";

export const STOPS: Stop[] = ["low", "half", "full"];
const LISTS = ".pg-form, .pg-code-scroll";
const FEET = ".pg-fixed, .pg-code-foot, .pg-problems, .pg-status";

let root: HTMLElement;
let sheet: HTMLElement;
/** How much of the sheet is in view at each stop, and now. */
let heights: Record<Stop, number> = { low: 0, half: 0, full: 0 };
let now = 0;
let goal: Stop = "low";
/** Catches the sheet while it moves by itself. */
let halt: (() => void) | null = null;
/** While the sheet moves: the parts that stay at its lower edge, and the list if its end is in view. */
let loose: { feet: HTMLElement[]; list: HTMLElement | null; top: number; end: number } | null = null;

const parts = (names: string) => [...sheet.querySelectorAll<HTMLElement>(names)];
const tall = (names: string) => parts(names).reduce((sum, part) => sum + part.offsetHeight, 0);

function measure() {
  const full = root.clientHeight - root.querySelector<HTMLElement>(".pg-bar")!.offsetHeight;
  const low = tall(".pg-handle, .pg-head, .pg-status");
  // With the keyboard open there is less room, and the fields need most of it.
  const share = root.hasAttribute("data-typing") ? 0.62 : 0.55;
  heights = { low, half: Math.min(full, Math.max(low + 90, Math.round(full * share))), full };
}

/** At rest the sheet is as high as its visible part. To move, it takes its full height and slides, so no frame needs a new layout. */
function loosen() {
  if (loose) return;
  sheet.removeAttribute("data-shut");
  const list = parts(LISTS).find((one) => one.clientHeight) ?? null;
  const top = list?.scrollTop ?? 0;
  sheet.style.height = `${heights.full}px`;
  const end = list ? list.scrollHeight - list.clientHeight : 0;
  if (list && end < top) {
    // The list has more room now and would jump down to its end.
    list.style.paddingBottom = `${parseFloat(getComputedStyle(list).paddingBottom) + top - end}px`;
    list.scrollTop = top;
  }
  loose = { feet: parts(FEET), list: end < top ? list : null, top, end };
  slide(now);
}
function slide(height: number) {
  const down = height < now;
  now = height;
  const { low, full } = heights;
  const { feet, list, top, end } = loose!;
  sheet.style.transform = `translateY(${full - height}px)`;
  const up = Math.min(0, Math.max(height, low) - full);
  for (const foot of feet) foot.style.transform = `translateY(${up}px)`;
  if (list) list.scrollTop = Math.min(top, end + full - height);
  // On the way up the pages scroll by themselves to the value with the focus.
  if (down) uncover(height);
}
function rest() {
  halt = null;
  now = heights[goal];
  for (const foot of loose?.feet ?? []) foot.style.transform = "";
  if (loose?.list) loose.list.style.paddingBottom = "";
  loose = null;
  sheet.style.transform = "";
  sheet.style.height = `${now}px`;
  sheet.toggleAttribute("data-shut", goal === "low");
  cover(Math.min(now, heights.half));
  // A closed sheet has no field to type in, so the keyboard goes too.
  if (goal === "low") fieldInUse()?.blur();
}

const fieldInUse = () => document.activeElement?.closest(".pg-view") && sheet.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;

/** Opens the sheet to a stop, at once or with the speed of the finger in pixels per second. */
export function openTo(stop: Stop, soft = byHand(), speed = 0) {
  halt?.();
  halt = null;
  goal = stop;
  show({ stop });
  measure();
  const to = heights[stop];
  // The pages make room at the start, so a printed value comes into view while the sheet moves.
  if (to > now) cover(Math.min(to, heights.half));
  if (!loose && stop !== "low" && fieldInUse()) {
    sheet.style.height = `${to}px`;
    fieldInUse()!.scrollIntoView({ block: "nearest" });
  }
  if (!soft || (Math.abs(to - now) < 1 && !speed)) return rest();
  loosen();
  halt = spring(now, to, speed, slide, rest);
}
/** Goes to the stop that someone chose elsewhere, such as a command. */
export function meet(stop: Stop) {
  if (stop !== goal) openTo(stop);
}

/* The finger */

/** Where it took hold. `mine` is false until it is clear that it moves the sheet and does not scroll. */
let grip: { x: number; y: number; height: number; mine: boolean; trail: { y: number; time: number }[] } | null = null;

function take(x: number, y: number, mine: boolean) {
  halt?.();
  halt = null;
  grip = { x, y, height: now, mine, trail: [] };
}
function follow(y: number, time: number) {
  const { trail, height } = grip!;
  trail.push({ y, time });
  while (time - trail[0].time > 100) trail.shift();
  loosen();
  slide(resist(height + grip!.y - y, heights.low, heights.full));
}
function letGo(time: number) {
  const { trail, mine } = grip!;
  grip = null;
  if (!mine) return;
  const first = trail[0];
  const last = trail.at(-1);
  // A finger that stood still before it left has no speed.
  const speed = last && last.time > first.time && time - last.time < 60 ? ((first.y - last.y) / (last.time - first.time)) * 1000 : 0;
  const stops = STOPS.map((stop) => heights[stop]);
  openTo(STOPS[stops.indexOf(restAt(stops, now, speed))], true, speed);
}

const EDGES = ".pg-handle, .pg-head, .pg-status";
/** The edges of the sheet always move it. A list moves it only when it is at its top and the finger goes down. */
function moves(target: Element, right: number, down: number): boolean {
  if (Math.abs(right) > Math.abs(down)) return false;
  if (target.closest(EDGES)) return true;
  for (let at = target; at !== sheet; at = at.parentElement!) if (at.scrollTop > 0) return false;
  return down > 0;
}

export function attachSheet(element: HTMLElement): () => void {
  sheet = element;
  root = sheet.parentElement!;
  goal = look().stop;
  measure();
  rest();

  function touchStart(event: TouchEvent) {
    const target = event.target as Element;
    if (grip || event.touches.length > 1 || !target.closest(".pg-panel, .pg-handle") || target.closest(".pg-grip, [popover]")) return;
    const [{ clientX, clientY }] = event.touches;
    measure();
    // A finger that lands on a moving sheet holds it.
    take(clientX, clientY, Boolean(halt));
  }
  function touchMove(event: TouchEvent) {
    if (!grip) return;
    const [{ clientX, clientY }] = event.touches;
    if (!grip.mine) {
      const right = clientX - grip.x;
      const down = clientY - grip.y;
      if (!right && !down) return;
      if (!moves(event.target as Element, right, down)) {
        grip = null;
        return;
      }
      take(clientX, clientY, true);
    }
    if (event.cancelable) event.preventDefault();
    follow(clientY, event.timeStamp);
  }
  function touchEnd(event: TouchEvent) {
    if (!grip || event.touches.length) return;
    // The finger moved or caught the sheet. That is not a tap on what lies under it.
    if (grip.mine && event.cancelable) event.preventDefault();
    letGo(event.timeStamp);
  }

  function press(event: PointerEvent) {
    if (event.pointerType !== "mouse" || event.button || !(event.target as Element).closest(EDGES)) return;
    measure();
    take(event.clientX, event.clientY, Boolean(halt));
    addEventListener("pointermove", drag);
    addEventListener("pointerup", drop);
  }
  function drag(event: PointerEvent) {
    if (!grip) return;
    if (!grip.mine) {
      if (Math.abs(event.clientY - grip.y) < 4) return;
      // From here on the click goes to the sheet and not to a tab.
      sheet.setPointerCapture(event.pointerId);
      take(event.clientX, event.clientY, true);
    }
    follow(event.clientY, event.timeStamp);
  }
  function drop(event: PointerEvent) {
    removeEventListener("pointermove", drag);
    removeEventListener("pointerup", drop);
    if (grip) letGo(event.timeStamp);
  }
  /** A field in a closed sheet gets focus, from the page or with the Tab key. */
  function focus(event: FocusEvent) {
    if (goal === "low" && (event.target as Element).closest(".pg-view")) openTo("half");
  }
  /** The window, the keyboard or the tabs changed their height. */
  function refit() {
    const { low, half, full } = heights;
    measure();
    if (low === heights.low && half === heights.half && full === heights.full) return;
    if (loose) sheet.style.height = `${heights.full}px`;
    if (!grip) openTo(goal, Boolean(halt));
  }

  const size = new ResizeObserver(refit);
  size.observe(root);
  for (const part of parts(".pg-head")) size.observe(part);
  sheet.addEventListener("touchstart", touchStart, { passive: true });
  sheet.addEventListener("touchmove", touchMove, { passive: false });
  for (const name of ["touchend", "touchcancel"] as const) sheet.addEventListener(name, touchEnd, { passive: false });
  sheet.addEventListener("pointerdown", press);
  sheet.addEventListener("focusin", focus);
  return () => {
    halt?.();
    halt = null;
    rest();
    grip = null;
    size.disconnect();
    sheet.removeEventListener("touchstart", touchStart);
    sheet.removeEventListener("touchmove", touchMove);
    for (const name of ["touchend", "touchcancel"] as const) sheet.removeEventListener(name, touchEnd);
    sheet.removeEventListener("pointerdown", press);
    sheet.removeEventListener("focusin", focus);
    sheet.style.height = "";
    cover(0);
  };
}
