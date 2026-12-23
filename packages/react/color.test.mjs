import assert from "node:assert/strict";
import { coloursIn, readHex, toHex, toHsv } from "./color.ts";

for (const hex of ["#000000", "#ffffff", "#1a365d", "#d97706", "#0f766e", "#ff0000", "#00ff00", "#0000ff", "#7f7f7f"]) assert.equal(toHex(toHsv(hex)), hex);
assert.equal(readHex(" ABC "), "#aabbcc");
assert.equal(readHex("#1A365D"), "#1a365d");
assert.equal(readHex("none"), null);
assert.deepEqual(
  coloursIn({ version: 1, pages: [{ elements: [{ type: "rect", fill: "#FFF" }, { type: "text", text: "#123456", color: "#1a365d" }, { type: "rect", fill: { type: "linear", stops: [{ color: "#1a365d" }] } }] }] }),
  ["#1a365d", "#ffffff"],
);
console.log("color ok");
