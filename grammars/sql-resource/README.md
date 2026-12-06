# tree-sitter-sql-resource

A tree-sitter grammar for the `sql-resource` code fence nagi's hover shows
(`TABLE app.public.users ( ... )`, `COLUMN`, `RETURNS TABLE (...)`, ...).

It mirrors `editors/vscode/syntaxes/sql-resource.tmLanguage.json` of nagi-zig:
the same element gets the same kind of node, so the hover is coloured like the
SQL file. The table of elements is `docs/vscode-colors.md` of nagi-zig;
`languages/sql-resource/highlights.scm` maps the nodes to Zed's captures.

Zed loads `src/` as it is: after changing `grammar.js` or `keywords.js`, run
`tree-sitter generate` and commit `src/`, then point `rev` of
`[grammars.sql_resource]` in `extension.toml` at the new commit.

`keywords.js` is the keyword list of `sql.tmLanguage.json` of nagi-zig.

## Where it differs from the TextMate grammar

- `JSON KEY` / `JSON VALUE` lines are not special: the path is not told from
  the type at the end of the line.
- A name with a quote inside a bare word (`a"b`) is not understood.
