# The JSON format

Every key that Bloodmark knows. To write your first file, start with the [guide](docs/agent-guide.md). It has a complete example.

A file is a **template**, a design with `{{placeholders}}`, or a **document**, the filled result. Both have the same shape. The folder `schema/` has it as JSON Schema.

Some keys are marked *(planned)*. The schema and this page have them, but the engine does not read them yet, and `check` tells you so. The [roadmap](ROADMAP.md) lists them.

## The file

| Key | Meaning |
|---|---|
| `version` | always `1` |
| `kind` | `"template"` or `"document"`. Without it, the file is a template |
| `pages` | the list of pages |
| `every_page` | `{ "elements": [...] }` prints on every page, above the paper and below the elements of the page: a header, a foot, a page number |
| `font_files` | fonts that you bring: `[{ "name": "Inter", "src": "fonts/Inter-Regular.ttf" }]`. Texts use the `name` |
| `assets` | files by name, see Files |
| `dpi` | how sharp photos are in the PDF, `200` without the key |
| `styles` | template only: groups of text keys by name, used with `"style": "small"` |
| `fonts` | template only: your own names for fonts, `{ "heading": "Helvetica-Bold" }` |

## Page

| Key | Meaning |
|---|---|
| `size` | `A3`, `A4`, `A5`, `A6`, `Letter`, `Legal`, or `[width, height]` in points. `"A4"` is 595.28 by 841.89 points. The pages of one file can differ |
| `landscape` | `true` turns the page |
| `fill` | the colour or gradient of the paper, edge to edge |
| `plain` | `true` prints this page without `every_page`, such as a cover |
| `number` | the number that `{{page}}` prints on this page. The pages after it count on, and `{{pages}}` is the last number before the next page with a `number`. `"number": 1` on the first page of a `repeat` prints "Page 1 of 3" for each item |
| `name`, `meta` | as on an element: for programs, never printed |
| `margins` | one number, or `{ "top": 48, "right": 48, "bottom": 120, "left": 48 }`. A long table stays inside them. Other elements stand where you put them |
| `elements` | painted in this order, so a later one is on top |
| `locked_regions` | for the editor: boxes `{ "x": 0, "y": 0, "w": 595, "h": 90 }` that nothing can be moved into |

All positions are in points from the top left corner. 28.35 points are 1 cm.

### Pages from a list

In a template, `pages` can hold two more things than pages:

| In `pages` | Prints |
|---|---|
| `{ "type": "repeat", "each": "people", "as": "person", "pages": [] }` | its pages once for each item, such as one certificate for each person |
| `{ "type": "if", "when": "len(notes) > 0", "pages": [] }` | its pages when the value is there |

For a sheet with eight cards, `"each": "chunk(people, 8)", "as": "sheet"` gives each sheet up to eight people, and a `repeat` on the page places the cards of its `sheet`.

## Every element

| Key | Meaning |
|---|---|
| `type` | `text`, `table`, `rect`, `ellipse`, `line`, `path`, `polygon`, `star`, `image`, `graph`, `qr`, `barcode`, `group`, and in a template `stack`, `row`, `repeat` and `if` |
| `id` | your name for the element. Problems, the editor and `{{tables.id.Total}}` use it |
| `opacity`, `fill_opacity`, `stroke_opacity` | from 0 to 1 |
| `transform` | `{ "rotate": 45, "scale": 1.2, "translate": [10, 0] }`. It turns and scales around the `x` and `y` of the element, or around `origin_x` and `origin_y` |
| `matrix` | the same as six numbers |
| `clip` | shows only what is inside a shape: `{ "type": "rect", "x": 0, "y": 0, "w": 200, "h": 100, "radius": 8 }`, an `ellipse` with the same keys, or `{ "type": "path", "d": "..." }` |
| `clip_rule` | `nonzero` or `evenodd` |
| `hidden` *(planned)* | `true` leaves the element out, on the screen and in the PDF |
| `name`, `meta` *(planned)* | for programs: a name for a list, and any JSON of your own. They never print and do not go into a PDF |
| `locked`, `selectable`, `keep_inside`, `min_w`, `min_h`, `max_w`, `max_h` | limits for the editor. `keep_inside` is `page` or `parent` |

## Shapes

| `type` | Keys |
|---|---|
| `rect` | `x`, `y`, `w`, `h`, and `radius` or `radii` with four numbers (top left, top right, bottom right, bottom left) |
| `ellipse` | `x`, `y`, `w`, `h` of the box around it |
| `line` | `x1`, `y1`, `x2`, `y2`. Black without a `stroke`. `start` and `end` put something on its ends: `arrow`, `triangle`, `dot` or `bar` |
| `path` | `d`, an SVG path with `M L H V C S Q T A Z`. An open path takes `start` and `end` too |
| `polygon` | `points`: `[[0, 0], [40, 0], [20, 30]]` |
| `star` | `cx`, `cy`, `r` (20), `r2` for the inner points, `points` as a number (5) |
| `group` | `elements`. The `transform`, `clip` and `opacity` of the group count for all of them |

All shapes take `fill`, `fill_rule`, `stroke`, `stroke_width` (1), `dash` (`[4, 3]`), `dash_offset`, `line_cap` (`butt`, `round`, `square`) and `line_join` (`miter`, `round`, `bevel`).

A colour is `"#1d2126"`, `"#123"` or `"none"`. A `fill` or `stroke` can also be a gradient with two or more `stops`. Its positions are points on the page:

```json
{ "type": "linear", "x1": 0, "y1": 0, "x2": 200, "y2": 0,
  "stops": [{ "offset": 0, "color": "#f0a400" }, { "offset": 1, "color": "#ffffff" }] }
```

```json
{ "type": "radial", "cx": 100, "cy": 100, "r": 80,
  "stops": [{ "offset": 0, "color": "#ffffff" }, { "offset": 1, "color": "#f0a400" }] }
```

## Image

| Key | Meaning |
|---|---|
| `x`, `y`, `w`, `h` | the box |
| `src` | the file, see Files. PNG, JPEG, WebP or simple SVG |
| `fit` | `fill` stretches, `contain` shows all of it, `cover` fills the box and cuts the rest, `none` keeps the size |
| `focus` | for `cover`: the point that stays visible, `[0.5, 0.5]` is the middle |
| `crop` | the part of the picture to use, in its own pixels: `{ "x": 0, "y": 0, "w": 800, "h": 600 }` |

## QR code and bar code

```json
{ "type": "qr", "x": 48, "y": 48, "w": 90, "text": "https://example.org/tickets/{{ticket.id}}" }
```

| Key | Meaning |
|---|---|
| `x`, `y`, `w`, `h` | the box. A `qr` needs only `w`. With an `h` too, the smaller one counts and the code stands in the middle |
| `text` | what a scanner reads. A `qr` holds any text, `code128` the letters A to Z, digits and common signs, an EAN only digits |
| `kind` | of a `barcode`: `code128`, also without the key, `ean13` or `ean8`. The last digit of an EAN can be left out, then it is worked out |
| `level` | of a `qr`: how much of it can be dirty or covered, `L`, `M`, `Q` or `H`. `M` without the key |
| `label` | of a `barcode`: `true` prints the text below the bars |
| `quiet` | an empty edge inside the box, counted in the smallest squares or bars of the code. `0` without the key |
| `color`, `fill` | the code, black without the key, and the ground under it |

A scanner needs white around a code. When the page around it is not empty, set `quiet` to 4 for a `qr` and about 10 for a `barcode`. Squares or bars under 0.25 mm give a warning with the size that works.

## Text

| Key | Meaning |
|---|---|
| `x`, `y` | the top left corner of the first line |
| `text` | `\n` starts a new line |
| `font` | `Helvetica`, `Helvetica-Bold`, `Times-Roman`, `Courier`, or a `name` from `font_files` |
| `font_size` | in points, `12` without the key |
| `color` | `"#000000"` without the key |
| `max_width` | the text wraps at this width. Without it, the text stays on one line |
| `align` | `left`, `center`, `right` or `justify`, inside `max_width`. `justify` makes the spaces wider, so that both edges are straight. The last line of a sentence stays short, and `justify_all` fills it too |
| `line_height` | up to 4 it is a factor of the size, above 4 it is points. `1.2` without the key. A line with larger words grows with them |
| `bold`, `italic`, `underline`, `strike`, `highlight`, `position`, `letter_spacing` | for the whole text, as in a run. A run turns one off with `false`, or with `"highlight": "none"` |
| `fill`, `stroke`, `stroke_width`, `radius`, `padding` *(planned)* | a box around the words that grows with them, for a label or a note. `x`, `y` and `max_width` are then the box. `padding` is one number or `[top, right, bottom, left]`. Today, put the text in a `stack` with these keys |
| `wrap` | `false` keeps the text on one line, also with a `max_width` |
| `shrink` | template only: `true` makes the letters smaller until every line fits `max_width` without wrapping. `font_size` is then the largest size. The first line stays where it is, on the same height |
| `auto_grow` | for the editor: the box gets wider while someone types |
| `paragraphs` | mixed text, in place of `text` |
| `markdown` | template only: mixed text written with marks, in place of `text` |

A paragraph is a line of its own:

| Key | Meaning |
|---|---|
| `runs` | its words, see below |
| `align`, `line_height` | for this paragraph only |
| `space_before`, `space_after` *(planned)* | points above and below it |
| `list` | `bullet` or `number`. Planned: `check` with a small box, and `"checked": true` ticks it |
| `level` *(planned)* | `1` to `3` puts a list inside a list. Numbers go 1. 2., then a. b., then i. ii. |
| `quote` *(planned)* | `true` moves the words in and puts a bar on their left |

A run is a piece of text with one look:

| Key | Meaning |
|---|---|
| `text` | the words |
| `bold`, `italic`, `underline`, `strike` | `true` or `false` |
| `color`, `size`, `font` | for this piece only |
| `highlight` | a colour behind the words |
| `position` | `super` raises small letters, as in m², `sub` lowers them |
| `letter_spacing` | points between the letters, also below zero |
| `link` | a web address. The words can be clicked in the PDF |

`{ "type": "page" }` and `{ "type": "pages" }` are runs that print the number of the page and how many there are. In a template, `{{page}}` and `{{pages}}` do the same: `"text": "Page {{page}} of {{pages}}"`.

A run can also mention someone or something: `{ "type": "mention", "kind": "person", "id": "u1", "label": "Asha" }`. It prints as a small chip. With `"kind": "field"`, the `id` is a name in the data and its value is printed.

### Markdown

`"markdown": "Your place is **{{berth}}**.\n\n- bring the papers"` is the short way to write paragraphs. Filling turns it into `paragraphs`.

| Mark | Prints |
|---|---|
| `**words**`, `*words*` | bold, italic |
| `[words](https://...)` | underlined words that can be clicked |
| `# `, `## `, `### ` before a line | a heading: bold, in 1.6, 1.3 and 1.1 of the `font_size` |
| `- ` or `1. ` before a line | a list with bullets or numbers. A numbered list starts at `1.` |
| `\*` | the sign itself |

- Each line is a paragraph, and an empty line prints as an empty line. All other signs print as they are.
- A placeholder alone on its line reads the marks in that text of the data: `"markdown": "Dear {{to.name}},\n\n{{letter}}"`. In every other place, a `*` in the data prints as `*`.

## Table in a template

| Key | Meaning |
|---|---|
| `x`, `y`, `w` | the place and the width. The height comes from the rows |
| `columns` | `{ "key": "qty", "label": "Qty", "width": 60, "align": "right" }`. A column shows the field `key` of the row, or a formula in `value` |
| `rows` | `"{{lines}}"`, or the rows themselves as a list. A row can also be a list of cells, as in a document |
| `footer` | lines after the last row: `{ "label": "Total", "value": "sum(Amount)", "format": "inr", "bold": true }` |
| `format` | in a column or a footer line: `inr`, `number` (two decimals) or `percent` |

- Columns without a `width` share the space that is left. Long text wraps inside its column and the row grows.
- A formula names a column by its `key` or its `label`. It names a footer line by its `key`, its `label`, or the first word of its `label` when no other line starts with it. After that it looks in the row, and then in the data.
- `{{tables.items.Total}}` is the footer value `Total` of the table with the `id` `items`. It works anywhere in the template, also above the table.
- In a column, `index` is the number of the row from 0, so `"value": "index + 1"` numbers the rows.
- A footer line can have `cells` in place of `label` and `value`, one for each column, as in a document. Their placeholders know the columns: `"{{number(sum(km))}}"`.
- When a row is a list of cells, every row is one: `"rows": [["Tea", { "text": "{{price}}", "bold": true }]]`. The columns then give only the width, the header and the look, and each footer line needs `cells`, because words cannot be added up.
- A table that reaches the bottom margin continues on the next page with its header. Totals always count every row, and the footer lines stay together.

The look, for both kinds of table:

| Key | Meaning |
|---|---|
| `font`, `font_size`, `color` | the text. `9` without a size |
| `bold_font` | the font for the header and for bold lines |
| `row_height`, `header_height` | the least height, `18` and `22` without the keys |
| `cell_padding` | the space left and right in a cell, `4` without the key |
| `border` | `false` removes the frame around the table |
| `rule_color` | the lines between the rows, or `"none"` |
| `header` | `false` prints no header |
| `header_repeat` | `false` prints the header on the first page only |
| `header_fill`, `header_color` | the look of the header |
| `footer_align` | `right` puts the label next to the amount |
| `stripe` | a colour for every second row |
| `column_rules` | the colour of lines between the columns. None without the key |
| `radius` | round corners of the frame |

A column and a footer line can have `bold`, `italic`, `color` and `fill` of their own. In a column of a template, one formula gives each row its look: `"color": "{{km > 40 ? '#b3261e' : null}}"`. Nothing, an empty text and `false` mean no look of its own.

## Table in a document

It holds only what is printed. The rows are text, and there is no formula:

```json
{ "type": "table", "id": "days", "x": 48, "y": 160, "w": 499, "h": 76,
  "columns": [{ "label": "Route", "width": 399, "align": "left" }, { "label": "km", "width": 100, "align": "right" }],
  "rows": [["Harbour to Lighthouse Island", "24.5"]],
  "footer": [{ "label": "Distance", "text": "24.50", "bold": true }] }
```

A cell is a text, or an object with a look: `{ "text": "24.5", "bold": true, "italic": true, "color": "#b3261e", "fill": "#fdf1f0", "align": "center" }`. With `runs` in place of `text` its words can differ. `"span": 2` makes it as wide as two columns, and the row then has one cell less. A cell wins over its column, and the column over the `stripe`. `"fill": "none"` takes a colour away.

`"formula": "B2*C2"` beside the `text` says how the editor made that text. The engine prints the `text` and never works a formula out, so write both. Columns have letters, and row 1 is the first one below the header. The totals count on after the last row. `B*C` means the same row and `sum(D)` the whole column, without the totals. There are `+ - * / ( )`, `%`, comparisons, `sum`, `average`, `min`, `max`, `count`, `round`, `abs` and `if`.

On a page that continues a table, `first_row` is the number of the first row there, so that the stripes go on.

## Graph in a template

A graph draws a list, as a table does, and makes its own scale.

```json
{ "type": "graph", "id": "km", "x": 48, "y": 160, "w": 499, "h": 140,
  "rows": "{{days}}", "label": "{{name}}",
  "series": [{ "value": "km", "color": "{{km == max(days.km) ? '#d9622b' : '#2f6fed'}}" }] }
```

| Key | Meaning |
|---|---|
| `kind` | `bar`, also without the key; `hbar` for lying bars, which leaves room for long names; `line` for a course over time |
| `x`, `y`, `w`, `h` | the box of the graph with all its words |
| `rows` | `"{{days}}"`, a formula, or the rows themselves as a list. A row can also be a plain number, then its value is `item` |
| `label` | the name of a row, with placeholders |
| `series` | what is drawn, one item for each colour: `value` is a formula for each row, `label` its name, `format` is `inr`, `number` or `percent`, `color` can hold placeholders |
| `min`, `max` | the scale goes at least that far, so that two graphs can have the same one |
| `font`, `font_size`, `color` | the look of the words. `8` and `"#4b5563"` without the keys |

- A formula in a graph looks in the row first, and then in the data. `item` is the row and `index` counts from 0.
- Two or more series need a `label`. The first four have a colour of their own, a fifth needs a `color`.
- `null` prints no bar, and leaves a gap in a line. A row without the field is a problem, so a gap is `"value": "km ?? null"`. A number below zero goes down from the zero line.
- Bars start at zero always, so a bar that is twice as long is twice as much.

## Graph in a document

It stays a graph, so people and programs can change its numbers later. There is no formula:

```json
{ "type": "graph", "id": "trips", "kind": "bar", "x": 48, "y": 160, "w": 499, "h": 180,
  "names": ["Jan", "Feb", "Mar"],
  "series": [{ "label": "2026", "values": [12, 18, null], "color": "#2f6fed", "colors": [null, "#d9622b", null] }] }
```

`values` are numbers or `null`, as many as there are `names`. `colors` gives single bars a colour of their own. All other keys are as in a template.

## Stack and row

A `stack` puts elements below each other, a `row` puts them beside each other. Nobody has to count positions, and what comes after a long text or a table moves down with it.

```json
{ "type": "stack", "gap": 12, "elements": [
  { "type": "text", "text": "Trip report", "font_size": 28, "with_next": true },
  { "type": "text", "markdown": "{{story}}" },
  { "type": "row", "gap": 24, "elements": [
    { "type": "graph", "kind": "bar", "h": 160, "rows": "{{days}}", "label": "{{route}}", "series": [{ "label": "km", "value": "km" }] },
    { "type": "image", "src": "map.png", "w": 160 }
  ] },
  { "type": "table", "id": "days", "rows": "{{days}}", "columns": [{ "key": "route", "label": "Route" }] },
  { "type": "text", "text": "Signed by {{boat.skipper}}" }
] }
```

| Key | Meaning |
|---|---|
| `x`, `y`, `w` | where it starts and how wide it is. Without them it fills the page inside its `margins` |
| `gap` | points between two elements, `0` without the key. An element that prints nothing takes no gap |
| `align` | in a stack: elements that are not as wide as the stack stand `left`, `center` or `right`. In a row: `top`, `middle` or `bottom` |
| `fill`, `stroke`, `stroke_width`, `radius`, `padding` | a box around all of it, as around a text. In a row, the boxes are as high as the highest |
| `elements` | what is in it, also another stack or row, a `repeat` or an `if` |

For the elements in it:

- Their positions count from the place that they get, and can be left out. `"y": 20` is 20 points more space above.
- A text, a table, a graph, an image and a line take the whole width when they have none of their own. An image without `h` keeps its shape. In a row, elements without a width share the space that is left.
- A stack that reaches the bottom margin goes on at the top margin of the next page. A table is divided between two rows, a text between two lines. A row, a group, an image and a graph stay in one piece.
- `"new_page": true` starts a new page with this element. `"with_next": true` keeps it on the page of the element after it, as for a title. `"keep": true` does not divide it.

A document has no stacks and rows: filling gives every element its place.

## Filling

| In the template | Meaning |
|---|---|
| `"text": "Sailed by {{boat.skipper}}"` | a value or a formula inside a text |
| `"x": "{{48 + index * 40}}"` | one formula alone keeps its kind, here a number |
| `{ "type": "repeat", "each": "rooms", "as": "room", "elements": [] }` | prints the elements once for each item. `index` counts from 0. Without `as`, the item is called `item`. A `repeat` inside has its own `index` |
| `{ "type": "if", "when": "boat.phone ?? false", "elements": [] }` | prints the elements when the value is there and is not `0`, `false` or empty |

Planned: a value that is used more than once gets a name with `let`, on the file or on a `repeat`: `"let": { "size": "{{min(90, 400 / len(person.name))}}", "blue": "#0b44b5" }`. On a `repeat` it is worked out for each item. A name can use the ones before it.

- Operators: `+ - * / %`, `== != < <= > >=`, `&& || !`, `a ? b : c`, and `a ?? b`, which is `b` when `a` is `null` or missing. An empty text counts as a value.
- Numbers to text: `inr(x)`, `inr_words(x)`, `number(x, 2)`, `percent(x, 0)`, `round(x, 2)`.
- Lists: `sum`, `avg`, `min`, `max`, `count`, `len`. A name after a list takes that field of every item: `sum(days.km)`. Others: `floor`, `ceil`, `abs`, `if`, `concat`, `upper`, `lower`.
- `inr_words(59019.5)` is "Rupees Fifty Nine Thousand Nineteen and Fifty Paise Only".
- `url(name)` makes a text safe inside a link or a QR code: `"upi://pay?pa={{upi}}&pn={{url(name)}}&cu=INR"`.
- More for lists: `chunk(people, 8)` makes lists of 8, `join(people.name, ", ", " and ")` makes "Asha, José and Zoë" and leaves out empty ones.
- Planned, days: `date(day, "D MMMM YYYY")` prints `2026-12-23` as 23 December 2026. `add_days(day, 30)` and `days_between(from, to)` count with them. Until then, write a date in the data as it has to print. The signs are `D DD`, `ddd dddd`, `M MM MMM MMMM`, `YY YYYY`, `H HH mm`. Words stand in `[ ]`. A time that ends in `Z` needs the clock that counts: `date(sent, "D MMM YYYY", "+05:30")`.
- Inside a `repeat`, `tables.id` is the table of the same item.
- Numbers are exact to six decimals, up to about 9 trillion. Sums of money do not drift.
- A name that the data does not have is a problem, never a silent zero. `null` prints as nothing.
- A template is filled once. In a document, `{{` is ordinary text, so nothing that stands in the data can run as a formula.

## Files

`src` of an image or a font is one of these:

- a path next to the template, on the command line
- a name in `assets`: `"assets": { "logo.png": { "data": "data:image/png;base64,..." } }`
- a `data:` URI

In the browser, the program that calls Bloodmark hands over the files by the same names.

## Problems

`check`, `fill` and `render` all report problems in this shape:

```json
{ "level": "error", "code": "unknown_name", "in": "template",
  "path": "pages[0].elements[1].text", "line": 11, "column": 17,
  "message": "\"boat\" has no \"skiper\".", "hint": "Did you mean \"skipper\"? \"boat\" has: name, skipper." }
```

An `error` stops the PDF, a `warning` does not. `in` says which file it is, `template` or `data`. A document counts as `template` here.

| `code` | What it means |
|---|---|
| `bad_json` | the file is not valid JSON |
| `bad_version`, `wrong_kind` | the file is not something this version can read |
| `bad_type`, `missing_key`, `bad_value` | a value has the wrong kind, is not there, or is not allowed |
| `unknown_key` (warning) | a key that does nothing, often a typing mistake |
| `unknown_name` | a formula uses a name that does not exist |
| `bad_formula`, `unclosed_placeholder` | a formula cannot be read or worked out |
| `not_a_list` | `rows` or `each` is not a list |
| `missing_file`, `bad_image`, `bad_font` | a file is not there or cannot be read |
| `missing_character` (warning) | the font does not have a letter, so it would not print |
| `unsupported_script` (warning) | the letters of this script have to join or move, and Bloodmark cannot do that yet, so the words would look wrong |
| `off_page`, `overlap` (warnings) | something is outside the page, or a table runs into something else |

## The document inside a PDF

A PDF holds only its pages. With `--embed-source` (or the switch in the playground), it also carries its document, so `bloodmark pdf2json file.pdf` can read it back. Whoever has such a PDF can read that document. It holds nothing that is not on the page.
