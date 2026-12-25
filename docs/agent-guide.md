# Bloodmark

> Write a template and data as JSON, get a correct PDF. This page is everything an AI agent needs for that.

You write two JSON files. The **template** is the look of the page, with `{{placeholders}}`. The **data** is the content of one document. Bloodmark fills the template, calculates the totals and draws the PDF. One template makes many documents, so each value that changes between two of them belongs in the data.

## Steps

1. **Start from an example.** Copy the closest one from the list at the end and change it.
2. **Check.** Repeat until `problems` is empty.
   ```sh
   bloodmark check trip.template.json --data trip.data.json --json
   ```
3. **Render.** Done when the exit code is 0.
   ```sh
   bloodmark render trip.template.json --data trip.data.json -o trip.pdf --strict
   ```
4. **Look at every page.** Done when each name and number on the picture matches the data, and nothing is cut off or crowded.
   ```sh
   pdftoppm -r 80 -png trip.pdf page
   ```
   On a Mac without it: `sips -s format png trip.pdf --out page.png` (first page only).
5. **Try hard data.** Repeat steps 2 to 4 with the longest name you can expect, with every optional value missing, with one line, and with sixty lines.

For many documents from one Excel or CSV file, use `bloodmark each trip.template.json trips.xlsx --data trip.data.json -o trips`. It makes one PDF for each line, and it says which columns need `--match "Column=place"`.

Exit codes: 0 done, 1 a problem in your files, 2 wrong use of the command. `--strict` also stops on warnings. Every problem says where it is and what to do:

```json
{ "level": "error", "code": "unknown_name", "in": "template", "path": "pages[0].elements[1].text", "line": 11, "column": 17,
  "message": "\"boat\" has no \"skiper\".", "hint": "Did you mean \"skipper\"? \"boat\" has: name, skipper." }
```

## From a PDF that exists

To copy the look of a PDF, do not draw it again. With the MCP server `bloodmark mcp`, call `template_from_pdf`: it writes a template and its data. Look at the names, call it again with your own `blanks` when they are poor, then change the data and call `render`. Without MCP, `bloodmark import old.pdf -o old.document.json` gives the page as a document. Replace the words that change with placeholders and set `"kind": "template"`.

The fonts of such a PDF often hold only the letters that it printed. `check` names each letter that is missing. Use a built-in font for that text.

## A complete example

`trip.template.json`

```json
{
  "version": 1,
  "kind": "template",
  "styles": { "small": { "font_size": 8, "color": "#6b7280" } },
  "pages": [{
    "size": "A4",
    "margins": { "top": 48, "right": 48, "bottom": 120, "left": 48 },
    "elements": [
      { "id": "title", "type": "text", "x": 48, "y": 48, "max_width": 499, "text": "{{title}}", "font": "Helvetica-Bold", "font_size": 28 },
      { "id": "boat", "type": "text", "x": 48, "y": 100, "max_width": 240, "font_size": 10, "line_height": 1.5,
        "text": "{{boat.name}}, sailed by {{boat.skipper}}\n{{boat.phone ?? \"\"}}" },
      { "id": "distance", "type": "text", "x": 307, "y": 96, "max_width": 240, "align": "right", "font_size": 20,
        "text": "{{number(tables.days.Distance, 1)}} km" },
      { "id": "km", "type": "graph", "kind": "hbar", "x": 48, "y": 156, "w": 499, "h": 66,
        "rows": "{{days}}", "label": "{{route}}", "series": [{ "value": "km" }] },
      { "id": "days", "type": "table", "x": 48, "y": 246, "w": 499, "font_size": 9.5, "row_height": 24,
        "border": false, "header_fill": "none", "cell_padding": 0, "footer_align": "right",
        "columns": [
          { "key": "route", "label": "Route", "width": 250 },
          { "key": "km", "label": "km", "align": "right" },
          { "key": "hours", "label": "Hours", "align": "right" },
          { "label": "Speed", "value": "km / hours", "align": "right", "format": "number" }
        ],
        "rows": "{{days}}",
        "footer": [
          { "label": "Distance, km", "value": "sum(km)", "format": "number" },
          { "label": "Time, hours", "value": "sum(hours)", "format": "number" },
          { "label": "Average speed", "value": "Distance / Time", "format": "number", "bold": true }
        ] },
      { "id": "note", "type": "text", "x": 48, "y": 740, "max_width": 499, "font_size": 9.5, "line_height": 1.4, "markdown": "{{note ?? \"\"}}" }
    ]
  }]
}
```

`trip.data.json`

```json
{
  "title": "Round the bay in three days",
  "boat": { "name": "Asha", "skipper": "José Fernandes" },
  "days": [
    { "route": "Harbour to Lighthouse Island", "km": 24.5, "hours": 3 },
    { "route": "Lighthouse Island to North Beach", "km": 31, "hours": 4.5 },
    { "route": "North Beach to Harbour", "km": 18, "hours": 2 }
  ],
  "note": "Speeds are in kilometres per hour.\n- **Third day:** leave before the tide turns, at 7 in the morning.\n- [Times of the tides](https://example.org/tides)"
}
```

It needs no other files. The distance prints as 73.50 in the table, and as 73.5 km at the top. The graph and the table read the same `days`.

## Page

- A4 only: 595.28 wide, 841.89 high, in points (28.35 points are 1 cm). `x` goes right and `y` goes down from the top left corner.
- Elements stay where you put them, and a later element paints on top of an earlier one. Only a table grows with its data.
- `margins` matter for tables: a table that reaches the bottom margin continues below the top margin of the next page. Put what comes after a table, such as a note or a signature, inside a large bottom margin. Then no table can run into it.

## Elements

| `type` | Needs | Also useful |
|---|---|---|
| `text` | `x`, `y`, `text` or `markdown` | `font`, `font_size` (12), `color`, `max_width`, `align`, `line_height` (1.2), `style`, `paragraphs` |
| `table` | `x`, `y`, `w`, `columns`, `rows` | see Tables |
| `graph` | `x`, `y`, `w`, `h`, `rows`, `series` | see Graphs |
| `rect`, `ellipse` | `x`, `y`, `w`, `h` | `fill`, `stroke`, `stroke_width`, `radius`, `radii` |
| `line` | `x1`, `y1`, `x2`, `y2` | `stroke`, `stroke_width`, `dash`; `start` and `end` for a tip: `arrow`, `triangle`, `dot`, `bar` |
| `path` | `d` (an SVG path) | `fill`, `stroke` |
| `polygon` | `points` as `[[x, y], ...]` | `fill`, `stroke` |
| `star` | `cx`, `cy`, `r` | `r2`, `points` (a number), `fill` |
| `image` | `x`, `y`, `w`, `h`, `src` | `fit`: `fill`, `contain` or `cover`; `focus`: `[0.5, 0.5]` |
| `group` | `elements` | `clip`, `opacity`, `transform` |
| `repeat` | `each`, `elements` | `as` (names the item), `index` counts from 0 |
| `if` | `when`, `elements` | |

- Give each text and table an `id`. Problems use it to name the element.
- Colours are `"#1d2126"` or `"none"`. `fill` can also be `{ "type": "linear", "x1": 0, "y1": 0, "x2": 200, "y2": 0, "stops": [{ "offset": 0, "color": "#f0a400" }, { "offset": 1, "color": "#ffffff" }] }`.
- Every element takes `opacity`, `clip` (`{ "type": "rect", "x": 0, "y": 0, "w": 200, "h": 100, "radius": 8 }`) and `transform` (`{ "rotate": 45, "scale": 1, "translate": [0, 0] }`).

## Text and fonts

- `y` is the top of the first line. A text is as high as its lines times `font_size` times `line_height`. `\n` starts a new line.
- `max_width` makes a text wrap, and `align` (`left`, `center`, `right`) works inside it. Give a `max_width` to every text that comes from the data.
- `Helvetica`, `Helvetica-Bold`, `Times-Roman` and `Courier` need no file, and hold Western European letters only. For `₹` or any other script, add a font to `font_files` and use its name.
- `styles` holds shared text keys: `"style": "small"`. A key on the element wins over the style.
- For bold words, links, headings and lists, write `markdown` in place of `text`: `"markdown": "## Before you come\nAnswer before **{{date}}**.\n- [the map](https://example.org)"`. It knows `**bold**`, `*italic*`, `[words](https://...)`, `#` to `###`, `- ` and `1. `. Every line is a line on the page.
- A long text that changes with each document belongs in the data, as Markdown. Its placeholder stands alone on a line: `"markdown": "Dear {{to.name}},\n\n{{letter}}\n\nYours sincerely,"`. The words after it in the same text move down when the letter is longer.
- A colour or a size for some words needs `paragraphs` in place of `text`: `[{ "runs": [{ "text": "Answer before " }, { "text": "{{date}}", "color": "#b3261e" }] }]`. A paragraph takes `align` and `list` (`bullet` or `number`). A run takes `bold`, `italic`, `underline`, `color`, `size`, `font` and `link`.

## Placeholders

Any value in the template can be a formula in `{{ }}`: `"text": "Sailed by {{boat.skipper}}"`, `"x": "{{48 + index * 40}}"`, `"fill": "{{hours > 4 ? '#b3261e' : '#0a7d4f'}}"`.

- Names: `boat.name`, `days[0].km`. A name that the data does not have is an error. For an optional value write `{{boat.phone ?? ""}}`.
- Operators: `+ - * / %`, `== != < <= > >=`, `&& || !`, `a ? b : c`, `a ?? b`.
- Numbers to text: `inr(484300)` is ₹4,84,300.00, `inr_words(484300)` is Rupees Four Lakh Eighty Four Thousand Three Hundred Only, `number(8020, 0)` is 8,020, `percent(0.18)` is 18%.
- Lists: `sum`, `avg`, `min`, `max`, `count`, `len`, over one field of every item: `{{sum(days.km)}}`. Others: `round(x, 2)`, `floor`, `ceil`, `abs`, `upper`, `lower`, `concat`.
- There is no function for dates. Write a date in the data as it has to print, such as `"18 December 2026"`.
- `url(name)` makes a text safe inside a link or a QR code: `"upi://pay?pa={{upi}}&pn={{url(name)}}&cu=INR"`.
- `{ "type": "if", "when": "boat.phone ?? false", "elements": [...] }` prints its elements only when the value is there.
- `{ "type": "repeat", "each": "rooms", "as": "room", "elements": [{ "type": "text", "x": 48, "y": "{{100 + index * 20}}", "text": "{{room.name}}" }] }` prints them once for each item.

## Tables

- A column shows a field of the row (`key`) or a formula (`value`). `format` is `inr`, `number` or `percent`. Columns without a `width` share the space that is left. Long text wraps and the row grows.
- For a table that is not a list in the data, write the rows cell by cell: `"rows": [["Tea", "{{price}}"], [{ "text": "Sold out", "span": 2 }]]`. Its footer lines need `cells`.
- `footer` lines come once, after the last row. A formula names a column by its `key` or `label` (`sum(km)`), and an earlier footer line by its `key`, its `label` or the first word of its `label` (`Distance`). It also sees the data (`boat.name`).
- `{{tables.days.Distance}}` is a footer value of the table with the `id` `days`, for use anywhere in the template.
- Look: `row_height` (the least height), `header_height`, `cell_padding`, `border` (`false` removes the frame), `rule_color`, `header_fill`, `header_color`, `footer_align` (`right` puts the label next to the amount).

## Graphs

A graph reads a list as a table does, makes its own scale and prints its own numbers. Point both at the same list, then they always agree:

```json
{ "id": "speed", "type": "graph", "kind": "line", "x": 48, "y": 160, "w": 499, "h": 140,
  "rows": "{{days}}", "label": "{{route}}",
  "series": [{ "label": "km", "value": "km" }, { "label": "Hours", "value": "hours", "color": "#c3cad5" }] }
```

- `kind`: `bar` to compare, `hbar` when the names are long or for the parts of a whole, `line` for a course over time. There is no pie.
- `value` is a formula for each row: `"km"`, `"km / hours"`, or `"item"` when the list holds plain numbers. `format` is `inr`, `number` or `percent`.
- To make one bar stand out: `"color": "{{km == max(days.km) ? '#d9622b' : '#c3cad5'}}"`.
- A graph has no title. Put a text above it that says what is counted, and in which unit.

## Files

`src` of an image or a font is a path next to the template. It can also be a `data:` URI, or a name in `"assets": { "logo.png": { "data": "data:image/png;base64,..." } }`. Images are PNG, JPEG, WebP or simple SVG.

## A page that looks good

- One left edge for everything, and columns that start on the same `x` in every block. Margins of 48 or more.
- Three text sizes: a title of 28 or more, text of 9.5 to 10.5, labels of 8 in grey. Size and space do more than boxes and lines.
- One accent colour, used once or twice. Text in near-black.
- Numbers align right. For a clean table: `"border": false, "header_fill": "none", "cell_padding": 0`.

## In the browser

The playground draws while you type. An agent that can run JavaScript in the page drives it like this, and people see each step:

```js
await bloodmark.set({ template, data })   // objects or JSON text; returns the same report as `check`
await bloodmark.get()                     // template, data, document, problems, pages
await bloodmark.download()                // saves the PDF, like the Export button
```

`set` also takes `name` and `files` (`{ "logo.png": "data:image/png;base64,..." }`). `await bloodmark.pdf()` returns the PDF as a `data:` URI.

## Examples

In the folder `examples/` of the repository, and under the same path on the playground's address.

| Template | Data | Shows |
|---|---|---|
| `report.template.json` | `report.data.json` | a drawn picture, calculated numbers, a chart made of single shapes |
| `year.template.json` | `year.data.json` | three graphs, a table and big numbers from the same rows |
| `parts.template.json` | `parts.data.json` | a technical drawing, a table over three pages with sums |
| `certificate.template.json` | `certificate.data.json` | a pattern from a `repeat`, centred text, a line that depends on the data |
| `gst.template.json` | `gst.data.json` | an Indian invoice: CGST and SGST or IGST, `inr`, `inr_words`, a UPI code |
| `rent.template.json` | `rent.data.json` | twelve rent receipts, three on a page, from one list |
| `salary.template.json` | `salary.data.json` | an Indian salary slip with two tables beside each other |
| `letter.template.json` | `letter.data.json` | a long text from the data with bold words and a list, a drawn signature, no files |

A filled template is a **document**: fixed text, with no placeholders. `bloodmark fill template.json --data data.json -o document.json` writes one, and `render` accepts it. `--embed-source` stores that document inside the PDF, so `bloodmark pdf2json file.pdf` can read it back.
