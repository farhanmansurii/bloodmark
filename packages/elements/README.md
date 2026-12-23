# @bloodmark/elements

The page editor as the custom element `<page-editor>`, for a page that is not made with React. The editor itself is still the React one.

```js
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { definePageEditor } from "@bloodmark/elements";
import { Editor } from "@bloodmark/react";
import "@bloodmark/react/ui/ui.css";
import "@bloodmark/react/editor.css";

definePageEditor((host, document) => {
  createRoot(host).render(createElement(Editor, { defaultDocument: document }));
});
```

```html
<page-editor style="height: 100vh" document='{"version":1,"kind":"document","pages":[{"size":"A4","elements":[]}]}'></page-editor>
```

Give the element a height. It sends the event `ready` after the editor is in it.
