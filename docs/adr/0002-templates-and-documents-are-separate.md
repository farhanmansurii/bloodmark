# A Template is filled once and becomes a Document

One JSON shape used to serve as both the recipe and the finished result, and the engine calculated tables again each time it drew them. A total could then change after it was printed on screen, and text in the data that looked like a formula was run as one. Now a Template is filled exactly once, the result is marked `"kind": "document"`, and the engine draws a Document exactly as it is.

## Considered Options

- **Keep one shape and calculate late.** Less code, but a split table adds up each page separately and text from the data can act as code.
- **Keep the formulas in the Document so it stays editable.** Rejected because the printed file would then carry fields that nobody chose to print.

## Consequences

- A Table in a Document holds only the printed text of its cells. The original rows and formulas stay in the Template and the Data.
- A change made by hand in the Editor does not go back to the Template.
