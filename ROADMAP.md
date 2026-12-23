# What is missing

The first job is a correct document of any kind ([decision](docs/adr/0004-correct-documents-not-a-design-tool.md)). The order below follows it.

## Next

- **What comes after a long table.** It has a fixed place today, so a template keeps room for it in the bottom margin. It should move down with the table.
- **Page numbers**, and a header or footer that repeats on every page.
- **A second font** for the letters that the first one does not have.
- **Page sizes** other than A4.

## Later

- Merged cells in a table.
- Devanagari: exact places for marks above and below, and text that copies out of the PDF in the right order. OTF fonts.
- Shapes and pictures from a PDF that Bloodmark did not make. Today only its text can be read.

## What does not change

- The JSON format is the promise. A change that breaks it needs a new `version`.
- A template is filled once. The engine draws a document exactly as it is.
- The preview and the PDF come from the same placement. The editor measures nothing by itself.
