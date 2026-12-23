# expr

`expr` is a pure Blood expression and table calculation library for document rendering. It tokenizes and parses expressions into a bounded tree and interprets the tree; it does not invoke an interpreter, access the host, or run template text as code.

## API

All potentially invalid input returns `expr.ExprError { message, position }`. Positions are zero-based **byte offsets** into the expression, or into the complete template for template errors. Errors without a meaningful source position use zero. `error.format()` returns a readable message. In table errors the message is prefixed with the column or footer label; the offset is relative to that formula.

```blood
let json = std.json.Value.parse(r#"{"customer":{"name":"Ada"},"qty":3,"rate":12.5}"#)?
let ctx = expr.Context.new(json)?
let tree = expr.parse("qty * rate")?
let value = expr.evaluate(tree, ctx)?
assert value.display() == "37.5"
assert expr.eval_str("customer.name", ctx)?.display() == "Ada"
assert expr.eval_template("Hello {{ customer.name }}", ctx)? == "Hello Ada"

// A binding shadows the root field of the same name. It can hold an object.
ctx.bind_json("p", std.json.Value.parse(r#"{"watt":250}"#)?)?
assert expr.eval_str("p.watt", ctx)?.display() == "250"
```

- `parse(src) -> Expr` compiles an expression for reuse.
- `evaluate(expr, ctx) -> Value` evaluates with the default budget; `evaluate_with_budget(expr, ctx, limit)` sets a per-evaluation budget.
- `eval_str(src, ctx) -> Value` combines parsing and evaluation.
- `eval_template(text, ctx) -> str` replaces each `{{ expression }}` with its display value. Errors have positions in the complete template. Closing braces inside quoted strings do not end a placeholder.
- `Context.new(json) -> Context` validates and copies a `std.json.Value` root. `ctx.bind(name, value)` and `ctx.bind_json(name, json)` add or replace a higher-priority binding. Context creation and binding can fail on size or depth limits.
- `from_json(json) -> Value` converts a JSON value. Objects stay as JSON-backed values; arrays and scalars are converted. JSON number source text is used directly, including decimal exponents.
- `compute_table(table, rows, ctx) -> TableResult` calculates rows and footers as described below.
- `Value.display()` gives the interpolation and concatenation representation. Numbers omit unnecessary trailing zeroes; null and booleans use `null`, `true`, and `false`. Arrays and objects display as `[array]` and `[object]`.
- `round(scaled_i64, decimals)` and `inr(scaled_i64)` expose the fixed-point rounding and Indian currency formatter directly.

Every function above that can fail has `fails { expr.ExprError }` (JSON parsing itself fails with `std.json.Bad`). `Value` variants are `Number { value: i64 }`, `String { value: str }`, `Bool { value: bool }`, `Null`, `Array { items: Vec<Value> }`, and `Object { value: std.json.Value }`. Number values are scaled as described below.

## Expressions

```ebnf
expression  = conditional ;
conditional = or, [ "?", expression, ":", conditional ] ;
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

Functions:

- `sum`, `avg`, `min`, `max`, `count`: one array or multiple arguments. `sum()` and `count()` are zero; the other empty aggregates fail. Numeric aggregates require numbers; `count` counts all elements.
- `round(x[, decimals])`: half away from zero; default 2, allowed 0–6. `floor`, `ceil`, and `abs` take one number.
- `if(condition, yes, no)` evaluates only the chosen branch. `concat(...)` joins display values. `len` counts Unicode scalar values in a string or elements in an array. `upper` and `lower` use Blood's Unicode text operations.
- `inr(x)` returns Indian grouping and exactly two decimals, with the sign before `₹`. `number(x[, decimals])` uses Western grouping and defaults to two decimals. `percent(x[, decimals])` multiplies by 100 and appends `%`; decimals default to zero. Both accept 0–6 decimal places and use half-away-from-zero rounding.

## Tables

```blood
let table = expr.Table {
    columns: [
        expr.Column { key: "qty", label: "Qty", formula: .None, format: .None },
        expr.Column { key: "rate", label: "Rate", formula: .None, format: .None },
        expr.Column { key: "amount", label: "Amount", formula: .Some("qty * rate"), format: .Some("inr") },
    ],
    footers: [
        expr.Footer { label: "Subtotal", formula: "sum(Amount)", bold: false },
        expr.Footer { label: "GST 18%", formula: "Subtotal * 0.18", bold: false, format: .Some("inr") },
        expr.Footer { label: "Total", formula: "Subtotal + GST", bold: true, format: .Some("inr") },
    ],
}
let rows: Vec<std.json.Value> = [std.json.Value.parse(r#"{"qty":2,"rate":50}"#)?]
let result = expr.compute_table(table, rows, ctx)?
assert result.rows[0][2].value.display() == "100"
assert result.footers[2].value.display() == "118"
assert result.footers[2].formatted is .Some("₹118.00")
```

`Column` has a `key`, `label`, optional `formula`, and optional `format`. A non-formula column reads its row field under its key, or its exact label if the key is empty. A missing row field fails with an error that names the column and the field. Missing fields are not treated as zero. A field that is present and null stays null, and arithmetic on that null fails with `expected number`. Formula expressions still report unknown names as errors.

`Footer` has a `label`, `formula`, and `bold` flag. Its optional `key` defaults to the empty string (no key), and its optional `format` defaults to `.None`. Each column and footer is available in formulas through its nonempty key, its label when the label is an identifier, and the leading identifier in its label. For example, `GST 18%` can be referenced as `GST`, and `Discount (10%)` as `Discount`; the same rule applies to column labels. Identifiers use the ASCII grammar above, so a leading non-identifier character produces no leading alias. A key is usable in an expression when it follows that grammar. All keys, labels, and generated aliases must be unambiguous across both columns and footers; collisions fail with an error naming the ambiguous alias.

Column formulas are parsed once and ordered by their references; references may appear before their dependencies in the specification. They can use row fields, root context and bindings, plus column aliases; column values shadow corresponding row/context names. Each footer sees each column as an array under its aliases, and sees other footers as scalar values under their aliases. Footers are dependency ordered too. Cycles and unknown names fail with the formula owner and byte position.

`TableResult.rows` is a row-major `Vec<Vec<Cell>>`; each cell contains its typed `value` and optional `formatted` text. `TableResult.footers` contains the `label`, typed `value`, `bold` flag, and optional `formatted` text in specification order. Column and footer formats use `inr`, `number`, or `percent` with the formatter's default decimal count. Null values produce no formatted text.

## Decimal representation and limits

Numbers are signed `i64` values scaled by 1,000,000: the range is -9,223,372,036,854.775808 through 9,223,372,036,854.775807. Blood 0.0.19 has no `i128`; multiplication and division use decomposed checked `i64` arithmetic instead. Decimal parsing and arithmetic use checked integer operations, so `0.1 + 0.2 == 0.3`. A literal or JSON number with more than six decimal places rounds half away from zero to six places. Multiplication and division truncate toward zero to six places. Arithmetic outside the range fails with a numeric overflow, and division or modulo by zero fails. Positive literals cannot independently express the magnitude of the minimum signed value; that value can come from JSON or a bound value.

Expression source is limited to 4,096 bytes and parser/evaluator nesting to 64. The default evaluation budget is 10,000 units. Tree visits, context lookups, values traversed and relevant string or aggregate work consume units; exhaustion fails. `evaluate_with_budget` selects another limit. Context construction and each binding separately validate at most 1,000,000 units of input and 64 nesting levels; conversion and evaluation also apply their own budget. These are work limits rather than wall-clock deadlines. Table calculation evaluates each formula with its own default budget. A table or template can contain many formulas, so callers should also bound their document and table sizes.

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
