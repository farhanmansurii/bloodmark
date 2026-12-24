/** Ready-made tables. They stay ordinary tables: people type in the cells, and the formulas follow. */

import type { Element } from "@bloodmark/editor";
import { calc } from "@bloodmark/editor/formulas";
import type { Cell, Table } from "@bloodmark/editor/table";
import type { Block, Box } from "../blocks.ts";
import { dress, emptyTable } from "../table/make.ts";

const sum = (formula: string, look = {}): Cell => ({ text: "", formula, ...look });
/** The first column holds words, the others numbers. `shares` says how wide they are. */
function numbers({ session, w, look }: Box, names: string[], shares: number[], rows: Cell[][], footer?: [name: string, ...cells: Cell[]][]): Element {
  const { t } = session;
  const all = shares.reduce((a, b) => a + b, 0);
  const free = names.length - 1;
  return calc(dress(session, {
    type: "table", x: 0, y: 0, w, columns: names.map((label, i) => ({ label: t(label), width: Math.round((w * shares[i]) / all), align: i ? "right" : "left" })),
    rows: rows.map(([name, ...rest]) => [t(name as string), ...rest]),
    ...(footer ? { footer: footer.map(([name, ...cells], i) => ({ cells: [{ text: t(name), span: free - cells.length + 1 }, ...cells], ...(i === footer.length - 1 ? { bold: true } : {}) })) } : {}),
  } as unknown as Table, look)) as Element;
}
const PRICES: Cell[][] = [["First item", "2", "1,200.00", sum("B1*C1")], ["Second item", "5", "80.00", sum("B2*C2")], ["Third item", "1", "450.00", sum("B3*C3")]];

export const TABLES: Block[] = [
  { id: "table", name: "Table", words: "grid rows columns cells empty", group: "data", size: { w: 420 }, picture: { w: 260 }, make: (_, { w, session, look }) => {
    const table = emptyTable(session, 3, 3);
    return { ...dress(session, { ...table, w, columns: table.columns.map((column) => ({ ...column, width: w / 3 })) }, look), x: 0, y: 0 } as Element;
  } },
  { id: "price-table", name: "Price table", words: "invoice quote items quantity rate amount total calculate sum table", group: "data", size: { w: 460 }, picture: { w: 300 }, make: (_, box) =>
    numbers(box, ["Item", "Qty", "Rate", "Amount"], [5, 2, 3, 3], PRICES, [["Total", sum("sum(D)")]]) },
  { id: "tax-table", name: "Prices with tax", words: "invoice gst vat subtotal total calculate percent table", group: "data", size: { w: 460 }, picture: { w: 300 }, make: (_, box) =>
    numbers(box, ["Item", "Qty", "Rate", "Amount"], [5, 2, 3, 3], PRICES, [["Subtotal", sum("sum(D)")], ["Tax", "18%", sum("D4*C5")], ["Total", sum("D4+D5")]]) },
  { id: "budget-table", name: "Budget", words: "plan costs spent left money calculate table", group: "data", size: { w: 460 }, picture: { w: 300 }, make: (_, box) =>
    numbers(box, ["Costs", "Planned", "Spent", "Left"], [4, 3, 3, 3], [["Material", "5,000.00", "3,200.00", sum("B1-C1")], ["Work", "2,500.00", "2,800.00", sum("B2-C2")], ["Travel", "600.00", "150.00", sum("B3-C3")]], [["Total", sum("sum(B)"), sum("sum(C)"), sum("sum(D)")]]) },
];
