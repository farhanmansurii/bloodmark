/** The logo in the bar. A red drop falls from it when the typo is corrected. */

import { calm, clamp, keep, mix, part, Spring } from "./motion";

const n = (value: number) => Math.round(value * 100) / 100;
/** The drop hangs from the leg. When it is pulled, it gets longer and thinner, as water does. */
function drop(top: number, size: number, pull: number) {
  if (size < 0.03) return "";
  const wide = size * (1 - pull * 0.16), long = size * (1 + pull * 0.55), x = 159, r = 18 * wide;
  const y = (at: number) => n(top + at * long);
  return `M${x} ${n(top)}C${n(x + pull * 1.5)} ${y(6)} ${n(x - r)} ${y(22)} ${n(x - r)} ${y(36)}A${n(r)} ${n(18 * size)} 0 0 0 ${n(x + r)} ${y(36)}C${n(x + r)} ${y(22)} ${n(x - pull * 1.5)} ${y(6)} ${x} ${n(top)}Z`;
}

export function header() {
  const [hanging, falling] = ["hanging", "falling"].map((id) => document.getElementById(id)!);
  const pull = new Spring(0, 420, 13), grow = new Spring(1, 190, 15);
  let spent = -1;

  /** It hangs, gets long, lets go, and a new one closes where it was. */
  return function letGo() {
    const running = spent >= 0;
    spent = 0;
    if (running) return;
    let gone = false;
    keep((dt) => {
      spent += calm.matches ? 9 : dt;
      const stretch = part(spent, 0, 0.42), fall = spent - 0.42;
      if (stretch < 1) {
        hanging.setAttribute("d", drop(134, 1, stretch * stretch * 1.5));
        return true;
      }
      if (!gone) { gone = true; grow.jump(0); grow.target = 1; pull.jump(1.1); pull.target = 0; }
      const moving = [grow.step(dt), pull.step(dt)].some(Boolean);
      falling.setAttribute("d", fall < 0.5 ? drop(134 + 14 * Math.min(1, fall * 9) + 620 * fall * fall, 0.92, clamp(0.9 - fall * 5, -0.12, 1)) : "");
      hanging.setAttribute("d", drop(mix(126, 134, clamp(grow.value)), Math.max(0, grow.value), pull.value * 0.5));
      if (moving || fall < 0.5) return true;
      spent = -1;
      return false;
    });
  };
}
