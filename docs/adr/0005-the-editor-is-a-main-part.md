# The editor is a main part, with the freedom of a design tool

At first the editor was a small tool for the last touches by hand (0004). Now people should be able to change anything in a document by hand, or make one from nothing, and do it with pleasure. So the editor gets the freedom of a design tool and the text of a writing tool. It does so on the same engine, the same documents and the same JSON format, because exact pages, real tables and real graphs are what other editors do not have.

We leave out stock photos, live teamwork, accounts and a cloud.

## Consequences

- A document keeps what people need to change it later: a graph keeps its numbers, and a block keeps what it was made from in `meta`. Neither goes into the PDF.
- The engine still calculates nothing in a document. When a cell changes, the editor changes the total with it, as a step that people see and can undo.
- Everything in the editor is a command with a name. The search, the keys, other apps and AI agents use the same list.
- A wrong number or a lost letter is still worse than a missing effect.
