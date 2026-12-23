# A4 page engine

An editor SDK on the Blood page engine. A JSON document (or a compiled DLB2 file) is laid out once and written as PDF 1.7. The same layout runs in WebAssembly and paints an HTML canvas. The demo is a browser editor, with a playground and docs beside it.

See [ARCHITECTURE.md](ARCHITECTURE.md), [FORMAT.md](FORMAT.md), and [ROADMAP.md](ROADMAP.md).

## JSON format

Top-left origin, PDF points. Pages are A4 (`595.28` x `841.89`). `version` must be `1`. `dpi` defaults to 200 and sets the image downscale target. Margins are stored and are not applied to absolute positions.

```json
{
  "version": 1,
  "dpi": 200,
  "pages": [
    {
      "size": "A4",
      "elements": [
        { "type": "rect", "x": 36, "y": 36, "w": 200, "h": 40, "fill": "#1a365d", "radii": [8, 2, 8, 2] },
        { "type": "path", "d": "M 36 90 C 80 60, 140 120, 200 90", "fill": "none", "stroke": "#c2410c", "stroke_width": 2, "line_cap": "round", "dash": [4, 3] },
        { "type": "image", "x": 36, "y": 120, "w": 160, "h": 100, "src": "roof.jpg", "fit": "cover", "focus": [0.6, 0.4], "clip": { "type": "rect", "x": 36, "y": 120, "w": 160, "h": 100, "radius": 12 } },
        { "type": "text", "x": 36, "y": 240, "max_width": 240, "text": "Hello", "font": "Helvetica", "font_size": 12, "color": "#111111", "wrap": true }
      ]
    }
  ]
}
```

Shapes are `rect`, `ellipse`, `line`, `path`, `polygon`, `star`, and `group`. Path `d` accepts SVG commands `M L H V C S Q T A Z`. Fill may be a color or a linear / radial gradient. Stroke accepts width, dash, cap, and join. Any element may set `opacity`, `transform` or `matrix`, and `clip`.

Fonts are the PDF base-14 faces `Helvetica`, `Helvetica-Bold`, `Times-Roman`, and `Courier`. Images are PNG, JPEG, WebP, or a subset of SVG, from a path relative to the JSON file or from base64. Image `fit` is `fill`, `contain`, `cover`, or `none`. Cover uses `focus` as `[x, y]` in 0..1.

## Build and run

Blood 0.0.19. From the repo root:

```bash
blood test
blood build engine.main --release -o /tmp/render
/tmp/render render examples/invoice.json -o /tmp/invoice.pdf
/tmp/render render examples/proposal.json -o /tmp/proposal.pdf --phases
/tmp/render render examples/large.json -o /tmp/large.pdf --phases
/tmp/render compile examples/proposal.json -o /tmp/proposal.bin
/tmp/render render /tmp/proposal.bin -o /tmp/proposal-from-bin.pdf
/tmp/render bench examples/proposal.json --iters 20
```

`render` accepts `.json` or `.bin`. A JSON render also writes `.engine-cache/<hash>.bin`. `--phases` measures the JSON path without that cache.

Check a PDF:

```bash
qpdf --check /tmp/proposal.pdf
pdftoppm -png -r 120 /tmp/proposal.pdf /tmp/proposal
```

A JPEG that already fits the destination at the target DPI is written with `DCTDecode` and is not re-encoded. A larger JPEG is decoded, resized, and encoded again. PNG and WebP are written with Flate. SVG is drawn as vectors.

## Editor demo

```bash
export BLOOD_CC=clang-19
export BLOOD_WASM_LD=wasm-ld-19
blood build engine.main --target wasm32-unknown-unknown --emit cdylib -o demo/public/engine.wasm
cd demo && npm install && npm run build
python3 -m http.server 8770 --directory dist
```

`render validate doc.json` checks format v1. `render expand template.json --data data.json` prints the resolved document. `render pdf2json page.pdf` prints the JSON embedded in a PDF this engine wrote.

Packages: `@render/core`, `@render/schema`, `@render/editor`, `@render/react`, `@render/elements`, `@render/cli`, `@render/node`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## WASM preview

WASM needs Clang 19 and wasm-ld 19.

```bash
export BLOOD_CC=clang-19
export BLOOD_WASM_LD=wasm-ld-19
blood build engine.main --target wasm32-unknown-unknown --emit cdylib -o web/engine.wasm
python3 -m http.server 8765 --directory web
```

Open `http://127.0.0.1:8765/`. The demo JSON in `web/` inlines images as base64 because the WASM module has no filesystem. `engine_render` accepts JSON bytes or DLB2 bytes and returns packed display list version 2. `web/preview.js` paints that list, including paths, clips, gradients, and image matrices.

## Benchmarks

Release build, this machine. Warm JSON time is parse plus layout plus PDF, with no binary cache. Layout includes text wrap and, when photos must be resized, JPEG decode and downscale.

| Document | Warm JSON | Parse | Layout | PDF | PDF bytes |
|---|---:|---:|---:|---:|---:|
| invoice | 0.29 ms | 0.12 ms | 0.03 ms | 0.13 ms | 14392 |
| showcase | 0.23 ms | 0.06 ms | 0.03 ms | 0.13 ms | 15508 |
| proposal | 46 ms | 0.16 ms | 45 ms | 0.06 ms | 113041 |
| large photos | 604 ms | 0.07 ms | 603 ms | 0.07 ms | 202849 |

The large-photo page uses three JPEGs wider than 4000 px. Cold render was 561 ms. The PDF was 202849 bytes. Peak RSS on the warm bench was about 164 MB.
