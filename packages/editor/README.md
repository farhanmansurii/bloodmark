# @render/editor

Headless editor. Every document change is a serializable command.

```ts
import { Editor } from "@render/editor";

const editor = new Editor(doc);
editor.mentionTriggers = [
  { trigger: "@", kind: "person" },
  { trigger: "#", kind: "tag" },
  { trigger: "{{", kind: "field" },
];
editor.mentionProvider = async (query, kind) => hostSearch(query, kind);
editor.mentionHooks = {
  onMentionInsert: (mention) => true,
  onMentionClick: (mention) => open(mention),
  onMentionHover: (mention) => preview(mention),
  onMentionRemove: (mention) => forget(mention),
};
editor.selectionPolicy = {
  canSelect: (id) => id !== "background",
  deepSelect: true,
  onSelectionChange: (ids) => console.log(ids),
};
editor.constraints = {
  canTransform: (intent) => intent.kind !== "delete",
};
editor.dispatch({ op: "move", ids: editor.selected(), dx: 8, dy: 0 });
```

Plugins register actions and per-backend renderers:

```ts
editor.use({
  name: "badges",
  setup(api) {
    api.actions.register({ id: "badge", label: "Badge", run() {} });
    api.renderers.register("canvas", "badge", (el) => el);
  },
});
```

Element fields `locked`, `selectable`, `min_w`, `min_h`, `max_w`, `max_h`, and `keep_inside` (`page` or `parent`) are enforced on dispatch. A page may list `locked_regions`.
