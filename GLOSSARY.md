# Bloodmark

Bloodmark turns a **Template** and some **Data** into a correct PDF. It makes any kind of document. A wrong number or a lost letter matters more to it than a fancy effect.

## Language

**Template**:
A page design with blanks in it, plus the rules for filling them. It is the recipe: one Template makes many **Documents**.
_Avoid_: design, master, layout file

**Data**:
The facts for one filling of a **Template**, such as the names, the dates and the rows of a table.
_Avoid_: payload, context, variables, inputs

**Spreadsheet**:
An Excel or CSV file. Each **line** below the names of its columns is the **Data** of one **Document**, and a column is **matched** to its place in the Data.
_Avoid_: mail merge, batch, dataset, record

**Document**:
The finished, filled-in result. It holds only what is printed and is never calculated again.
_Avoid_: resolved document, expanded JSON, output

**Fill**:
To combine one **Template** with one set of **Data** and get one **Document**. A **Document** cannot be filled a second time.
_Avoid_: expand, resolve, hydrate, merge

**Placeholder**:
A blank in a **Template**, written `{{like.this}}`, that takes a value or a calculation from the **Data**.
_Avoid_: variable, token, tag, merge field

**Element**:
One thing on a page: a text, a shape, an image, a table, a graph or a group of these.
_Avoid_: node, object, layer

**Table**:
An **Element** made of rows and columns. A Table that does not fit continues on the next page, and its totals always count every row.
_Avoid_: grid, list

**Graph**:
An **Element** that draws the numbers of a list as bars or lines, with a scale of its own.
_Avoid_: chart, plot, diagram

**Stack**:
An **Element** of a **Template** that puts other Elements below each other and goes on over the next pages. A **Row** puts them beside each other.
_Avoid_: flow, container, flexbox, column

**Block**:
Something ready-made that people put on a page in the **Editor**, such as a QR code or a calendar. It consists of ordinary **Elements**, so it prints everywhere.
_Avoid_: widget, component, plugin

**Check**:
To read a **Template** with its **Data** and list every **Problem**, without making a PDF.
_Avoid_: validate, lint

**Problem**:
One thing that is wrong or looks wrong, with the place it is in and a way to fix it. An error stops the PDF. A warning does not.
_Avoid_: issue, diagnostic, exception

**Engine**:
The part that places every **Element** of a **Document** and draws the pages. The PDF and the preview come from the same placement.
_Avoid_: renderer, core

**Embedded source**:
An optional copy of the **Document** inside the PDF, so that a program can read it back. It is off unless someone asks for it.
_Avoid_: metadata, hidden JSON

**Playground**:
The front page. It shows a **Template**, its **Data** and the pages side by side, and updates the pages while you type.
_Avoid_: demo, sandbox

**Editor**:
The page where people change one **Document** by hand, or make one from nothing. Changes made here do not go back to the **Template**.
_Avoid_: designer, builder, canvas

**Version**:
A state of a **Document** that the **Editor** kept, so that people can go back to it.
_Avoid_: snapshot, revision, backup

**Text box**:
A field that developers put in their own page, `<bloodmark-text>`. People write in it what a **Document** can print, and it gives Markdown, HTML or a PDF.
_Avoid_: rich text editor, WYSIWYG, input
