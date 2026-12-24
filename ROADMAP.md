# What is missing

The first job is a correct document of any kind ([decision](docs/adr/0004-correct-documents-not-a-design-tool.md)). The order below follows it.

## Next

- **Days and names for values.** `date`, `add_days`, `days_between` and `let` are in [the format](FORMAT.md), but the engine does not have them yet. Write a date in the data as it has to print.
- **The other planned keys**: `hidden`, `name` and `meta` on an element, a box around a text, and in a paragraph `space_before`, `space_after`, `level`, `quote` and a list with `check`.
- **SVG pictures.** Many print wrong today: colour names, `style`, gradients, text and some transforms. Use a PNG for those.
- **A second font** for the letters that the first one does not have.

## Later

- Devanagari: exact places for marks above and below, and text that copies out of the PDF in the right order. OTF fonts.
- More of a PDF that Bloodmark did not make: exact mixed colours, text along the outline of its letters, and words in a scan.
- A line between the rows of a table that repeats with the rows, when the template comes from a PDF.
- The tools for agents at an address, for chats that run on a website.

## What does not change

- The JSON format is the promise. A change that breaks it needs a new `version`.
- A template is filled once. The engine draws a document exactly as it is.
- The preview and the PDF come from the same placement. The editor measures nothing by itself.
