/** What stands in the bar beside a table. */

import { FUNCTIONS, formulaAt, isFormula, tryFormula } from "@bloodmark/editor/formulas";
import { Act, take, type BarPart } from "../canvas/controls";
import { useNow, useSession } from "../session.ts";
import { Button, Icon, Menu, type MenuItem } from "../ui";
import { cellsIn, openTable, typeIn } from "./cells.ts";

export const TABLE_BAR: BarPart = {
  id: "table", when: (els) => els.length === 1 && Boolean(openTable(els[0])), clear: [18, 8],
  body: () => <><Calculate /><Act id="header" /></>,
};

/** The totals of a column, and a formula in a cell. A cell that has a formula shows it. */
function Calculate() {
  const session = useSession();
  const { t, actions } = session;
  useNow((s) => s.part);
  const now = cellsIn(session);
  const formula = now ? formulaAt(now.table, now.at) : undefined;
  const items = () => ["formula", "", "total-sum", "total-average", "total-smallest", "total-largest", "total-count"].flatMap((id): MenuItem[] => {
    const action = actions.find((one) => one.id === id);
    if (!action) return ["-"];
    const off = !action.when!(session);
    const item = { label: t(action.label), icon: action.icon, disabled: off, note: off ? t(action.needs!) : undefined };
    return [{
      ...item, ...(action.on ? { checked: !off && action.on(session) } : {}),
      onPoint: () => (action.live && !off ? session.try(action) : session.cancel()), onSelect: () => take(session, action),
    }];
  });
  return (
    <>
      {formula !== undefined && <Button size="s" kind="ghost" data-tip={t("Change the formula")} aria-label={`${t("Change the formula")}: ${formula}`} onClick={() => typeIn(session)}><span className="ed-formula">={formula}</span></Button>}
      <Menu size="s" square label={t("Calculate")} items={items} onLeave={() => session.cancel()}><Icon name="sum" /></Menu>
    </>
  );
}

const HINTS: Record<(typeof FUNCTIONS)[number], [face: string, tip: string]> = {
  sum: ["sum", "Adds up a column or some cells: sum(C)"], average: ["average", "The mean of a column: average(C)"], min: ["min", "The smallest number: min(C)"], max: ["max", "The largest number: max(C)"],
  count: ["count", "How many cells have something in them: count(C)"], round: ["round", "Fewer digits after the point: round(C2, 2)"], abs: ["abs", "A number without its minus: abs(C2)"], if: ["if", 'One thing or another: if(B2 > 10, "Yes", "No")'],
};
/** While someone types a formula: what comes out of it, and the functions. */
export function FormulaBar({ typed }: { typed: string }) {
  const session = useSession();
  const { t } = session;
  // The saved table, so the half-written formula in the cell does not count.
  const now = cellsIn(session, session.editor.doc);
  if (!now || !isFormula(typed)) return null;
  const isWaiting = /[=(+\-*/×÷−,;:<>]\s*$/.test(typed);
  const { text, wrong } = tryFormula(now.table, now.at, typed);
  const half = /[\p{L}]+$/u.exec(typed)?.[0].toLowerCase();
  const near = half ? FUNCTIONS.filter((name) => name.startsWith(half)) : [];
  return (
    <>
      <p className="ed-result" role="status" data-wrong={(wrong && !isWaiting) || undefined}>
        {isWaiting ? t("Click a cell or a column") : wrong ? t(wrong) : <>= <b>{text || t("empty")}</b></>}
      </p>
      <span className="ed-rule" />
      {(near.length ? near : FUNCTIONS).map((name) => <Button key={name} size="s" kind="ghost" data-tip={t(HINTS[name][1])} onClick={() => session.formula?.put(`${name}(`)}>{HINTS[name][0]}</Button>)}
    </>
  );
}
