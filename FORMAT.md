# Document format v1

JSON is the public contract. `version` is `1`. Coordinates use a top-left origin in PDF points. Pages are A4, `595.28` by `841.89`.

The machine-readable shape is generated from `packages/schema` into `schema/document-v1.schema.json`. That Zod package is the source of truth. `render validate doc.json` prints `{ "ok": true|false, "errors": [{ "path", "message" }] }`.

## Document

| Field | Meaning |
|---|---|
| `version` | Must be `1` when present |
| `dpi` | Image downscale target. Default 200 |
| `styles` | Named style objects. An element `style` string copies missing keys from that object |
| `fonts` | Alias map from a local font name to a base-14 face |
| `assets` | Named images. An image `asset` copies `src` or `data` |
| `pages` | One or more pages |

## Page

`size` is `A4`. `margins` are stored for later flow layout and do not inset absolute positions. `elements` paint in array order, later elements on top.

## Elements

Every element may set `id`, `opacity`, `fill_opacity`, `stroke_opacity`, `transform` or `matrix`, and `clip`. Editor constraints use `locked`, `selectable`, `min_w`, `min_h`, `max_w`, `max_h`, and `keep_inside` (`page` or `parent`). A page may list `locked_regions` as `{x,y,w,h}` boxes the editor will not move or resize into.

| Type | Required fields |
|---|---|
| `rect` | `x`, `y`, `w`, `h` |
| `ellipse` | `x`, `y`, `w`, `h` |
| `line` | `x2`, `y2` |
| `path` | `d` |
| `polygon` | `points` |
| `star` | `cx`, `cy` |
| `image` | `x`, `y`, `w`, `h`, and `src`, `data`, or `asset` |
| `text` | `x`, `y`, `text` |
| `group` | `elements` |
| `repeat` | `each`, `elements` |
| `if` | `when`, `elements` |
| `table` | `x`, `y`, `w`, `columns`, `rows` |

Fill is a `#rgb` / `#rrggbb` color, `"none"`, or a linear or radial gradient. Fonts are `Helvetica`, `Helvetica-Bold`, `Times-Roman`, and `Courier`. A document may also list `font_files` with `name` and `src` or base64 `data`. Those names can be used as `font`. The shipped faces are Inter and Noto Sans Devanagari.

Text may set `auto_grow`. When true, the box grows with the text and does not wrap. Otherwise `wrap` and `max_width` wrap on spaces.

Rich text uses `paragraphs`. Each paragraph has `align`, `line_height`, optional `list` (`bullet` or `number`), and `runs`. A run may set `text`, `bold`, `italic`, `underline`, `color`, `size`, `font`, and `link`. A link becomes a PDF URI annotation.

A run with `"type": "mention"` is an inline mention node: `kind`, `id`, `label`, and optional `data`. The label is drawn as a chip. `data.url` or `link` becomes a PDF annotation. A mention with `kind` `field` resolves `label` from template data at expand time, using `id` as the data path.

## Templates

`{{expression}}` is evaluated by the expression engine. Names, dotted fields, arithmetic, comparisons, and the functions `sum`, `avg`, `min`, `max`, `count`, `round`, `inr`, and `percent` are available. A string that is only one placeholder keeps the evaluated JSON value, so a number stays a number. Inside a longer string the value is written as text. Numbers use fixed-point values with six decimal places. A literal with more than six decimal places rounds half away from zero.

`repeat` evaluates `each` and walks the resulting array. `as` names the current item, default `item`. `index` is the zero-based position.

`if` keeps its children when `when` is truthy. `when` is an expression, a `{{expression}}`, or a JSON value.

## Tables

A `table` has `columns` and `rows`. `rows` is an array of objects, or one `{{expression}}` that evaluates to that array. A column reads `key` from the row, or evaluates `value` as a formula. `format` may be `number`, `inr`, or `percent`. `align` is `left`, `center`, or `right`. `width` is optional; columns without a width share the remaining space.

`footer` rows evaluate formulas after the body. A footer can name a column by its key, its label, or the leading identifier of the label, so `GST 18%` is available as `GST`. The header repeats on continuation pages unless `header_repeat` is false. A table that crosses the bottom margin continues on the next page.

A missing row field fails expansion. The error names the column and the field. Missing fields are not treated as zero. A field that is present and null stays null, and arithmetic on that null fails.

Expansion runs in the engine before parse. `render expand template.json --data data.json` prints the resolved document. A resolved document has no `repeat`, `if`, or placeholders.

Missing names fail expansion. The validator reports an unclosed `{{`.

## PDF recovery

A PDF written by this engine embeds the rendered document JSON as an EmbeddedFile referenced from the catalog as `/A4JSON`. `render pdf2json file.pdf` prints that JSON. `pdfToJson` in `@render/core` does the same. When the marker is absent, `pdfToJsonBestEffort` recovers positioned text runs from a digital PDF.
