# @render/schema

Zod schema for document format v1. This package is the source of truth. `schema/document-v1.schema.json` is generated from it.

```sh
npm test
npm run generate
```

`parseDocument` returns `{ ok, errors }` with paths such as `pages[0].elements[2].fill`. Unknown keys fail. `defineTemplate({ input, document })` checks the document once and parses template data with the input schema.
