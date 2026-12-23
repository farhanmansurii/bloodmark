// node --experimental-strip-types demo/src/playground/lift.test.mjs
import assert from "node:assert/strict";
import { liftFiles, packFiles } from "./lift.ts";

const uri = (type, fill) => `data:${type};base64,${fill.repeat(300)}`;
const png = uri("image/png", "A");
const jpg = uri("image/jpeg", "B");
const ttf = uri("font/ttf", "C");

const template = JSON.stringify({
  assets: { "deck.jpg": { data: jpg }, small: { src: "a.png" } },
  font_files: [{ name: "Inter", data: ttf }],
  pages: [{ elements: [{ type: "image", data: png }, { type: "image", src: png }, { type: "image", src: "deck.jpg" }, { type: "image", src: uri("image/png", "D") }] }],
});
const lifted = liftFiles(template);
assert.deepEqual(JSON.parse(lifted.text), {
  assets: { small: { src: "a.png" } },
  font_files: [{ name: "Inter", src: "Inter.ttf" }],
  pages: [{ elements: [{ type: "image", src: "image.png" }, { type: "image", src: "image.png" }, { type: "image", src: "deck.jpg" }, { type: "image", src: "image-2.png" }] }],
});
assert.deepEqual(Object.keys(lifted.files), ["deck.jpg", "Inter.ttf", "image.png", "image-2.png"]);
assert.equal(lifted.files["image.png"], png);

const data = liftFiles(JSON.stringify({ club: { logo: png, photos: [jpg] } }), { "logo.png": "another file" });
assert.deepEqual(JSON.parse(data.text), { club: { logo: "logo-2.png", photos: ["photos.jpg"] } });
assert.deepEqual(liftFiles(JSON.stringify({ a: png }), { "known.png": png }), { text: '{\n  "a": "known.png"\n}', files: {} });

for (const text of ['{ "a": "data:text" }', `{ "a": "${png}"`, '{\n "a":1}']) assert.deepEqual(liftFiles(text), { text, files: {} });

assert.deepEqual(liftFiles(packFiles(lifted.text, lifted.files)), lifted);
assert.equal(packFiles('{"pages":[]}', {}), '{"pages":[]}');
assert.throws(() => packFiles('{ "pages": [', { "a.png": png }));
console.log("lift: ok");
