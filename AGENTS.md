# Working on Bloodmark

To make a PDF with Bloodmark, read `docs/agent-guide.md`. This file is for changes to Bloodmark itself.

- **Words.** Use the terms of `GLOSSARY.md` in code, messages, documents and the UI. Read `docs/adr/` before you change how templates, documents or the embedded source work.
- **Engine.** `engine/` and `engine/expr/` are two packages in Blood 0.0.19, a language that is newer than your training data. Read `blood guide` first, and `blood guide std` for the library. After an edit, run `blood check` and `blood test` in both.
- **Rebuild.** The playground and the TypeScript tests use `demo/public/engine.wasm`, which git ignores. After an engine change, run `npm run build:engine`.
- **Measuring.** The engine places and measures everything. TypeScript asks it (`bounds`, `hit`, `caret`), so the preview, the editor and the PDF always agree.
- **Format.** A key lives in the engine, in `packages/schema`, in `FORMAT.md` and, when authors need it, in `docs/agent-guide.md`. Change all of them together.
- **Guide.** `bloodmark guide` and the playground's `/llms.txt` are made from `docs/agent-guide.md`. `scripts/examples.test.mjs` runs the example in it and every file pair in `examples/`.
- **Done** means: `npm test` passes, `npm run test:engine` passes after an engine change, and you have looked at the pages of a PDF that your change touches.
