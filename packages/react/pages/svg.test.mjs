import assert from "node:assert/strict";
import { test } from "node:test";
import { toSvg } from "./svg.ts";

const op = (kind, more = {}) => ({ kind, rule: 0, cap: 0, join: 0, font: 0, opacity: 1, x: 0, y: 0, w: 0, h: 0, x2: 0, y2: 0, radius: 0, stroke: 0, size: 0, dashOffset: 0, color: "rgba(16,32,48,1)", image: 0, gradient: 0, m: [1, 0, 0, 1, 0, 0], dash: [], path: [], text: "", ...more });
const box = [{ kind: 1, p: [0, 0] }, { kind: 2, p: [10, 0.12345] }, { kind: 3, p: [1, 2, 3, 4, 5, 6] }, { kind: 4, p: [] }];

test("a page as SVG has the same steps as on the canvas", () => {
  const picture = {
    bitmaps: [], gradients: [{ radial: false, x1: 0, y1: 0, x2: 0, y2: 10, r: 0, stops: [{ offset: 0, color: "rgba(255,0,0,1)" }, { offset: 1, color: "rgba(0,0,255,0.5)" }] }],
    pages: [{ w: 200, h: 100, ops: [op(10), op(12, { path: box }), op(13, { path: box, gradient: 1 }), op(11), op(9, { x: 20, y: 30, size: 12, text: "Tea & <cake>", opacity: 0.5 }), op(12, { path: box })] }],
  };
  const svg = toSvg(picture, 0, { x: 10, y: 20, w: 90, h: 45 }, false);
  assert.match(svg, /^<svg [^>]*width="120" height="60" viewBox="10 20 90 45">/);
  assert.match(svg, /<g clip-path="url\(#bm-1\)"><path d="M0 0L10 0\.123C1 2 3 4 5 6Z" fill="url\(#bm-2\)"\/><\/g>/);
  assert.match(svg, /<stop offset="1" stop-color="#0000ff" stop-opacity="0\.5"\/>/);
  assert.match(svg, /<text transform="matrix\(1 0 0 -1 20 30\)"[^>]*fill="#102030" opacity="0\.5">Tea &#38; &#60;cake&#62;<\/text>/);
  // A cut without an end still closes its group.
  assert.equal(svg.match(/<g[ >]/g).length, svg.match(/<\/g>/g).length);
  assert.doesNotMatch(svg, /undefined|NaN/);
});
