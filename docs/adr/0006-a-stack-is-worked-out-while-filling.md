# A Stack is worked out while filling

What stands below a long text or a table has to move down with it, over as many pages as it needs. A Stack and a Row in a Template do that, and filling turns them into Elements with fixed places. So a Document stays what it was: every page and every place is in the file, and the engine draws it as it is.

## Considered Options

- **Keep the Stack in the Document and place its Elements while drawing.** Then a text that somebody edits by hand would push the rest down. Rejected because pages would exist that are not in the file, and the editor, the versions and every program that reads a Document would have to work them out again.

## Consequences

- In the Editor, a longer text does not move what is below it. How a long text goes on over pages while people edit it by hand is still open.
