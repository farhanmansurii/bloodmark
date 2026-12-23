# Contributing

JSON stays the public document. Layout, hit-testing, and PDF writing stay in the Blood engine. Editor changes go through serializable commands.

## Setup

Blood 0.0.19. From the repo root:

```sh
blood test
cd packages/schema && npm install && npm test
cd ../../demo && npm install && npm run build
```

WASM needs Clang 19 and wasm-ld 19:

```sh
export BLOOD_CC=clang-19 BLOOD_WASM_LD=wasm-ld-19
blood build engine.main --target wasm32-unknown-unknown --emit cdylib -o demo/public/engine.wasm
```

## Pull requests

- Keep commits as a single subject line: `feat(editor): Add selection`.
- Regenerate `schema/document-v1.schema.json` with `npm run generate` in `packages/schema` after a Zod change.
- Add a test for a format, command, or layout change.
- Do not publish packages from a fork.

## Perf budgets

CI fails when a warm invoice render exceeds 8 ms or a proposal render exceeds 120 ms on the native binary, or when the packed canvas frame in the demo budget script exceeds 40 ms.
