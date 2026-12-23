# @render/core

WASM loader and PDF-to-JSON.

Level 1 reads the document JSON this engine embeds in generated PDFs (`/A4JSON`). Level 2 recovers positioned text from a digital PDF when that marker is absent.

```ts
import { loadEngine, renderPdf, pdfToJson, pdfToJsonBestEffort } from "@render/core";
```

The Blood sources stay at the repo root. Build WASM with:

```sh
export BLOOD_CC=clang-19 BLOOD_WASM_LD=wasm-ld-19
blood build engine.main --target wasm32-unknown-unknown --emit cdylib -o demo/public/engine.wasm
```
