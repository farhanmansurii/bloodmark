import { Editor, applyCommand, assignIds, invertCommand, snapMove } from "./index.ts";
import { guardCommand } from "./policy.ts";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const doc = assignIds({
  version: 1,
  pages: [{
    size: "A4",
    elements: [
      { type: "rect", id: "a", x: 10, y: 10, w: 20, h: 20, fill: "#000000" },
      { type: "rect", id: "b", x: 40, y: 10, w: 20, h: 20, fill: "#ffffff" },
    ],
  }],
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
assert(JSON.stringify(ed.doc.pages[0].elements.map((e) => e.id)) === JSON.stringify(beforeGroup.pages[0].elements.map((e) => e.id)), "group undo restores ids");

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
assert(ed.doc.pages[0].elements.some((e) => e.id === "a"), "undo delete");
assert(ed.doc.pages[0].elements[0].id === "a", "undo delete restores order");

const patchBefore = ed.doc;
const patched = applyCommand(patchBefore, { op: "patch", id: "a", patch: { fill: "#ff0000" } });
const patchInv = invertCommand(patchBefore, { op: "patch", id: "a", patch: { fill: "#ff0000" } }, patched);
assert(patchInv.op === "patch" && patchInv.patch.fill === "#000000", "patch inverse restores fill");

const snap = snapMove({ id: "a", x: 2, y: 10, w: 10, h: 10 }, [], 100, 100, 4);
assert(snap.dx === -2, "snap to page edge");

const locked = new Editor(assignIds({
  version: 1,
  pages: [{ elements: [{ type: "rect", id: "lock", x: 0, y: 0, w: 10, h: 10, locked: true }] }],
}));
locked.bounds = [{ id: "lock", x: 0, y: 0, w: 10, h: 10 }];
assert(locked.dispatch({ op: "move", ids: ["lock"], dx: 4, dy: 0 }) === false, "locked element refuses move");
assert(locked.doc.pages[0].elements[0].x === 0, "locked element stays");

const gated = new Editor(doc);
let seen = [];
gated.selectionPolicy = { canSelect: (id) => id !== "b", onSelectionChange: (ids) => { seen = ids; } };
gated.select(["a", "b"]);
assert(gated.selection.join() === "a", "canSelect filters ids");
assert(seen.join() === "a", "selection change callback");

const clamped = guardCommand(
  assignIds({ version: 1, pages: [{ elements: [{ type: "rect", id: "r", x: 0, y: 0, w: 10, h: 10, min_w: 20, keep_inside: "page" }] }] }),
  { op: "resize", id: "r", x: -4, y: 0, w: 10, h: 10 },
  {},
  [],
);
assert(clamped && clamped.op === "resize" && clamped.w === 20 && clamped.x === 0, "min size and keep-inside clamp resize");

const nested = new Editor(assignIds({
  version: 1,
  pages: [{
    locked_regions: [{ x: 100, y: 100, w: 40, h: 40 }],
    elements: [{
      type: "group",
      id: "g",
      elements: [{ type: "rect", id: "child", x: 10, y: 10, w: 10, h: 10 }],
    }],
  }],
}));
nested.selectionPolicy = { deepSelect: false };
nested.select(["child"]);
assert(nested.selection.join() === "g", "shallow select walks to the group");
nested.bounds = [{ id: "child", x: 10, y: 10, w: 10, h: 10 }];
assert(nested.dispatch({ op: "move", ids: ["child"], dx: 100, dy: 100 }) === false, "locked region vetoes move");

const kept = new Editor(assignIds({
  version: 1,
  pages: [{ elements: [{ type: "rect", id: "k", x: 580, y: 10, w: 20, h: 20, keep_inside: "page" }] }],
}));
kept.bounds = [{ id: "k", x: 580, y: 10, w: 20, h: 20 }];
kept.dispatch({ op: "move", ids: ["k"], dx: 40, dy: 0 });
assert(kept.doc.pages[0].elements[0].x === 575.28, "keep-inside page clamps move");

const veto = new Editor(doc);
veto.constraints = { canTransform: () => false };
assert(veto.dispatch({ op: "delete", ids: ["a"] }) === false, "canTransform veto");

let inserted = null;
const mentions = new Editor(doc);
mentions.mentionHooks = { onMentionInsert: (m) => { inserted = m; } };
mentions.noteMentionInsert({ kind: "person", id: "u1", label: "Ada", elementId: "t" });
assert(inserted && inserted.id === "u1", "mention insert hook");

mentions.use({
  name: "sample",
  setup: (api) => api.actions.register({ id: "hello", label: "Hello", run: () => { mentions.hello = true; } }),
});
mentions.actions.run("hello");
assert(mentions.hello === true, "plugin action registry");

console.log("editor command tests passed");
