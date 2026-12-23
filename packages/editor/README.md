# @bloodmark/editor

The editor without a screen. Every change of a document is a command: a plain object that can be stored and undone.

```ts
import { Editor } from "@bloodmark/editor";

const editor = new Editor(document);
editor.select(["title"]);
editor.dispatch({ op: "move", ids: editor.selection, dx: 8, dy: 0 });
editor.undo();
```

It changes a document, not a template. Each element gets an `id` of its own when the document is opened.

## Commands

| `op` | What it does |
|---|---|
| `move` | moves the elements by `dx` and `dy` points, with their clip, gradient and rotation origin |
| `resize` | brings an element to the box `x`, `y`, `w`, `h`, see below |
| `rotate` | turns an element to `rotate` degrees around `origin_x`, `origin_y` |
| `patch` | sets the keys in `patch`. `null` takes a key away |
| `add`, `delete`, `duplicate` | adds or removes elements. A taken `id` is replaced by a free one. `add` without a `page` puts the element into `every_page` |
| `group`, `ungroup`, `reorder`, `place` | changes the order and the groups |
| `addPage`, `removePage`, `replace` | changes the pages, or the whole document |

`dispatch` returns `false` when a limit does not allow the command.

- The box of `resize` is in the element's own coordinates, before its `transform`. If you measured the box that the element has now, give it as `from`. Font sizes, corners and line widths stay the same.
- Fast patches of the same keys are one undo step, so typing a word is one step. `editor.endStep()` ends the step, for example when a text field loses the focus.

## Limits

An element can have `locked`, `selectable`, `min_w`, `min_h`, `max_w`, `max_h` and `keep_inside` (`page` or `parent`), and a page can have `locked_regions`. A locked element takes only a patch that changes `locked` and nothing else. Set `editor.bounds` to the printed boxes from `engine.bounds(document, page)`, so the limits fit texts and tables too.

Your own rules go here:

```ts
editor.selectionPolicy = {
  canSelect: (id) => id !== "background",
  onSelectionChange: (ids) => console.log(ids),
};
editor.constraints = { canTransform: (intent) => intent.kind !== "delete" };
```

## Mentions

```ts
editor.mentionTriggers = [{ trigger: "@", kind: "person" }, { trigger: "#", kind: "tag" }];
editor.mentionProvider = async (query, kind) => search(query, kind);
editor.mentionHooks = {
  onMentionInsert: (mention) => true,
  onMentionClick: (mention) => open(mention),
};
```
