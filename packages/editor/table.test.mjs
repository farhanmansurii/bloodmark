import assert from "node:assert/strict";
import { test } from "node:test";
import {
  copyColumns, copyRows, fillCells, fitColumns, insertColumns, insertRows, lookAt, makeTable, merge, moveColumns, moveLine, moveRows, patchOf, readCells, readCsv, removeColumns, removeRows, setHead, setLook, setText, share, sortRows,
  textsIn, toTableHtml, widthsFor, widthsOf, writeCells,
} from "./table.ts";
import { addTotal, keepTotals, leftOut, likeOthers, removeTotal, totalIn, withFooter } from "./totals.ts";

const all = (table) => textsIn(table, { top: -1, left: 0, bottom: 999, right: table.columns.length - 1 });
const trips = () => ({
  type: "table", id: "trips", x: 0, y: 0, w: 300, h: 90,
  columns: [{ label: "Day", width: 100 }, { label: "Km", width: 100, align: "right" }, { label: "Hours", width: 100, align: "right" }],
  rows: [["Mon", "1,200.00", "8"], ["Tue", "300.50", "3.5"], ["Wed", "99.00", "2"]],
});

test("rows and columns come, go and move", () => {
  const table = trips();
  assert.deepEqual(all(insertRows(table, 1))[2], ["", "", ""]);
  assert.deepEqual(all(removeRows(table, 0, 1)), [["Day", "Km", "Hours"], ["Wed", "99.00", "2"]]);
  assert.deepEqual(all(moveRows(table, 0, 0, 3)).map((row) => row[0]), ["Day", "Tue", "Wed", "Mon"]);
  assert.deepEqual(all(copyRows(table, 0, 0)).map((row) => row[0]), ["Day", "Mon", "Mon", "Tue", "Wed"]);
  assert.deepEqual(all(moveColumns(table, 2, 2, 0))[1], ["8", "Mon", "1,200.00"]);
  assert.deepEqual(all(copyColumns(table, 0, 0))[1], ["Mon", "Mon", "1,200.00", "8"]);
  assert.deepEqual(all(removeColumns(table, 1, 1))[0], ["Day", "Hours"]);
  assert.equal(table.rows.length, 3, "the old table is as it was");
});

test("a column more or less keeps the width of the table", () => {
  const table = trips();
  for (const next of [insertColumns(table, 1), removeColumns(table, 0, 0), copyColumns(table, 0, 1), moveLine(table, 0, 30), moveLine(table, 0, -500), fitColumns(table, [1], [40, 55.5, 30])]) {
    assert.equal(next.w, 300);
    assert.equal(Math.round(widthsOf(next).reduce((sum, one) => sum + one, 0) * 100) / 100, 300);
  }
  assert.deepEqual(widthsOf(moveLine(table, 0, 30)), [130, 70, 100]);
  assert.deepEqual(widthsOf({ ...table, columns: [{ width: 60 }, {}, {}] }), [60, 120, 120]);
  // Room comes from the column that has it.
  assert.deepEqual(share([200, 60, 60], 300, [80, 60, 60]), [180, 60, 60]);
  const wide = widthsFor([600, 40, 40], 400);
  assert.deepEqual(wide.map(Math.round), [320, 40, 40]);
});

test("a cell that covers others follows its columns", () => {
  const table = { ...trips(), rows: [["a", "b", "c"], [{ text: "wide", span: 2 }, "c"]] };
  assert.deepEqual(insertColumns(table, 1).rows[1], [{ text: "wide", span: 3 }, "c"]);
  assert.deepEqual(removeColumns(table, 0, 0).rows[1], ["wide", "c"]);
  assert.deepEqual(moveColumns(table, 2, 2, 1).rows[1], ["wide", "c", ""]);
  assert.deepEqual(merge(table, { top: 1, bottom: 1, left: 0, right: 1 }).rows[1], ["wide", "", "c"]);
  assert.deepEqual(merge(table, { top: 0, bottom: 0, left: 1, right: 2 }).rows[0], ["a", { text: "b c", span: 2 }]);
});

test("the name of a total stays at the left edge", () => {
  const foot = (table) => table.footer[0].cells.map((cell) => (typeof cell === "object" ? `${cell.text} ${cell.align ?? cell.span}` : cell));
  const table = { ...trips(), footer: [{ cells: ["Total", "1,599.50", ""] }] };
  assert.deepEqual(foot(moveColumns(table, 1, 1, 0)), ["1,599.50", "Total", ""], "it goes along when an amount takes its place");
  assert.deepEqual(foot(moveColumns(table, 2, 2, 0)), ["Total left", "", "1,599.50"]);
  assert.deepEqual(foot(moveColumns(moveColumns(table, 2, 2, 0), 0, 0, 3)), ["Total left", "1,599.50", ""]);
  assert.deepEqual(foot(insertColumns(table, 0)), ["Total", "", "1,599.50", ""]);
  assert.deepEqual(foot(removeColumns({ ...table, footer: [{ cells: ["Total", "", "13.5"] }] }, 0, 0)), ["Total left", "13.5"]);
});

test("looks go to whole columns, or to single cells", () => {
  const table = trips();
  const column = setLook(table, { top: 0, bottom: 2, left: 1, right: 1 }, { fill: "#ffeeaa" });
  assert.equal(column.columns[1].fill, "#ffeeaa");
  assert.equal(column.rows[0][1], "1,200.00");
  const cell = setLook(column, { top: 1, bottom: 1, left: 1, right: 1 }, { fill: "#ffffff", bold: true });
  assert.deepEqual(cell.rows[1][1], { text: "300.50", fill: "#ffffff", bold: true });
  assert.equal(lookAt(cell, { row: 1, col: 1 }).fill, "#ffffff");
  assert.equal(lookAt(cell, { row: 0, col: 1 }).fill, "#ffeeaa");
  assert.deepEqual(insertRows(cell, 3).rows[3], ["", "", ""], "the column has the look");
});

test("the first row becomes the header and goes back", () => {
  const off = setHead(trips(), false);
  assert.equal(off.header, false);
  assert.deepEqual(off.rows[0], ["Day", "Km", "Hours"]);
  assert.deepEqual(all(setHead(off, true)), all(trips()));
});

test("cells from a spreadsheet and back", () => {
  const text = 'Name\tNote\r\nAsha\t"two\nlines, ""quoted"""\r\n5" pipe\t\r\n';
  const cells = readCells(text);
  assert.deepEqual(cells, [["Name", "Note"], ["Asha", 'two\nlines, "quoted"'], ['5" pipe', ""]]);
  assert.deepEqual(readCells(writeCells(cells)), cells);
  assert.deepEqual(readCells('a,"b,c"', ","), [["a", "b,c"]]);
  const table = fillCells(trips(), { row: 2, col: 2 }, [["1", "2"], ["3", "4"]]);
  assert.deepEqual(all(table).slice(-2), [["Wed", "99.00", "1", "2"], ["", "", "3", "4"]]);
  assert.match(toTableHtml(trips(), { top: 0, bottom: 0, left: 1, right: 1 }), /<td style="[^"]*text-align:right[^"]*">1,200.00<\/td>/);
});

test("a pasted table finds its header and its numbers", () => {
  const table = makeTable(readCells("Place\tYear\tKm\nHarbour\t2024\t1,200\nMill\t2025\t80\n\t\t"));
  assert.deepEqual(table.columns.map(({ label, align }) => [label, align]), [["Place", undefined], ["Year", "right"], ["Km", "right"]]);
  assert.equal(table.rows.length, 2);
  assert.equal(makeTable([["1", "2"], ["3", "4"]]).header, false);
  assert.equal(makeTable([["Name", "City"], ["Ravi", "Surat"], ["Mina", "Pune"]]).columns[1].label, "City");
});

test("what a whole column shares goes to the column", () => {
  const red = { color: "#b3261e" };
  const table = makeTable([[{ text: "Day", bold: true, fill: "#223344" }, { text: "km", bold: true, fill: "#223344" }], ["Monday", { text: "12", ...red }], [{ text: "Tuesday", fill: "#fff3d6" }, { text: "8", ...red }]]);
  assert.equal(table.header_fill, "#223344");
  assert.deepEqual(table.columns, [{ label: "Day" }, { label: "km", ...red, align: "right" }]);
  assert.deepEqual(table.rows, [["Monday", "12"], [{ text: "Tuesday", fill: "#fff3d6" }, "8"]]);
});

test("a CSV file says which sign stands between its cells", () => {
  assert.deepEqual(readCsv("\ufeffname;km\r\nHarbour;24,5\r\n"), [["name", "km"], ["Harbour", "24,5"]]);
  assert.deepEqual(readCsv('name,note\nHarbour,"calm, cold"'), [["name", "note"], ["Harbour", "calm, cold"]]);
});

test("sorts numbers, dates and words, empty cells last", () => {
  const column = (list) => ({ ...trips(), columns: [{ label: "A" }], rows: list.map((one) => [one]) });
  const sorted = (list, way) => sortRows(column(list), 0, way).rows.map(([one]) => one);
  assert.deepEqual(sorted(["1,200", "", "99", "300"]), ["99", "300", "1,200", ""]);
  assert.deepEqual(sorted(["1,200", "", "99", "300"], -1), ["1,200", "300", "99", ""]);
  assert.deepEqual(sorted(["2 Feb 2025", "13 Jan 2025", "3 Jan 2025"]), ["3 Jan 2025", "13 Jan 2025", "2 Feb 2025"]);
  assert.deepEqual(sorted(["01/02/2025", "15/01/2025"]), ["15/01/2025", "01/02/2025"]);
  assert.deepEqual(sorted(["Wed", "Mon", "Tue"]), ["Mon", "Tue", "Wed"]);
  assert.deepEqual(sorted(["Room 10", "room 9", "Åre", "Zoo"]), ["Åre", "room 9", "Room 10", "Zoo"]);
});

test("a patch holds what changed, and never an old height", () => {
  const table = trips();
  assert.deepEqual(patchOf(table, setText(table, { row: 0, col: 0 }, "Sun")), { rows: [["Sun", "1,200.00", "8"], ...table.rows.slice(1)], h: null });
});

/* Totals */

const footed = (...footer) => ({ ...trips(), footer });
const change = (before, row, col, text) => keepTotals(before, setText(before, { row, col }, text));

test("a total under each column shares one line", () => {
  const one = addTotal(trips(), 1, "sum", "Total");
  assert.deepEqual(one.footer, [{ cells: ["Total", "1,599.50", ""], bold: true }]);
  const two = addTotal(one, 2, "sum", "Total");
  assert.deepEqual(two.footer, [{ cells: ["Total", "1,599.50", "13.5"], bold: true }]);
  // From the right to the left, the name makes room.
  assert.deepEqual(addTotal(trips(), 2, "sum", "Total").footer[0].cells[0], { text: "Total", span: 2 });
  assert.deepEqual(addTotal(addTotal(trips(), 2, "sum", "Total"), 1, "sum", "Total").footer, two.footer);
  assert.equal(addTotal(two, 1, "average", "Average").footer.length, 2);
  assert.deepEqual(totalIn(two, 1), { line: 0, kind: "sum" });
  assert.equal(removeTotal(removeTotal(two, 1), 2).footer, undefined);
});

test("a total follows its column in its own format", () => {
  const table = addTotal(addTotal(trips(), 1, "sum", "Total"), 2, "sum", "Total");
  const { table: next, followed, lost } = change(table, 1, 1, "400.50");
  assert.deepEqual(next.footer[0].cells, ["Total", "1,699.50", "13.5"]);
  assert.deepEqual([followed, lost], [[{ row: 3, col: 1 }], []]);
  assert.equal(change(table, 1, 2, "3").table.footer[0].cells[2], "13");
  assert.equal(keepTotals(table, removeRows(table, 0, 0)).table.footer[0].cells[1], "399.50");
  assert.equal(keepTotals(table, sortRows(table, 1)).followed.length, 0);
  const money = { ...trips(), rows: [["a", "₹94,000.00", ""], ["b", "₹5,000.00", ""]], footer: [{ label: "Total", text: "₹99,000.00" }] };
  money.columns = money.columns.slice(0, 2);
  assert.equal(change(money, 1, 1, "₹2,00,000.00").table.footer[0].text, "₹2,94,000.00");
});

test("the lines of a footer follow each other", () => {
  const table = { ...trips(), columns: trips().columns.slice(0, 2), rows: [["a", "600.00"], ["b", "400.00"]], footer: [
    { label: "Subtotal", text: "1,000.00" }, { label: "Discount 10%", text: "100.00" }, { label: "Tax (18%)", text: "162.00" }, { label: "Total", text: "1,062.00" }] };
  assert.deepEqual(change(table, 0, 1, "1,600.00").table.footer.map(({ text }) => text), ["2,000.00", "200.00", "324.00", "2,124.00"]);
  assert.equal(keepTotals(table, { ...table, footer: table.footer.map((line, i) => (i === 2 ? { ...line, label: "Tax (10%)" } : line)) }).table.footer[2].text, "90.00");
  const simple = { ...table, footer: [{ label: "Subtotal", text: "1,000.00" }, { label: "Tax 18%", text: "180.00" }, { label: "Paid", text: "500.00" }, { label: "Total", text: "680.00" }] };
  const { table: next, lost } = change(simple, 0, 1, "1,600.00");
  assert.deepEqual(next.footer.map(({ text }) => text), ["2,000.00", "360.00", "500.00", "1,860.00"]);
  assert.deepEqual(lost, [{ row: 4, col: 1 }], "nobody knows if what was paid is still right");
  // A new number in the footer counts too.
  const paid = keepTotals(simple, setText(simple, { row: 4, col: 1 }, "1,000.00"));
  assert.equal(paid.table.footer[3].text, "180.00");
});

test("a number that nothing explains is left alone and named", () => {
  const { table, lost } = change(footed({ label: "Total", text: "14.0" }), 0, 2, "9");
  assert.equal(table.footer[0].text, "14.0");
  assert.deepEqual(lost, [{ row: 3, col: 2 }]);
  assert.deepEqual(change(footed({ label: "Total", text: "14.0" }), 0, 0, "Sunday").lost, []);
  assert.deepEqual(leftOut({ ...addTotal(trips(), 1, "sum", "Total"), rows: [["Mon", "1,599.50", ""], ["Tue", "n/a", ""]] }), [{ row: 1, col: 1 }]);
});

test("two explanations that differ are none", () => {
  // Without a name, 5 is the average, the largest and the smallest number.
  const table = { type: "table", w: 100, columns: [{ label: "A" }], rows: [["5"], ["5"]], footer: [{ cells: ["5"] }] };
  const { table: next, lost } = change(table, 0, 0, "9");
  assert.deepEqual([next.footer[0].cells[0], lost], ["5", [{ row: 2, col: 0 }]]);
});

test("averages, counts and rounded rows", () => {
  const average = addTotal(trips(), 2, "average", "Average");
  assert.equal(average.footer[0].cells[1], "4.5");
  assert.equal(change(average, 0, 2, "9").table.footer[0].cells[1], "4.83");
  const count = addTotal(trips(), 0, "count", "Count");
  assert.equal(keepTotals(count, insertRows(setText(count, { row: 0, col: 0 }, ""), 3)).table.footer[0].cells[0].text, "2");
  const thirds = { ...trips(), columns: trips().columns.slice(0, 2), rows: [["a", "33.33"], ["b", "33.33"], ["c", "33.33"]], footer: [{ label: "Total", text: "100.00" }] };
  assert.equal(change(thirds, 0, 1, "43.33").table.footer[0].text, "110.00");
});

test("an amount follows the hours and the rate of its row", () => {
  const table = { type: "table", w: 300, columns: [{ label: "Hours" }, { label: "Rate" }, { label: "Amount" }], rows: [["2", "150.00", "300.00"], ["1", "80.50", "80.50"], ["3", "1,000.00", "3,000.00"]], footer: [{ label: "Total", text: "3,380.50" }] };
  const { table: next, followed } = change(table, 1, 0, "4");
  assert.equal(next.rows[1][2], "322.00");
  assert.equal(next.footer[0].text, "3,622.00");
  assert.equal(followed.length, 2);
  // What someone writes in the cell itself stays.
  assert.equal(change(table, 1, 2, "75.00").table.rows[1][2], "75.00");
  // A new row fills itself when both numbers are there.
  const more = insertRows(table, 3);
  const first = keepTotals(more, setText(more, { row: 3, col: 0 }, "5")).table;
  assert.equal(first.rows[3][2], "");
  assert.equal(keepTotals(first, setText(first, { row: 3, col: 1 }, "10.00")).table.rows[3][2], "50.00");
});

test("a typed number looks like the others", () => {
  const table = trips();
  assert.equal(likeOthers(table, { row: 0, col: 1 }, "1300"), "1,300.00");
  assert.equal(likeOthers(table, { row: 0, col: 1 }, "1300.555"), "1,300.555");
  assert.equal(likeOthers(table, { row: 0, col: 1 }, "1200"), "1200", "typed a second time, it stays");
  assert.equal(likeOthers(table, { row: 0, col: 2 }, "7"), "7");
  assert.equal(likeOthers(table, { row: 0, col: 0 }, "7"), "7");
  assert.equal(likeOthers({ ...table, rows: [["", "₹2,94,000", ""], ["", "₹500", ""]] }, { row: 1, col: 1 }, "150000"), "₹1,50,000");
});

test("the totals of pasted rows become the footer", () => {
  const foot = (rows) => withFooter(makeTable(rows)).footer?.map(({ cells }) => cells.join("|"));
  const rows = [["Part", "Count", "Price"], ["Rail", "2", "300.00"], ["Clamp", "4", "80.50"]];
  assert.deepEqual(foot([...rows, ["Total", "", "380.50"]]), ["Total||380.50"]);
  assert.deepEqual(foot([...rows, ["Subtotal", "", "380.50"], ["Tax 18%", "", "68.49"], ["Total", "", "448.99"]]), ["Subtotal||380.50", "Tax 18%||68.49", "Total||448.99"]);
  assert.equal(foot([...rows, ["Total", "", "400.00"]]), undefined, "a wrong total is a row like the others");
  assert.equal(foot([["1", "Rail"], ["2", "Clamp"], ["3", "Cable"]]), undefined, "row numbers are no total");
  // Totals of groups stand between the rows.
  assert.equal(foot([["A", "1"], ["B", "2"], ["Total", "3"], ["C", "4"], ["D", "5"], ["Total", "9"], ["All", "12"]]), undefined);
});
