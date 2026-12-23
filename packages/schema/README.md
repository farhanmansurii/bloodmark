# @bloodmark/schema

The JSON format, version 1, as a [Zod](https://zod.dev) schema. `schema/document-v1.schema.json` is made from it: run `npm run schema` after a change.

```ts
import { checkShape } from "@bloodmark/schema";

const { ok, problems } = checkShape(JSON.parse(text));
```

`checkShape` finds wrong keys and values in a template or a document, in the same shape as the problems of the engine. An unknown key is a warning. It does not look at the data, the files or the page. For that, use `check` of `@bloodmark/core`.

| Export | What it is |
|---|---|
| `templateSchema`, `documentSchema` | one kind of file. In a template, a `{{placeholder}}` can stand for any value |
| `formatSchema` | both, told apart by `kind` |
| `toJSONSchema()` | both as JSON Schema |
| `defineTemplate({ data, template })` | joins a template with your own Zod schema for its data |

A test compares the keys with the ones that the engine reads, so the two stay the same.
