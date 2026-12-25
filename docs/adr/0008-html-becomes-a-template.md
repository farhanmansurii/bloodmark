# HTML becomes a Template

Many people already have an invoice or a letter as a web page. `htmlToTemplate` reads the simple part of HTML and CSS that paper needs, and writes a **Template** with stacks, rows and tables. The **Engine** then checks, fills and prints it like every other Template.

What the page asks for and the Template cannot say is a note with its line. Nothing is dropped in silence.

## Considered Options

- **Start a browser and print the page.** It copies every style. Rejected because it needs a download of some hundred megabytes and seconds for each PDF, and people who want that have it already.
- **A layout for CSS in the engine.** Rejected because it would be a second way to place things beside stacks and rows, and it would never be complete.
- **Take what fits and stay silent about the rest.** Rejected because a wrong invoice that looks finished is worse than a message.

## Consequences

- A style comes in only when stacks, rows and tables can say it. So the same page gives the same PDF in the browser, in Node and on the command line.
- A table of a Template can hold its rows cell by cell, as a **Document** does.
- Scripts never run, and nothing is loaded from the internet.
