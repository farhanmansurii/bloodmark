// node --experimental-strip-types demo/src/playground/values.test.mjs
import assert from "node:assert/strict";
import { isDate, label, pathOf, plus, readAny, readList, readNumber, readRows, room, singular, touches } from "./values.ts";

const names = { site_name: "Site name", siteName: "Site name", hdmi: "HDMI", crm: "CRM", street: "Street", threshold: "Threshold", qty: "Qty", upi_id: "UPI ID", SKU: "SKU", kwp: "kWp", "गाँव": "गाँव", "": "No name" };
for (const [key, name] of Object.entries(names)) assert.equal(label(key), name);
for (const [key, name] of Object.entries({ lines: "line", items: "item", taxes: "tax", addresses: "address", address: "address", categories: "category", status: "status" })) assert.equal(singular(key), name);
assert.equal(singular("signed", "row"), "row");
assert.equal(pathOf(["lines", 2, "rate"]), "lines[2].rate");
assert.ok(touches("lines[]", "lines[2].rate") && touches("site", "site.name") && !touches("lines[1]", "lines[2]") && !touches("site", "site_name"));

const numbers = {
  "12": 12, "-5": -5, "−5": -5, "99999999.99": 99999999.99, "0.5": 0.5, ".5": 0.5, "12.": 12, "1e3": 1000,
  "1,71,000.00": 171000, "12,480.00": 12480, "1,000,000": 1000000, "₹ 1,71,000": 171000, "Rs. 500/-": 500, "EUR 12,480.00": 12480, "(1,200.50)": -1200.5,
  "12,5": 12.5, "0,500": 0.5, "1.234,50": 1234.5, "12 500,75": 12500.75,
};
for (const [text, number] of Object.entries(numbers)) assert.equal(readNumber(text), number, text);
for (const text of ["", "-", "12x", "abc", "18%", "1,2,3", "1.2.3", "12,345,67", "(5", "1 2", "0x10", "Infinity", "2026-12-23"]) assert.equal(readNumber(text), null, text);

assert.equal(plus(0.1, 0.2), 0.3);
assert.equal(plus(7.9, 0.1), 8);
assert.equal(plus(-0.05, 0.1), 0.05);
assert.equal(room(20.7), 4);
assert.equal(room(20.700000000000003), 6);
assert.equal(room(171000, "en-IN"), 8);

assert.equal(readAny("12"), 12);
assert.equal(readAny("0042"), "0042");
assert.equal(readAny("1.50"), "1.50");
assert.equal(readAny(""), null);
assert.ok(isDate("2026-12-23") && !isDate("2026-02-30") && !isDate("23-12-2026"));

assert.deepEqual(readRows("Plank\t12\t14,250\r\nRudder\t1\t88000\r\n"), [["Plank", "12", "14,250"], ["Rudder", "1", "88000"]]);
assert.deepEqual(readRows('"Deck ""A""\nsouth side"\t4\n5" pipe\t\t'), [['Deck "A"\nsouth side', "4"], ['5" pipe', "", ""]]);
assert.deepEqual(readRows("one cell"), [["one cell"]]);

const lists = {
  "16.2\n17.1\n17.4\n": 3, "16.2\t17.1": 2, "16.2, 17.1, 17.4": 3, "16,2; 17,1": 2, "1 2 3": 3, "1,2,3": 3, "[\n  16.2,\n  17.1\n]": 2, "High\n16.2\n17.1": 2, "High\n16.2\nno": 2, "n/a\n16.2\n17.1": 3,
  "1,71,000": 1, "1 000": 1, "two words": 1,
};
for (const [text, count] of Object.entries(lists)) assert.equal(readList(text).length, count, text);
assert.deepEqual(readList("16,2; 17,1").map(readNumber), [16.2, 17.1]);
console.log("values: ok");
