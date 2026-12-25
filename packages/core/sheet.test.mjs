import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { readNumber, writeNumber } from "./src/cells.ts";
import { dataOf, fileNames, matchColumns, readSheet } from "./src/index.ts";
import { zip } from "./src/zip.ts";

const bytes = (text) => new TextEncoder().encode(text);
const csv = (text) => readSheet(bytes(text));
const shown = ({ lines }) => lines.map(({ cells }) => cells.map(({ text }) => text));

/** An Excel file with the parts that Excel writes. */
function excel(rows, { book = "", formats = [], strings = "", state = "" } = {}) {
  const parts = {
    "_rels/.rels": `<Relationships><Relationship Id="rId1" Type="http://x/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns:r="r">${book}<sheets><sheet name="Notes" sheetId="1" state="hidden" r:id="rId9"/><sheet name="People" sheetId="2" ${state} r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId2" Type="http://x/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId3" Type="http://x/relationships/sharedStrings" Target="/xl/sharedStrings.xml"/><Relationship Id="rId4" Type="http://x/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst>${strings}</sst>`,
    "xl/styles.xml": `<styleSheet><numFmts>${formats.map((code, i) => `<numFmt numFmtId="${170 + i}" formatCode="${code}"/>`).join("")}</numFmts><cellStyleXfs><xf numFmtId="9"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/>${formats.map((_, i) => `<xf numFmtId="${170 + i}"/>`).join("")}</cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet><sheetData>${rows}</sheetData></worksheet>`,
  };
  return zip(Object.entries(parts).map(([name, text]) => ({ name, bytes: bytes(text) })));
}

test("reads Excel: shared words, dates, formulas, gaps and hidden lines", async () => {
  const file = excel(
    `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Born</t></is></c><c r="D1" t="str"><v>Fee &amp; tax</v></c></row>
     <row r="3" hidden="1"><c r="A3" t="s"><v>1</v></c><c r="B3" s="1"><v>46356</v></c><c r="D3" s="2"><f>1+1</f><v>1234.5</v></c></row>
     <row r="4"><c r="A4"/></row>
     <row r="5"><c r="A5" t="e"><v>#N/A</v></c><c r="B5" s="3"><v>46356.75</v></c><c r="D5"><f>A1</f></c></row>`,
    { formats: ["&quot;₹&quot;#,##0.00", "dd/mm/yyyy h:mm AM/PM"], strings: "<si><t>Name</t></si><si><r><t xml:space='preserve'>Zoë </t></r><r><t>Berg</t></r><rPh><t>x</t></rPh></si>" },
  );
  const sheet = await readSheet(file);
  assert.deepEqual([sheet.name, sheet.columns, sheet.lines.map((one) => one.line)], ["People", ["Name", "Born", "", "Fee & tax"], [3, 5]]);
  assert.deepEqual(shown(sheet), [["Zoë Berg", "30 November 2026", "", "₹1,234.50"], ["#N/A", "30/11/2026 6:00 PM", "", ""]]);
  assert.equal(sheet.lines[0].cells[3].number, 1234.5);
  assert.match(sheet.lines[1].cells[0].wrong, /#N\/A/);
  assert.match(sheet.lines[1].cells[3].wrong, /without a result/);
  assert.match(sheet.notes.join(), /1 hidden line is used too/);
  await assert.rejects(readSheet(file, { sheet: "Peple" }), /There is no sheet "Peple"\. The file has: Notes, People\./);
  assert.equal((await readSheet(excel(`<row><c t="str"><v>D</v></c></row><row><c s="1"><v>44894</v></c></row>`, { book: `<workbookPr date1904="1"/>` }))).lines[0].cells[0].text, "30 November 2026");
});

test("reads packed files, and says what to do with other ones", async () => {
  const words = bytes("Name\nAda"), packed = deflateRawSync(words), file = zip([{ name: "a", bytes: packed }]);
  // The way that Excel packs: number 8 in both headers.
  const { unzip } = await import("./src/unzip.ts");
  file[8] = 8;
  file[file.length - 22 - 47 + 10] = 8;
  assert.deepEqual(await unzip(file).get("a")(), new Uint8Array(words));
  await assert.rejects(readSheet(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0)), /old kind.*password/);
  await assert.rejects(readSheet(file), /no Excel file/);
  await assert.rejects(csv("Name"), /no lines below/);
  await assert.rejects(csv('Name\n"Ada'), /line 2 never ends/);
});

test("reads CSV from every program", async () => {
  assert.deepEqual(shown(await csv('\ufeffName,Note\r\n"Berg, Zoë","He said ""hi""\r\nand left"\r\n\r\nAda,\r\n')), [["Berg, Zoë", 'He said "hi"\nand left'], ["Ada", ""]]);
  assert.deepEqual((await csv('Name,Note\n"a\nb",x\nc,d')).lines.map((one) => one.line), [2, 4]);
  assert.deepEqual(shown(await csv("sep=;\nName;Fee\nAda;1,5")), [["Ada", "1,5"]]);
  assert.deepEqual(shown(await csv("Name;Fee, net\nAda;12,50")), [["Ada", "12,50"]]);
  assert.deepEqual(shown(await csv("Our class\nName,Likes\nAda,a;b\nBo,c")), [["Ada", "a;b"], ["Bo", "c"]]);
  assert.deepEqual(shown(await readSheet(Uint8Array.from(Buffer.from("\ufeffName\tFee\nआशा\t5", "utf16le")))), [["आशा", "5"]]);
  const old = await readSheet(Uint8Array.from(Buffer.from("Name\nJos\xe9", "latin1")));
  assert.equal(shown(old)[0][0], "José");
  assert.match(old.notes[0], /not in UTF-8/);
  const titled = await csv("Class of 2026,,\n,,\nName,Mark,Date\nAda,9,today");
  assert.deepEqual([titled.columns, titled.lines[0].line], [["Name", "Mark", "Date"], 4]);
});

test("numbers look as in the sheet, and a number that can mean two things is none", () => {
  for (const [value, format, text] of [
    [0.1 + 0.2, "", "0.3"], [1.005, "0.00", "1.01"], [231, "00000", "00231"], [0.185, "0.0%", "18.5%"], [-5, "#,##0;(#,##0)", "(5)"], [1234567.5, "#,##0.0#", "1,234,567.5"], [-0.001, "0.00", "0.00"],
    [1200, `[$₹-4009] #,##0`, "₹ 1,200"], [1234567, `[&gt;=100000]##\\,##\\,##0;#,##0`.replace("&gt;", ">"), "1234567"], [9876543210, "", "9876543210"], [12, `0" kg"`, "12 kg"], [1500, "0,", "1500"],
  ]) assert.equal(writeNumber(value, format), text, format);
  for (const [text, number] of [["1,234.50", 1234.5], ["₹ 1,23,456", 123456], ["Rs. 500/-", 500], ["1.234,50", 1234.5], ["12,5", 12.5], ["(75)", -75], ["-3", -3], ["18%", 0.18], [".5", 0.5]]) assert.equal(readNumber(text)?.number, number, text);
  for (const text of ["", "abc", "1.2.3", "12 to 14", "1,2,3", "0x10", "1e5"]) assert.equal(readNumber(text), null, text);
});

const slip = { month: "November 2026", person: "Asha Verma", employee: { name: "Imran", number: "0231" }, company: { name: "Tea" }, gst: 18, earnings: [{ name: "Basic pay", amount: 42000 }, { name: "Bonus", amount: 1 }] };
test("matches a column only when its name is clear", () => {
  const paths = (...columns) => matchColumns(columns, slip).map((one) => one.path);
  assert.deepEqual(paths("Person", "employee_name", "Employee number", "BASIC PAY", "earnings[1].amount"), ["person", "employee.name", "employee.number", "earnings[0].amount", "earnings[1].amount"]);
  assert.deepEqual(paths("Name", "Student", "Person", "person"), [undefined, undefined, undefined, undefined]);
  assert.deepEqual(matchColumns(["Name"], { person: "A", school: { name: "B" } })[0], { column: "Name", index: 0, path: undefined, could: ["school.name"] });
});

test("the data of a line keeps the kinds of the example, and says what is wrong", async () => {
  const sheet = await readSheet(excel(
    `<row><c t="str"><v>Month</v></c><c t="str"><v>Employee number</v></c><c t="str"><v>GST</v></c><c t="str"><v>Basic pay</v></c></row>
     <row><c s="1"><v>46356</v></c><c s="2"><v>77</v></c><c s="3"><v>0.12</v></c><c t="str"><v>42,500.50</v></c></row>
     <row><c/><c t="str"><v>A1</v></c><c t="str"><v>x</v></c><c/></row>`, { formats: ["0000", "0%"] }));
  const matches = matchColumns(sheet.columns, slip), [good, bad] = sheet.lines.map((line) => dataOf(line, matches, slip));
  assert.deepEqual([good.data.month, good.data.employee, good.data.gst, good.data.earnings, good.problems], ["November 2026", { name: "Imran", number: "0077" }, 12, [{ name: "Basic pay", amount: 42500.5 }, { name: "Bonus", amount: 1 }], []]);
  assert.deepEqual(bad.problems.map((one) => `${one.level} ${one.line} ${one.column}`), ["warning 3 Month", "error 3 GST", "error 3 Basic pay"]);
  assert.equal(slip.gst, 18);
});

test("each PDF has a name of its own that every computer takes", async () => {
  const sheet = await csv("No,Person\n1,A/B: c?\n2,आशा\n3,Zoë.");
  assert.deepEqual(fileNames(sheet, matchColumns(sheet.columns, { no: 1, person: "x" })), ["01 A B c.pdf", "02 आशा.pdf", "03 Zoë.pdf"]);
});
