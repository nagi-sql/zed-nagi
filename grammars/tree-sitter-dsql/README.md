# tree-sitter-dsql

A tree-sitter grammar for the declaration files (`.dsql`) of nagi SQL
(`DECLARE FUNCTION f(a INTEGER) RETURNS TEXT;`, `DECLARE TABLE`, ...).

It mirrors `editors/vscode/syntaxes/dsql.tmLanguage.json` of nagi-zig: the same
element gets the same kind of node, so a `.dsql` file is coloured like a SQL
file. The table of elements is `docs/vscode-colors.md` of nagi-zig;
`languages/dsql/highlights.scm` maps the nodes to Zed's captures.

Zed loads `src/` as it is: after changing `grammar.js`, run
`tree-sitter generate` and commit `src/`, then point `rev` of
`[grammars.dsql]` in `extension.toml` at the new commit. `tree-sitter test`
checks the syntax trees in `test/corpus`.

## Where it differs from the TextMate grammar

- The schema of a qualified name (`app.users`) has a node of its own, as in the
  semantic tokens of `nagi lsp`; the TextMate grammar gives the whole name one
  colour.
- `DECLARE` and the words after it may be on different lines.
- The names of a type's modifiers (`numeric(10, x)`) are coloured as types.
- The point of a number (`1.5`) is a part of the number.
- A parameter with neither a type nor `:=` or `=>` (`pad(value)` of DuckDB) is
  coloured as a type in both, because `f(INTEGER)` of PostgreSQL looks the same.
- A function call or a cast after the first word of a default
  (`'x' || f(1)`) is coloured as a function; the TextMate grammar gives it the
  colour of a type.
