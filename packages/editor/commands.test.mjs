import assert from "node:assert/strict";
import test from "node:test";
import { Editor, applyCommand, assignIds, findElement, invertCommand, snapMove } from "./index.ts";
import { guardCommand } from "./policy.ts";

const doc = assignIds({
  version: 1,
  pages: [
    {
      size: "A4",
      elements: [
        { type: "rect", id: "a", x: 10, y: 10, w: 20, h: 20, fill: "#000000" },
        { type: "rect", id: "b", x: 40, y: 10, w: 20, h: 20, fill: "#ffffff" },
      ],
    },
  ],
});

const moved = applyCommand(doc, { op: "move", ids: ["a"], dx: 5, dy: -2 });
assert(moved.pages[0].elements[0].x === 15, "move x");
assert(doc.pages[0].elements[0].x === 10, "original stays");

const ed = new Editor(doc);
ed.dispatch({ op: "move", ids: ["a"], dx: 8, dy: 0 });
assert(ed.doc.pages[0].elements[0].x === 18, "dispatch move");
ed.undo();
assert(ed.doc.pages[0].elements[0].x === 10, "undo move");
ed.redo();
assert(ed.doc.pages[0].elements[0].x === 18, "redo move");

const beforeGroup = ed.doc;
ed.dispatch({ op: "group", ids: ["a", "b"] });
assert(ed.doc.pages[0].elements.length === 1, "grouped");
assert(ed.doc.pages[0].elements[0].type === "group", "group type");
assert(ed.past.at(-1).inverse.op === "ungroup", "group inverse is ungroup");
ed.undo();
assert(ed.doc.pages[0].elements.length === 2, "ungroup via undo");
assert(
  JSON.stringify(ed.doc.pages[0].elements.map((e) => e.id)) ===
    JSON.stringify(beforeGroup.pages[0].elements.map((e) => e.id)),
  "group undo restores ids",
);

ed.dispatch({ op: "duplicate", ids: ["a"] });
assert(ed.doc.pages[0].elements.length === 3, "duplicate");
assert(ed.past.at(-1).inverse.op === "delete", "duplicate inverse deletes copies");
ed.undo();
assert(ed.doc.pages[0].elements.length === 2, "undo duplicate");

ed.dispatch({ op: "reorder", id: "a", dir: "front" });
assert(ed.doc.pages[0].elements[1].id === "a", "reorder front");
assert(ed.past.at(-1).inverse.op === "place", "reorder inverse places");
ed.undo();
assert(ed.doc.pages[0].elements[0].id === "a", "undo reorder");

ed.dispatch({ op: "delete", ids: ["a"] });
assert(!ed.doc.pages[0].elements.some((e) => e.id === "a"), "delete");
assert(ed.past.at(-1).inverse.op === "restore", "delete inverse restores");
ed.undo();
assert(
  ed.doc.pages[0].elements.some((e) => e.id === "a"),
  "undo delete",
);
assert(ed.doc.pages[0].elements[0].id === "a", "undo delete restores order");

const patchBefore = ed.doc;
const patched = applyCommand(patchBefore, { op: "patch", id: "a", patch: { fill: "#ff0000" } });
const patchInv = invertCommand(
  patchBefore,
  { op: "patch", id: "a", patch: { fill: "#ff0000" } },
  patched,
);
assert(patchInv.op === "patch" && patchInv.patch.fill === "#000000", "patch inverse restores fill");

const snap = snapMove({ id: "a", x: 2, y: 10, w: 10, h: 10 }, [], 100, 100, 4);
assert(snap.dx === -2, "snap to page edge");

const locked = new Editor(
  assignIds({
    version: 1,
    pages: [{ elements: [{ type: "rect", id: "lock", x: 0, y: 0, w: 10, h: 10, locked: true }] }],
  }),
);
locked.bounds = [{ id: "lock", x: 0, y: 0, w: 10, h: 10 }];
assert(
  locked.dispatch({ op: "move", ids: ["lock"], dx: 4, dy: 0 }) === false,
  "locked element refuses move",
);
assert(locked.doc.pages[0].elements[0].x === 0, "locked element stays");

const gated = new Editor(doc);
let seen = [];
gated.selectionPolicy = {
  canSelect: (id) => id !== "b",
  onSelectionChange: (ids) => {
    seen = ids;
  },
};
gated.select(["a", "b"]);
assert(gated.selection.join() === "a", "canSelect filters ids");
assert(seen.join() === "a", "selection change callback");

const clamped = guardCommand(
  assignIds({
    version: 1,
    pages: [
      {
        elements: [
          { type: "rect", id: "r", x: 0, y: 0, w: 10, h: 10, min_w: 20, keep_inside: "page" },
        ],
      },
    ],
  }),
  { op: "resize", id: "r", x: -4, y: 0, w: 10, h: 10 },
  {},
  [],
);
assert(
  clamped && clamped.op === "resize" && clamped.w === 20 && clamped.x === 0,
  "min size and keep-inside clamp resize",
);

const nested = new Editor(
  assignIds({
    version: 1,
    pages: [
      {
        locked_regions: [{ x: 100, y: 100, w: 40, h: 40 }],
        elements: [
          {
            type: "group",
            id: "g",
            elements: [{ type: "rect", id: "child", x: 10, y: 10, w: 10, h: 10 }],
          },
        ],
      },
    ],
  }),
);
nested.selectionPolicy = { deepSelect: false };
nested.select(["child"]);
assert(nested.selection.join() === "g", "shallow select walks to the group");
nested.bounds = [{ id: "child", x: 10, y: 10, w: 10, h: 10 }];
assert(
  nested.dispatch({ op: "move", ids: ["child"], dx: 100, dy: 100 }) === false,
  "locked region vetoes move",
);

const kept = new Editor(
  assignIds({
    version: 1,
    pages: [
      { elements: [{ type: "rect", id: "k", x: 580, y: 10, w: 20, h: 20, keep_inside: "page" }] },
    ],
  }),
);
kept.bounds = [{ id: "k", x: 580, y: 10, w: 20, h: 20 }];
kept.dispatch({ op: "move", ids: ["k"], dx: 40, dy: 0 });
assert(kept.doc.pages[0].elements[0].x === 575.28, "keep-inside page clamps move");

const veto = new Editor(doc);
veto.constraints = { canTransform: () => false };
assert(veto.dispatch({ op: "delete", ids: ["a"] }) === false, "canTransform veto");

let inserted = null;
const mentions = new Editor(doc);
mentions.mentionHooks = {
  onMentionInsert: (m) => {
    inserted = m;
  },
};
mentions.noteMentionInsert({ kind: "person", id: "u1", label: "Ada", elementId: "t" });
assert(inserted && inserted.id === "u1", "mention insert hook");

const page = (...elements) => ({ version: 1, pages: [{ elements }] });
const only = (doc) => doc.pages[0].elements[0];

/** One element of every type, with every kind of coordinate that can belong to it. */
const everything = () => ({
  version: 1,
  pages: [
    {
      id: "one",
      elements: [
        {
          type: "rect",
          id: "rect",
          x: 10,
          y: 20,
          w: 100,
          h: 50,
          radius: 4,
          fill: {
            type: "linear",
            x1: 10,
            y1: 20,
            x2: 110,
            y2: 20,
            stops: [
              { offset: 0, color: "#000000" },
              { offset: 1, color: "#ffffff" },
            ],
          },
          clip: { type: "rect", x: 12, y: 22, w: 50, h: 20 },
          transform: { rotate: 30, origin_x: 60, origin_y: 45 },
        },
        { type: "path", id: "path", d: "M10 10 h20 v20 H10 z", fill: "#000000" },
        {
          type: "image",
          id: "image",
          x: 0,
          y: 0,
          w: 40,
          h: 30,
          src: "roof.jpg",
          clip: "M0 0 L40 0 L40 30 Z",
        },
        {
          type: "polygon",
          id: "polygon",
          points: [
            [0, 0],
            [10, 0],
            [5, 8],
          ],
          fill: "#000000",
        },
        { type: "star", id: "star", cx: 50, cy: 50, r: 10, fill: "#000000" },
        { type: "line", id: "line", x1: 0, y1: 10, x2: 50, y2: 0 },
        { type: "text", id: "text", x: 5, y: 5, text: "Hello" },
        {
          type: "table",
          id: "table",
          x: 20,
          y: 200,
          w: 300,
          columns: [
            { label: "Item", width: 200 },
            { label: "Qty", width: 100 },
          ],
          rows: [["Bolt", "2"]],
        },
        {
          type: "group",
          id: "group",
          opacity: 0.5,
          elements: [{ type: "ellipse", id: "child", x: 0, y: 0, w: 10, h: 10, fill: "#000000" }],
        },
      ],
    },
    { id: "two", elements: [] },
  ],
});

test("undo and redo give back exactly the same document, for every command", () => {
  const ids = everything().pages[0].elements.map((el) => el.id);
  const commands = [
    { op: "move", ids, dx: 0.1, dy: -7.3 },
    ...ids.map((id) => ({ op: "resize", id, x: 5, y: 6, w: 33, h: 44 })),
    ...ids.map((id) => ({ op: "rotate", id, rotate: 12, origin_x: 1, origin_y: 2 })),
    { op: "delete", ids: ["rect", "star", "child"] },
    { op: "duplicate", ids: ["rect", "group"] },
    { op: "group", ids: ["rect", "path"] },
    { op: "group", ids: ["star", "rect", "text"] },
    { op: "ungroup", id: "group" },
    { op: "reorder", id: "rect", dir: "front" },
    { op: "place", id: "star", index: 1 },
    { op: "patch", id: "rect", patch: { opacity: 0.5, radius: 9 } },
    {
      op: "add",
      page: 1,
      element: { type: "group", elements: [{ type: "rect", x: 0, y: 0, w: 1, h: 1 }] },
    },
    { op: "addPage" },
    { op: "removePage", index: 0 },
    { op: "replace", doc: page({ type: "rect", x: 0, y: 0, w: 1, h: 1 }) },
  ];
  for (const cmd of commands) {
    const ed = new Editor(everything());
    const before = structuredClone(ed.doc);
    ed.dispatch(cmd);
    const after = structuredClone(ed.doc);
    const name = JSON.stringify(cmd).slice(0, 80);
    assert.notDeepEqual(after, before, name);
    ed.undo();
    assert.deepEqual(ed.doc, before, `undo ${name}`);
    ed.redo();
    assert.deepEqual(ed.doc, after, `redo ${name}`);
    ed.undo();
    assert.deepEqual(ed.doc, before, `undo again ${name}`);
  }
});

test("a new id is free, also after the page was loaded again", async () => {
  const before = await import("./index.ts?before");
  const reloaded = await import("./index.ts?reloaded");
  const ed = new before.Editor(page());
  ed.dispatch({
    op: "add",
    page: 0,
    element: { type: "rect", id: before.newId("rect"), x: 0, y: 0, w: 1, h: 1 },
  });
  assert.equal(findElement(ed.doc, reloaded.newId("rect")), null);
});

const idsOf = (list) => list.flatMap((el) => [el.id, ...idsOf(el.elements ?? [])]);

test("opening a document gives every element an id of its own", () => {
  const row = (extra) => ({ type: "text", x: 0, y: 0, text: "Row", ...extra });
  const ed = new Editor(
    page(row({ id: "row" }), row({ id: "row" }), row(), {
      type: "group",
      id: "row",
      elements: [row({ id: "row" })],
    }),
  );
  const ids = idsOf(ed.doc.pages[0].elements);
  assert.equal(ids[0], "row");
  assert.equal(new Set(ids).size, 5);
  assert(ids.every(Boolean));
});

test("an added element cannot take the id of another one", () => {
  const ed = new Editor(page({ type: "rect", id: "a", x: 0, y: 0, w: 1, h: 1 }));
  ed.dispatch({
    op: "add",
    page: 0,
    element: {
      type: "group",
      id: "a",
      elements: [{ type: "rect", id: "a", x: 0, y: 0, w: 1, h: 1 }],
    },
  });
  assert.equal(new Set(idsOf(ed.doc.pages[0].elements)).size, 3);
  assert.equal(
    ed.dispatch({ op: "patch", id: idsOf(ed.doc.pages[0].elements)[1], patch: { id: "a" } }),
    false,
  );
});

test("select all, then move: the children of a group move once", () => {
  const ed = new Editor(
    page(
      {
        type: "group",
        id: "g",
        elements: [{ type: "rect", id: "child", x: 10, y: 10, w: 5, h: 5 }],
      },
      { type: "rect", id: "r", x: 0, y: 0, w: 5, h: 5 },
      { type: "rect", id: "unseen", x: 0, y: 0, w: 5, h: 5, hidden: true },
    ),
  );
  ed.selectAll();
  assert.deepEqual(ed.selection, ["g", "r"]);
  ed.dispatch({ op: "move", ids: ed.selection, dx: 5, dy: 0 });
  assert.equal(findElement(ed.doc, "child").el.x, 15);
  ed.dispatch({ op: "move", ids: ["child", "g"], dx: 5, dy: 0 });
  assert.equal(findElement(ed.doc, "child").el.x, 20);
  ed.dispatch({ op: "duplicate", ids: ["g", "child"] });
  assert.equal(idsOf(ed.doc.pages[0].elements).length, 6);
  ed.select(["child"]);
  ed.select(["g"], true);
  assert.deepEqual(ed.selection, ["g"]);
});

test("every coordinate of an element moves with it", () => {
  const stops = [
    { offset: 0, color: "#000000" },
    { offset: 1, color: "#ffffff" },
  ];
  const cases = [
    [
      { type: "path", d: "M10 20 30 40 h5 V30 a2 2 0 012-2 l-1.5.5 z" },
      { d: "M20 25 L40 45 h5 V35 a2 2 0 0 1 2 -2 l-1.5 0.5 z" },
    ],
    [{ type: "path", d: "m10 20 5 5 l1e1 0" }, { d: "m20 25 l5 5 l10 0" }],
    [{ type: "path", d: "M1 2 oops" }, { d: "M1 2 oops" }],
    [
      {
        type: "polygon",
        points: [
          [1, 2],
          [3, 4],
        ],
      },
      {
        points: [
          [11, 7],
          [13, 9],
        ],
      },
    ],
    [
      { type: "star", cx: 1, cy: 2, r: 9, points: 5 },
      { cx: 11, cy: 7, r: 9, points: 5 },
    ],
    [
      { type: "line", x2: 50, y2: 1 },
      { x1: 10, y1: 5, x2: 60, y2: 6 },
    ],
    [
      { type: "table", x: 1, y: 2, w: 30, columns: [{ width: 30 }] },
      { x: 11, y: 7, w: 30, columns: [{ width: 30 }] },
    ],
    [
      {
        type: "image",
        x: 1,
        y: 2,
        w: 3,
        h: 4,
        clip: "M1 2 L4 2",
        crop: { x: 1, y: 2, w: 3, h: 4 },
      },
      { x: 11, y: 7, clip: "M11 7 L14 7", crop: { x: 1, y: 2, w: 3, h: 4 } },
    ],
    [
      { type: "rect", x: 1, y: 2, w: 3, h: 4, clip: { type: "ellipse", w: 3, h: 4 } },
      { x: 11, y: 7, clip: { type: "ellipse", x: 10, y: 5, w: 3, h: 4 } },
    ],
    [
      { type: "rect", x: 1, y: 2, w: 3, h: 4, clip: { d: "M1 2 L4 2" } },
      { x: 11, y: 7, clip: { d: "M11 7 L14 7" } },
    ],
    [
      { type: "rect", x: 1, y: 2, w: 3, h: 4, fill: { type: "linear", x2: 9, stops } },
      { x: 11, y: 7, fill: { type: "linear", x1: 10, y1: 5, x2: 19, y2: 5, stops } },
    ],
    [
      {
        type: "path",
        d: "M0 0 L1 1",
        fill: { type: "radial", cx: 1, cy: 2, r: 3, fx: 4, fy: 5, stops },
      },
      { d: "M10 5 L11 6", fill: { type: "radial", cx: 11, cy: 7, r: 3, fx: 14, fy: 10, stops } },
    ],
    [
      { type: "path", d: "M0 0 L1 1", transform: { rotate: 45 } },
      { d: "M10 5 L11 6", transform: { rotate: 45, origin_x: 10, origin_y: 5 } },
    ],
    [
      { type: "rect", x: 1, y: 2, w: 3, h: 4, matrix: [0, 1, -1, 0, 7, 8] },
      { x: 1, y: 2, matrix: [0, 1, -1, 0, 17, 13] },
    ],
    [
      { type: "rect", x: 1, y: 2, w: 3, h: 4, transform: [2, 0, 0, 2, 7, 8] },
      { x: 1, y: 2, transform: [2, 0, 0, 2, 17, 13] },
    ],
  ];
  for (const [el, expected] of cases) {
    const moved = only(
      applyCommand(page({ id: "e", ...el }), { op: "move", ids: ["e"], dx: 10, dy: 5 }),
    );
    assert.deepEqual(moved, { id: "e", ...el, ...expected }, JSON.stringify(el));
    const group = applyCommand(page({ type: "group", id: "g", elements: [{ id: "e", ...el }] }), {
      op: "move",
      ids: ["g"],
      dx: 10,
      dy: 5,
    });
    assert.deepEqual(only(group).elements[0], moved, `in a group: ${JSON.stringify(el)}`);
  }
});

test("resizing scales the real geometry and adds no other keys", () => {
  // Each element fills the box 0, 0, 20, 10 and goes to the box 100, 50, 40, 30: twice as wide, three times as high.
  const cases = [
    [
      { type: "rect", x: 0, y: 0, w: 20, h: 10, radius: 2 },
      { x: 100, y: 50, w: 40, h: 30, radius: 2 },
    ],
    [
      { type: "ellipse", x: 0, y: 0, width: 20, height: 10 },
      { x: 100, y: 50, width: 40, height: 30 },
    ],
    [{ type: "path", d: "M0 0 H20 v10 L0 10 Z" }, { d: "M100 50 H140 v30 L100 80 Z" }],
    [
      { type: "path", d: "M0 5 a10 5 0 1 0 20 0 a10 5 0 1 0 -20 0" },
      { d: "M100 65 a20 15 0 1 0 40 0 a20 15 0 1 0 -40 0" },
    ],
    [
      {
        type: "polygon",
        points: [
          [0, 0],
          [20, 0],
          [20, 10],
        ],
      },
      {
        points: [
          [100, 50],
          [140, 50],
          [140, 80],
        ],
      },
    ],
    [
      { type: "line", x1: 0, y1: 10, x2: 20, y2: 0 },
      { x1: 100, y1: 80, x2: 140, y2: 50 },
    ],
    [
      { type: "table", x: 0, y: 0, w: 20, h: 10, columns: [{ width: 5 }, { width: 15 }] },
      { x: 100, y: 50, w: 40, h: 30, columns: [{ width: 10 }, { width: 30 }] },
    ],
    [
      {
        type: "group",
        elements: [
          { type: "rect", x: 0, y: 0, w: 10, h: 10 },
          { type: "line", x1: 10, y1: 0, x2: 20, y2: 10 },
        ],
      },
      {
        elements: [
          { type: "rect", x: 100, y: 50, w: 20, h: 30 },
          { type: "line", x1: 120, y1: 50, x2: 140, y2: 80 },
        ],
      },
    ],
  ];
  for (const [el, expected] of cases) {
    const after = only(
      applyCommand(page({ id: "e", ...el }), {
        op: "resize",
        id: "e",
        x: 100,
        y: 50,
        w: 40,
        h: 30,
      }),
    );
    assert.deepEqual(after, { id: "e", ...el, ...expected }, JSON.stringify(el));
  }
  const star = only(
    applyCommand(page({ type: "star", id: "s", cx: 10, cy: 10, r: 10, r2: 4 }), {
      op: "resize",
      id: "s",
      x: 0,
      y: 0,
      w: 30,
      h: 20,
    }),
  );
  assert.deepEqual(star, { type: "star", id: "s", cx: 15, cy: 10, r: 15, r2: 6 });
  const qr = { type: "qr", id: "q", x: 0, y: 0, w: 40, text: "Hi" };
  const pulled = (w, h) =>
    only(applyCommand(page(qr), { op: "resize", id: "q", x: 0, y: 0, w, h }));
  assert.deepEqual(pulled(80, 80), { ...qr, w: 80 });
  assert.deepEqual(pulled(80, 40), { ...qr, w: 80, h: 40 }, "its height is its width at first");
  const text = only(
    applyCommand(page({ type: "text", id: "t", x: 1, y: 2, text: "Hi", max_width: 300 }), {
      op: "resize",
      id: "t",
      x: 5,
      y: 6,
      w: 80,
      h: 40,
    }),
  );
  assert.deepEqual(text, { type: "text", id: "t", x: 5, y: 6, text: "Hi", max_width: 80 });
});

test("a turned element keeps its other sides in place while one side is pulled", () => {
  // It lies on its side: on the page it covers 0 to 20 across and 0 to 10 down. Its lower side points left.
  const lying = {
    type: "rect",
    id: "r",
    x: 5,
    y: -5,
    w: 10,
    h: 20,
    transform: { rotate: 90, origin_x: 10, origin_y: 5 },
  };
  const after = only(
    applyCommand(page(lying), { op: "resize", id: "r", x: 5, y: -5, w: 10, h: 40 }),
  );
  // Now -20 to 20 across. The origin is still in the middle, so the next turn does not make it jump.
  assert.deepEqual(after, {
    ...lying,
    x: -5,
    y: -15,
    h: 40,
    transform: { rotate: 90, origin_x: 0, origin_y: 5 },
  });
});

test("a resize can start from a box that the caller measured", () => {
  const curve = page({ type: "path", id: "p", d: "M0 0 C0 40 20 40 20 0" });
  const to = { op: "resize", id: "p", x: 0, y: 0, w: 20, h: 60 };
  assert.equal(
    only(applyCommand(curve, to)).d,
    "M0 0 C0 80 20 80 20 0",
    "the curve itself is 30 high",
  );
  assert.equal(
    only(applyCommand(curve, { ...to, from: { x: 0, y: 0, w: 20, h: 40 } })).d,
    "M0 0 C0 60 20 60 20 0",
  );
  const right = { type: "text", id: "t", x: 0, y: 5, text: "Hi", max_width: 100, align: "right" };
  const pulled = applyCommand(page(right), {
    op: "resize",
    id: "t",
    x: 80,
    y: 5,
    w: 30,
    h: 12,
    from: { x: 80, y: 5, w: 20, h: 12 },
  });
  assert.deepEqual(only(pulled), { ...right, x: 80, max_width: 30 });
});

test("undo of a patch that added a key takes the key away", () => {
  const ed = new Editor(page({ type: "rect", id: "r", x: 0, y: 0, w: 1, h: 1 }));
  ed.dispatch({ op: "patch", id: "r", patch: { stroke: "#ff0000" } });
  ed.undo();
  assert.equal("stroke" in only(ed.doc), false);
});

test("a locked element changes only when it is unlocked first", () => {
  const ed = new Editor(
    page(
      { type: "rect", id: "a", x: 0, y: 0, w: 1, h: 1, locked: true },
      {
        type: "group",
        id: "open",
        elements: [{ type: "rect", id: "inside", x: 0, y: 0, w: 1, h: 1, locked: true }],
      },
      {
        type: "group",
        id: "shut",
        locked: true,
        elements: [{ type: "rect", id: "child", x: 0, y: 0, w: 1, h: 1 }],
      },
    ),
  );
  const refused = [
    { op: "patch", id: "a", patch: { fill: "#ff0000" } },
    { op: "patch", id: "a", patch: { locked: false, fill: "#ff0000" } },
    { op: "patch", id: "child", patch: { fill: "#ff0000" } },
    { op: "reorder", id: "a", dir: "front" },
    { op: "group", ids: ["a", "open"] },
    { op: "ungroup", id: "shut" },
    { op: "move", ids: ["open"], dx: 1, dy: 1 },
    { op: "delete", ids: ["open"] },
  ];
  for (const cmd of refused) assert.equal(ed.dispatch(cmd), false, JSON.stringify(cmd));
  assert.equal(ed.dispatch({ op: "patch", id: "a", patch: { locked: false } }), true);
  assert.equal(ed.dispatch({ op: "patch", id: "a", patch: { fill: "#ff0000" } }), true);
});

test("a group is kept out of a locked region by the boxes of its children", () => {
  const ed = new Editor({
    version: 1,
    pages: [
      {
        locked_regions: [{ x: 100, y: 0, w: 50, h: 50 }],
        elements: [
          {
            type: "group",
            id: "g",
            elements: [{ type: "rect", id: "c", x: 10, y: 10, w: 10, h: 10 }],
          },
        ],
      },
    ],
  });
  ed.bounds = [
    { id: "c", x: 10, y: 10, w: 10, h: 10 },
    { id: "g", x: 0, y: 0, w: 0, h: 0 },
  ];
  assert.equal(ed.dispatch({ op: "move", ids: ["g"], dx: 85, dy: 0 }), false);
  assert.equal(ed.dispatch({ op: "move", ids: ["g"], dx: 20, dy: 0 }), true);
});

test("fast typing is one undo step", (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const ed = new Editor(page({ type: "text", id: "t", x: 0, y: 0, text: "" }));
  const type = (text, after = 100) => {
    now += after;
    ed.dispatch({ op: "patch", id: "t", patch: { text } });
  };
  const text = () => only(ed.doc).text;
  type("H");
  type("He");
  type("Hey", 699);
  assert.equal(ed.past.length, 1);
  type("Hey y", 701);
  type("Hey you");
  assert.equal(ed.past.length, 2, "a pause starts a new step");
  ed.endStep();
  type("Hey you!");
  assert.equal(ed.past.length, 3, "endStep starts a new step");
  now += 100;
  ed.dispatch({ op: "patch", id: "t", patch: { color: "#ff0000" } });
  assert.equal(ed.past.length, 4, "other keys are another step");
  const seen = [0, 0, 0, 0].map(() => (ed.undo(), text()));
  assert.deepEqual(seen, ["Hey you!", "Hey you", "Hey", ""]);
  ed.redo();
  assert.equal(text(), "Hey");
  type("Hey?");
  assert.equal(ed.past.length, 2, "undo and redo end a step");
});

const letter = () => ({
  version: 1,
  every_page: {
    elements: [
      { type: "text", id: "foot", x: 40, y: 800, text: "Foot" },
      { type: "group", id: "head", elements: [{ type: "line", id: "rule", x2: 9, y2: 0 }] },
    ],
  },
  pages: [
    { id: "one", elements: [{ type: "rect", id: "r", x: 0, y: 0, w: 1, h: 1 }] },
    { id: "two", elements: [] },
  ],
});

test("elements of every_page change like all others, with the page left out", () => {
  const added = { type: "rect", id: "new", x: 0, y: 0, w: 1, h: 1 };
  const commands = [
    { op: "move", ids: ["foot", "r"], dx: 1, dy: 2 },
    { op: "patch", id: "rule", patch: { stroke: "#ff0000" } },
    { op: "duplicate", ids: ["head"] },
    { op: "delete", ids: ["foot", "rule"] },
    { op: "delete", ids: ["foot", "head"] },
    { op: "group", ids: ["foot", "head"] },
    { op: "reorder", id: "foot", dir: "front" },
    { op: "add", element: added },
  ];
  for (const start of [letter(), { ...letter(), every_page: undefined }])
    for (const cmd of start.every_page ? commands : commands.slice(-1)) {
      const ed = new Editor(start);
      const before = structuredClone(ed.doc);
      ed.dispatch(cmd);
      const after = structuredClone(ed.doc);
      const name = JSON.stringify(cmd);
      assert.notDeepEqual(after.every_page, before.every_page, name);
      assert.equal(ed.past[0].cmd.items?.[0].page, undefined);
      ed.undo();
      assert.deepEqual(ed.doc, before, `undo ${name}`);
      ed.redo();
      assert.deepEqual(ed.doc, after, `redo ${name}`);
    }
  const ed = new Editor(letter());
  assert.equal(findElement(ed.doc, "rule").page, undefined);
  assert.equal(findElement(ed.doc, "r").page, 0);
  ed.dispatch({ op: "add", page: 1, element: { ...added, id: "foot" } });
  assert.notEqual(ed.doc.pages[1].elements[0].id, "foot", "ids are free on every page");
});

test("a graph is a box, and name and meta stay as they are", () => {
  const rest = {
    names: ["Jan", "Feb"],
    series: [{ label: "2026", values: [3, null], colors: [null, "#d9622b"] }],
    font_size: 8,
    name: "Trips",
    meta: { x: 5, stops: [1], points: [[1, 2]], data: { w: 9, elements: [{ id: "graph" }] } },
  };
  const graph = { type: "graph", id: "graph", x: 10, y: 20, w: 100, h: 50, ...rest };
  const ed = new Editor(page(graph));
  assert.deepEqual(only(ed.doc), graph);
  ed.dispatch({ op: "move", ids: ["graph"], dx: 5, dy: 5 });
  ed.dispatch({ op: "resize", id: "graph", x: 0, y: 0, w: 200, h: 90 });
  assert.deepEqual(only(ed.doc), { ...graph, x: 0, y: 0, w: 200, h: 90 });
  ed.dispatch({ op: "duplicate", ids: ["graph"] });
  const [, twin] = ed.doc.pages[0].elements;
  assert.deepEqual(twin, { ...graph, id: twin.id, x: 12, y: 12, w: 200, h: 90 });
});

test("the limits of a page are those of the page that the element stands on", () => {
  const box = { type: "rect", x: 0, y: 0, w: 10, h: 10, keep_inside: "page" };
  const ed = new Editor({
    version: 1,
    pages: [
      { size: "A5", landscape: true, elements: [{ ...box, id: "a" }] },
      { size: [300, 200], elements: [{ ...box, id: "b" }] },
      { locked_regions: [{ x: 290, y: 0, w: 20, h: 900 }], elements: [] },
    ],
  });
  for (const id of ["a", "b"]) ed.dispatch({ op: "move", ids: [id], dx: 5000, dy: 5000 });
  const [a, b] = ["a", "b"].map((id) => findElement(ed.doc, id).el);
  assert.deepEqual([a.x, a.y, b.x, b.y], [585.28, 409.53, 290, 190]);
});
