# The Text box is for text that ends in a Document

People asked for one thing in place of the text editors that they add to their pages. The **Text box** gives exactly what a **Document** can print: paragraphs, three sizes of headings, lists, bold, italic and links. What people see in it is what the PDF gets, and its value is short Markdown that a **Template** can take.

It is a custom element without a framework, and it uses the writing code of the **Editor**. The **Engine** is loaded for the first PDF, not before.

## Considered Options

- **A general editor with extensions, such as Lexical.** Then people could make text that no page can print, such as nested tables or videos. Rejected because it breaks "what you see is what you print", and other projects do it well.
- **A React component.** Rejected because plain pages, Vue and Svelte could not use it. React 19 takes custom elements as they are.

## Consequences

- A new kind of text comes into the box only after the engine can print it.
- One button of your own is possible, a new kind of block is not.
- Writing together at the same time stays out, see 0005.
