# HTML to PDF

`bloodmark html page.html -o page.pdf` prints a simple web page. No browser is started. The page becomes a **Template** first, so you can also keep that and go on with it.

It is made for invoices, letters, reports and mails, with simple HTML and simple styles. It is **not a browser**: it runs no scripts and does not copy every style. Everything that does not print is named with its line, and `--strict` makes no PDF then.

```
invoice.html:14  warning  The style "box-shadow" has no effect.
```

Without the command line, drop the page and its pictures on the [playground](https://bloodmark-pdf.vercel.app/playground.html). They stay in your browser.

## What prints

| Part | What you can use |
|---|---|
| Text | headings, `p`, `br`, `b`, `i`, `u`, `s`, `small`, `sub`, `sup`, `mark`, `code`, `pre`, `blockquote`, `a` with a whole address |
| Lists | `ul`, `ol`, `dl`, lists in lists, `start`, `type` and `list-style-type` |
| Tables | `thead`, `tbody`, `tfoot`, `caption`, `colspan`, `cellpadding`, `border`, a width for each column. The header comes again on every page |
| Boxes | `div`, `section` and the like, with `background`, `border`, `border-radius`, `padding`, `margin`, `width`, `max-width` |
| Beside each other | `display: flex` with `flex`, `gap`, `justify-content` and `align-items`. `display: grid` with `grid-template-columns` such as `1fr 2fr` or `repeat(3, 1fr)` |
| Pictures | PNG, JPEG, WebP and SVG files next to the page, `data:` addresses, and `<svg>` in the page with shapes, fills and lines |
| Letters | `font-family`, `font-size`, `font-weight`, `font-style`, `line-height`, `letter-spacing`, `text-align`, `text-transform`, `color`, `white-space` |
| Your own font | `@font-face` with a TrueType file next to the page. Without it, the PDF takes Helvetica, Times or Courier |
| Pages | `@page { size: A4; margin: 20mm }`, `break-before`, `break-after`, `break-inside: avoid` |
| Top and foot of every page | `@page { @bottom-center { content: "Page " counter(page) " of " counter(pages) } }` |

Styles come from `<style>`, from `style="..."` and from `@media print`. Selectors are tags, classes, ids, attributes, `a b`, `a > b`, `:first-child`, `:last-child` and `:nth-child()`. Variables such as `var(--ink)` work. Units are `px`, `pt`, `mm`, `cm`, `in`, `em`, `rem` and `%`.

## What does not print

| In the page | What happens | What to do |
|---|---|---|
| Scripts | They do not run | Save the page after it is made, or put `{{name}}` in it and give `--data` |
| `<link>` to a style sheet, pictures and fonts from the internet | Left out. Bloodmark never goes on the internet | Put the styles into `<style>` and the files next to the page |
| `float`, `position` | The parts stand below each other | `display: flex` |
| Shadows, gradients, pictures as a background | Left out | One colour, or an `<img>` |
| Forms, videos, frames | Left out | |
| `rowspan` | The words stand in the first row | |
| `text-align: justify` | Prints on the left | |
| A picture between words | Stands on a line of its own | |

## Fill it with data

With `--data`, `{{name}}` in the page takes a value, and every formula of the [guide](agent-guide.md) works. Without `--data`, `{{name}}` prints as it is.

```sh
bloodmark html invoice.html --data invoice.data.json -o invoice.pdf
```

For a table with a line for each item, print the page as a template with `--template invoice.json`. Then write the table as the guide shows it.

## In your code

```js
import { htmlToTemplate, pictureSize } from "bloodmark";

const { template, notes } = htmlToTemplate(html, {
  placeholders: true,                                   // {{name}} takes a value of the data
  sizeOf: (src) => pictureSize(files[src]),             // for an <img> without a width
});
for (const { line, message } of notes) console.log(line, message);
```

`template` goes into `check`, `fill` and `pdf`, like every other one.
