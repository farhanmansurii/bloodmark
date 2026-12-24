import assert from "node:assert/strict";
import { test } from "node:test";
import { calc, calculate, cellsOf, forRow, formulaAt, setFormula, tidyFormula, tryFormula, usesRow } from "./formulas.ts";
import { copyRows, insertColumns, insertRows, moveColumns, moveRows, removeColumns, removeRows, setHead, setText, sortRows, textsIn } from "./table.ts";
import { addTotal, settled, switchTotal } from "./totals.ts";

const F = (formula) => ({ text: "", formula });
const bill = () => calc({
  type: "table", id: "bill", x: 0, y: 0, w: 400,
  columns: [{ label: "Item", width: 100 }, { label: "Qty", width: 100 }, { label: "Unit price", width: 100 }, { label: "Amount", width: 100 }],
  rows: [["Panel", "10", "₹1,200.00", F("B1*C1")], ["Cable", "2.5", "₹45.50", F("B2*C2")], ["Bolt", "", "", F("B3*C3")]],
  footer: [{ cells: [{ text: "Total", span: 3 }, F("sum(D)")] }, { cells: [{ text: "With tax", span: 3 }, F("D4*118%")] }],
});
const column = (table, col) => textsIn(table, { top: 0, left: col, bottom: 99, right: col }).flat();
const formulas = (table, col) => [...table.rows.keys(), ...(table.footer ?? []).keys()].length && [...table.rows, ...(table.footer ?? [])].map((_, row) => formulaAt(table, { row, col }));

test("formulas print like the numbers that they use", () => {
  assert.deepEqual(column(bill(), 3), ["₹12,000.00", "₹113.75", "", "₹12,113.75", "₹14,294.23"]);
  const say = (typed) => calculate(typed).text;
  assert.equal(say("=1200*1.18"), "1416");
  assert.equal(say("2 + 3 * (4 - 1)"), "11");
  assert.equal(say("₹1".slice(1) + "/3"), "0.33");
  assert.equal(say("-2 * -3"), "6");
  assert.equal(say("200 + 200 * 10%"), "220");
  assert.equal(say('if(3 > 2, "Yes", "No")'), "Yes");
  assert.equal(say("round(10/3, 1)"), "3.3");
  assert.equal(say("max(1, 9; 4)"), "9");
});

test("a formula that does not work says why", () => {
  const code = (typed) => calculate(typed).text;
  assert.equal(code("1/0"), "#DIV/0!");
  assert.equal(code("2 *"), "#ERROR!");
  assert.equal(code("nope(2)"), "#NAME?");
  assert.equal(code(""), "#ERROR!");
  assert.equal(tryFormula(bill(), { row: 0, col: 1 }, "=D1").text, "#LOOP!");
  assert.equal(tryFormula(bill(), { row: 0, col: 1 }, "=A1*2").text, "#VALUE!");
  assert.equal(tryFormula(bill(), { row: 0, col: 1 }, "=Z9").text, "#REF!");
  assert.ok(tryFormula(bill(), { row: 0, col: 1 }, "=A1*2").wrong.includes("Panel"));
});

test("names of columns become letters", () => {
  const table = bill();
  assert.equal(tidyFormula(table, "= qty × unit price"), "B * C");
  assert.equal(tidyFormula(table, "=[Unit price]*2"), "C*2");
  assert.equal(tidyFormula(table, "=SUM(amount"), "sum(D)");
  assert.equal(tryFormula(table, { row: 0, col: 3 }, "=qty*unit price").text, "₹12,000.00");
  assert.deepEqual(cellsOf(table, { row: 0, col: 3 }, "=B1*C1"), [{ row: 0, col: 1 }, { row: 0, col: 2 }]);
  assert.equal(cellsOf(table, { row: 3, col: 3 }, "=sum(D").length, 3);
});

test("a formula in an empty column fills all its rows", () => {
  const bare = { ...bill(), footer: undefined, rows: bill().rows.map((row) => [...row.slice(0, 3), ""]) };
  assert.deepEqual(formulas(setFormula(bare, { row: 1, col: 3 }, "=B2*C2"), 3), ["B1*C1", "B2*C2", "B3*C3"]);
  assert.deepEqual(formulas(setFormula(bare, { row: 0, col: 3 }, "=sum(C)"), 3), ["sum(C)", undefined, undefined]);
  assert.ok(usesRow("B2*C2", 1) && usesRow("B*C", 1) && !usesRow("sum(C)", 1));
  assert.equal(forRow("B2*C$9", 1, 4), "B5*C9");
});

test("formulas follow rows and columns", () => {
  const table = bill();
  assert.deepEqual(formulas(insertRows(table, 1), 3), ["B1*C1", "B2*C2", "B3*C3", "B4*C4", "sum(D)", "D5*118%"]);
  assert.deepEqual(formulas(insertRows(table, 3), 3), ["B1*C1", "B2*C2", "B3*C3", "B4*C4", "sum(D)", "D5*118%"]);
  assert.deepEqual(formulas(removeRows(table, 0, 0), 3), ["B1*C1", "B2*C2", "sum(D)", "D3*118%"]);
  assert.deepEqual(formulas(removeRows(table, 3, 3), 3), ["B1*C1", "B2*C2", "B3*C3", "#REF!*118%"]);
  assert.deepEqual(formulas(moveRows(table, 0, 0, 3), 3).slice(0, 3), ["B1*C1", "B2*C2", "B3*C3"]);
  assert.deepEqual(formulas(copyRows(table, 0, 0), 3), ["B1*C1", "B2*C2", "B3*C3", "B4*C4", "sum(D)", "D5*118%"]);
  assert.deepEqual(formulas(insertColumns(table, 1), 4), ["C1*D1", "C2*D2", "C3*D3", "sum(E)", "E4*118%"]);
  assert.deepEqual(formulas(moveColumns(table, 1, 1, 3), 3).slice(0, 2), ["C1*B1", "C2*B2"]);
  assert.deepEqual(formulas(removeColumns(table, 0, 0), 2), ["A1*B1", "A2*B2", "A3*B3", "sum(C)", "C4*118%"]);
  assert.equal(calc(removeColumns(table, 1, 1)).rows[0][2].text, "#REF!");
  assert.deepEqual(column(calc(sortRows(table, 1, 1)), 3).slice(0, 2).sort(), ["₹113.75", "₹12,000.00"]);
  assert.equal(formulaAt(setHead(table, false), { row: 1, col: 3 }), "B2*C2");
  const range = { ...table, footer: [{ cells: ["", "", "", F("sum(D1:D3)")] }] };
  assert.equal(formulaAt(insertRows(range, 3), { row: 4, col: 3 }), "sum(D1:D4)");
  assert.equal(formulaAt(removeRows(range, 1, 1), { row: 2, col: 3 }), "sum(D1:D2)");
});

test("a new number brings formulas and plain totals up to date", () => {
  const table = bill();
  assert.deepEqual(column(settled(table, setText(table, { row: 2, col: 1 }, "4")), 3).slice(3), ["₹12,113.75", "₹14,294.23"]);
  const next = settled(table, setText(setText(table, { row: 2, col: 1 }, "4"), { row: 2, col: 2 }, "₹2.00"));
  assert.deepEqual(column(next, 3), ["₹12,000.00", "₹113.75", "₹8.00", "₹12,121.75", "₹14,303.67"]);
  assert.equal(formulaAt(setText(table, { row: 0, col: 3 }, "5"), { row: 0, col: 3 }), undefined);
  const plain = addTotal({ ...table, footer: undefined }, 3, "sum", "Total");
  assert.equal(column(settled(plain, setText(plain, { row: 0, col: 1 }, "1")), 3).at(-1), "₹1,313.75");
});

test("a total from the menu is a formula that follows its column", () => {
  const bare = { ...bill(), footer: undefined };
  const sum = switchTotal(bare, 3, "sum", "Total");
  assert.deepEqual(sum.footer[0].cells.map((cell) => cell.formula ?? cell.text ?? cell), ["Total", "sum(D)"]);
  assert.equal(column(settled(sum, setText(sum, { row: 1, col: 1 }, "1")), 3).at(-1), "₹12,045.50");
  const average = switchTotal(sum, 3, "average", "Average");
  assert.deepEqual([average.footer.length, column(average, 3).at(-1)], [1, "₹6,056.88"]);
  assert.equal(switchTotal(average, 3, "average", "Average").footer, undefined);
  // What people wrote themselves stays.
  const taxed = { ...bill(), footer: [{ cells: ["Tax", "", "", F("sum(D)*18%")] }] };
  assert.equal(switchTotal(calc(taxed), 3, "sum", "Total").footer.length, 2);
});
