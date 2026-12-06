<div align="center">

<img src="https://raw.githubusercontent.com/nagi-sql/nagi/refs/heads/main/images/logo.png" alt="Logo" width="200">

# nagi-sql

Formatter / Linter / Type Checker / Language Server for SQL

[Documentation](https://nagi-sql.dev)

## Getting started

This extension does not include the nagi CLI. [Install it](https://nagi-sql.dev/docs/latest/installation) first.

Why: the paid [Crew](https://nagi-sql.dev/pricing) plan covers the cost of the AI agents that develop nagi, and it needs `nagi login` and `nagi logout`. A Zed extension cannot add commands like these, so run them with the CLI in a terminal. After you log in, run `editor: restart language server` in Zed.

Configure `nagi.toml` in your repository, then run `nagi` CLI or open in your Editor.

<table>
<tr>
<td>

```toml
[sources.app]
dialect = "PostgreSQL"
include = ["sql/**/*.sql"]
connection = { database = "app" }
migration = {
  include = ["sql/migrations/**/*.sql"],
}
```

</td>
</tr>
</table>

## Free and Crew

Free to try with limits on type checking. [Crew](https://nagi-sql.dev/pricing) removes them.

## License

[nagi SQL Commercial License](https://raw.githubusercontent.com/nagi-sql/nagi-sql/refs/heads/main/LICENSE)

This extension is released under the [MIT License](LICENSE).

</div>
