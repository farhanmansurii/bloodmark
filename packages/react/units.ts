/** The unit of lengths in the right panel and beside the pointer. The browser keeps the choice. */

import { MM, round } from "./geometry.ts";
import { Store, useStore } from "./store.ts";

/** `per` is one unit in points. An arrow key adds a `step`, a pull goes in `grain`. */
export const UNITS = {
  mm: { name: "Millimetres", per: MM, step: 1, grain: 0.5, digits: 1 },
  cm: { name: "Centimetres", per: MM * 10, step: 0.1, grain: 0.05, digits: 2 },
  in: { name: "Inches", per: 72, step: 0.1, grain: 0.05, digits: 2 },
  pt: { name: "Points", per: 1, step: 1, grain: 1, digits: 1 },
};
export type Unit = keyof typeof UNITS;

const KEY = "bloodmark:unit";
const kept = (): Unit => {
  try {
    const unit = localStorage.getItem(KEY);
    return unit && unit in UNITS ? (unit as Unit) : "mm";
  } catch { return "mm"; }
};
const store = new Store<{ unit: Unit }>({ unit: kept() });
export const useUnit = (): Unit => useStore(store, (now) => now.unit);
export function setUnit(unit: Unit) {
  store.set({ unit });
  try { localStorage.setItem(KEY, unit); } catch { /* Then it is only for now. */ }
}
/** Points as a number in this unit. */
export const lengthIn = (points: number, unit: Unit) => round(points / UNITS[unit].per, UNITS[unit].digits);
