# What is missing

The first job is a correct document of any kind ([decision](docs/adr/0004-correct-documents-not-a-design-tool.md)). The order below follows it.

## Next

- **`stack` and `row` in the packages.** The engine has them, but `@bloodmark/schema` does not know them yet.
- **SVG pictures.** Many print wrong today: colour names, `style`, gradients, text and some transforms. Use a PNG for those.
- **A second font** for the letters that the first one does not have.

## Later

- Devanagari: exact places for marks above and below, and text that copies out of the PDF in the right order. OTF fonts.
- Shapes and pictures from a PDF that Bloodmark did not make. Today only its text can be read.

## What does not change

- The JSON format is the promise. A change that breaks it needs a new `version`.
- A template is filled once. The engine draws a document exactly as it is.
- The preview and the PDF come from the same placement. The editor measures nothing by itself.
