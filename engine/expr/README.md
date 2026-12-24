# expr

`expr` is a pure Blood expression and table calculation library for document rendering. It tokenizes and parses expressions into a bounded tree and interprets the tree; it does not invoke an interpreter, access the host, or run template text as code.

## API

All potentially invalid input returns `expr.ExprError { message, position, missing, name, owner, known, hint }`. `message` is a part of a sentence for people, such as `there is no "rat"`. Positions are zero-based **byte offsets** into the expression. Errors without a meaningful source position use zero. When a name does not exist, `missing` is true, `name` is that name, `known` lists the names that exist, and `owner` is the path they belong to (empty for the data itself). `hint` says how to write the formula right, and is empty when the message alone says enough.

```blood
let json = std.json.Value.parse(r#"{"customer":{"name":"Ada"},"qty":3,"rate":12.5}"#)?
let ctx = expr.Context.new(json)?
let tree = expr.parse("qty * rate")?
let value = expr.evaluate(tree, ctx)?
assert value.display() == "37.5"
assert expr.eval_str("customer.name", ctx)?.display() == "Ada"
assert expr.eval_str("customer.phone ?? 'no phone'", ctx)?.display() == "no phone"

// A binding shadows the root field of the same name. It can hold an object.
ctx.bind_json("p", std.json.Value.parse(r#"{"watt":250}"#)?)?
assert expr.eval_str("p.watt", ctx)?.display() == "250"
```

- `parse(src) -> Expr` compiles an expression for reuse.
- `evaluate(expr, ctx) -> Value` evaluates with the default budget; `evaluate_with_budget(expr, ctx, limit)` sets a per-evaluation budget.
- `eval_str(src, ctx) -> Value` combines parsing and evaluation.
- `next_placeholder(text, at) -> Option<Placeholder>` finds the next `{{ expression }}` in a text. Closing braces inside quoted strings do not end a placeholder. A placeholder that is not closed is an error at its start.
- `Context.new(json) -> Context` validates and copies a `std.json.Value` root. `ctx.bind(name, value)` and `ctx.bind_json(name, json)` add a binding; the newest binding of a name wins, and every binding wins over the root. `ctx.mark()` and `ctx.reset(mark)` forget the bindings made in between. `ctx.names()` lists every name. Context creation and binding can fail on size or depth limits.
- `from_json(json) -> Value` converts a JSON value. Objects stay as JSON-backed values; arrays and scalars are converted. JSON number source text is used directly, including decimal exponents.
- `compute_table(table, rows, ctx, problems) -> TableResult` calculates rows and footers as described below.
- `Value.display()` gives the interpolation and concatenation representation. Numbers omit unnecessary trailing zeroes; null and booleans use `null`, `true`, and `false`. Arrays and objects display as `[array]` and `[object]`.
- `round(scaled_i64, decimals)` and `inr(scaled_i64)` expose the fixed-point rounding and Indian currency formatter directly.

Every function above that can fail, except `compute_table`, has `fails { expr.ExprError }` (JSON parsing itself fails with `std.json.Bad`). `Value` variants are `Number { value: i64 }`, `String { value: str }`, `Bool { value: bool }`, `Null`, `Array { items: Vec<Value> }`, and `Object { value: std.json.Value }`. Number values are scaled as described below.

## Expressions

```ebnf
expression  = conditional ;
conditional = (fallback | or), [ "?", expression, ":", conditional ] ;
fallback    = unary, "??", unary, { "??", unary } ;
or          = and, { "||", and } ;
and         = equality, { "&&", equality } ;
equality    = relation, { ("==" | "!="), relation } ;
relation    = sum, { ("<" | "<=" | ">" | ">="), sum } ;
sum         = product, { ("+" | "-"), product } ;
product     = unary, { ("*" | "/" | "%"), unary } ;
unary       = ("-" | "!"), unary | postfix ;
postfix     = primary, { ".", identifier | "[", expression, "]" } ;
primary     = number | string | "true" | "false" | "null" | identifier
            | identifier, "(", [ arguments ], ")"
            | "[", [ arguments ], "]" | "(", expression, ")" ;
arguments   = expression, { ",", expression } ;
number      = digit, { digit }, [ ".", { digit } ] ;
identifier  = (letter | "_"), { letter | digit | "_" } ;
```

Identifiers use ASCII letters. Strings use single or double quotes and support `\\`, `\'`, `\"`, `\n`, `\r`, and `\t`; other UTF-8 text is preserved. Numeric literals have at most six nonzero fractional places. JSON numbers may also use exponent notation; values that cannot be represented exactly at the fixed scale fail. Whitespace is allowed between tokens. Binary operators associate left; the conditional associates right.

`+` concatenates if either operand is a string, using display conversion for the other. Otherwise arithmetic requires numbers. Comparisons order two numbers or two strings; ordering different or unsupported types fails. Equality supports all value types and returns false for unlike types. `&&` and `||` short-circuit and return an operand; `!`, `?:`, and `if` use truthiness. Null, false, zero, empty strings, and empty arrays are false; other values are true. Indexes must be nonnegative integral numbers. Missing names, fields, and indexes fail.

A field of an array is the array of that field from every item: `sum(rooms.price)`, `max(rooms.price)`. An item without the field fails and is named, like `"rooms[3]" has no "price"`.

`a ?? b` is `b` when `a` is null, or when a name, field, or index in `a` is missing. Every other error in `a` still fails. Next to another binary operator it needs parentheses, because `10 - discount ?? 0` would read as `(10 - discount) ?? 0` and give a wrong number: write `10 - (discount ?? 0)`.

Functions:

- `sum`, `avg`, `min`, `max`, `count`: one array or multiple arguments. `sum()` and `count()` are zero; the other empty aggregates fail. Numeric aggregates require numbers; `count` counts all elements.
- `round(x[, decimals])`: half away from zero; default 2, allowed 0–6. `floor`, `ceil`, and `abs` take one number.
- `if(condition, yes, no)` evaluates only the chosen branch. `concat(...)` joins display values. `len` counts Unicode scalar values in a string or elements in an array. `upper` and `lower` use Blood's Unicode text operations.
- `chunk(list, n)` cuts a list into lists of `n` items; the last one has what is left. `join(list, separator[, last separator])` makes one text of the display values. A null or empty item is left out with its separator. An object or a list as an item fails.
- `inr(x)` returns Indian grouping and exactly two decimals, with the sign before `₹`. `inr_words(x)` spells the same amount in lakh and crore. `url(x)` percent-encodes a text for a link. `number(x[, decimals])` uses Western grouping and defaults to two decimals. `percent(x[, decimals])` multiplies by 100 and appends `%`; decimals default to zero. Both accept 0–6 decimal places and use half-away-from-zero rounding.

## Tables

```blood
let table = expr.Table {
    columns: [
        expr.Column { key: "qty", label: "Qty", formula: .None, format: .None },
        expr.Column { key: "rate", label: "Rate", formula: .None, format: .None },
        expr.Column { key: "amount", label: "Amount", formula: .Some("qty * rate"), format: .Some("inr") },
    ],
    footers: [
        expr.Footer { label: "Subtotal", formula: "sum(Amount)" },
        expr.Footer { label: "GST 18%", formula: "Subtotal * 0.18", format: .Some("inr") },
        expr.Footer { label: "Total", formula: "Subtotal + GST", format: .Some("inr") },
    ],
}
let rows: Vec<std.json.Value> = [std.json.Value.parse(r#"{"qty":2,"rate":50}"#)?]
let problems: Vec<expr.TableProblem> = []
let result = expr.compute_table(table, rows, mut ctx, mut problems)
assert problems.is_empty()
assert result.rows[0][2].value.display() == "100"
assert result.footers[2].value.display() == "118"
assert result.footers[2].formatted is .Some("₹118.00")
```

`Column` has a `key`, `label`, optional `formula`, and optional `format`. A column without a formula reads its row field under its key, or its exact label if the key is empty. A missing row field is a problem and is not treated as zero. A field that is present and null stays null, and arithmetic on that null is a problem.

`Footer` has a `label` and a `formula`. Its optional `key` defaults to the empty string (no key), and its optional `format` defaults to `.None`.

A formula names a column or footer by its key, by its label when the label is an identifier, or by the first word of its label. `GST 18%` can be used as `GST`, and `Discount (10%)` as `Discount`. The first word only counts when no other column or footer has that name. When two of them have the same key or label, using that name is a problem ("ambiguous"); having it is not. Inside its own formula, the name of a column means the field of the row.

A name in a formula means a column or footer first, then a field of the row, then the data around the table (`ctx`). A column formula sees the value of the other columns in the same row, and footers as single values. `index` is the number of the row from 0, when the row has no field with that name. A footer sees each column as a list, and other footers as single values. Everything is worked out in the order of its references, so a formula may use what comes later in the specification. Cycles are a problem.

`compute_table` never stops at the first mistake. Each problem goes into `problems` once per column or footer and reason, with the first row and the number of rows that have it. A value that could not be worked out is null, and what depends on it is null too, without a second problem.

`TableResult.rows` is a row-major `Vec<Vec<Cell>>`; each cell contains its typed `value` and optional `formatted` text. `TableResult.footers` contains the `label`, typed `value`, and optional `formatted` text in specification order. `TableResult.names` has the names that a formula can use for each column. Column and footer formats use `inr`, `number`, or `percent` with the formatter's default decimal count. Null values produce no formatted text.

## Decimal representation and limits

Numbers are signed `i64` values scaled by 1,000,000: the range is -9,223,372,036,854.775808 through 9,223,372,036,854.775807. Blood 0.0.19 has no `i128`; multiplication and division use decomposed checked `i64` arithmetic instead. Decimal parsing and arithmetic use checked integer operations, so `0.1 + 0.2 == 0.3`. A literal or JSON number with more than six decimal places rounds half away from zero to six places. Multiplication and division truncate toward zero to six places. Arithmetic outside the range fails with a numeric overflow, and division or modulo by zero fails. Positive literals cannot independently express the magnitude of the minimum signed value; that value can come from JSON or a bound value.

Expression source is limited to 4,096 bytes and parser/evaluator nesting to 64. The default evaluation budget is 10,000,000 units. Tree visits, context lookups, values traversed and relevant string or aggregate work consume units; exhaustion fails. `evaluate_with_budget` selects another limit. Context construction and each binding separately validate at most 100,000,000 units of input and 64 nesting levels; conversion and evaluation also apply their own budget. These are work limits rather than wall-clock deadlines. Table calculation evaluates each formula with its own default budget. A table or template can contain many formulas, so callers should also bound their document and table sizes.

## Tests and benchmark

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check
blood test
blood test --release
blood test -k 'invoice benchmark' --show-output --dev
blood test -k 'invoice benchmark' --show-output --release
```

The benchmark constructs 500 rows and calculates `Amount = qty * rate`, `Subtotal = sum(Amount)`, `GST = Subtotal * 0.18`, and `Total = Subtotal + GST`. It checks the result, warms up once, then averages ten full table calculations using `std.perf.now_ns`; table setup and row creation are outside the timed loop, while formula parsing and result construction are included. On this workspace, Blood 0.0.19 with native Clang 19 produced:

| Build | ms/table | µs/table |
| --- | ---: | ---: |
| Debug (`--dev`) | 1.126 | 1126.269 |
| Release (`--release`) | 0.355 | 354.793 |

Measurements are single-run observations and vary with machine load. The benchmark test uses host output only to print its result; the library itself needs no host capabilities.
