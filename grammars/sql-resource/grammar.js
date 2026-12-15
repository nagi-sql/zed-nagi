/// A tree-sitter grammar for the `sql-resource` code fence nagi's hover shows.
///
/// It mirrors editors/vscode/syntaxes/sql-resource.tmLanguage.json of nagi-zig:
/// the same element gets the same kind of node, so the colours of the hover
/// agree with the SQL file. docs/vscode-colors.md of nagi-zig is the table of
/// elements.
const { caseInsensitive, upperCaseOnly } = require("./keywords.js");

const ci = (word) =>
  new RegExp(
    word
      .split("")
      .map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c))
      .join(""),
  );

// Words rule 32 of the TextMate grammar does not treat as a function name
// when a `(` follows.
const NOT_FUNCTION = new Set(
  (
    "ALL AND ANY ARRAY BETWEEN CHECK COALESCE EXISTS EXTRACT GREATEST GROUPING IN INCLUDE KEY LEAST NORMALIZE NOT NULLIF ON OR OVERLAY POSITION ROW SOME SUBSTRING TREAT TRIM UNIQUE USING VALUES JSON JSON_ARRAY JSON_ARRAYAGG JSON_EXISTS JSON_OBJECT JSON_OBJECTAGG JSON_QUERY JSON_SCALAR JSON_SERIALIZE JSON_TABLE JSON_VALUE XMLATTRIBUTES XMLCONCAT XMLELEMENT XMLEXISTS XMLFOREST XMLNAMESPACES XMLPARSE XMLPI XMLROOT XMLSERIALIZE XMLTABLE"
  ).split(" "),
);

// Words with their own rule; they are not plain keywords.
const OWN_RULE = new Set([
  "AS", "CONSTRAINT", "USING", "REFERENCES", "RETURNS", "PRECISION", "VARYING",
]);

// Declarations of a hover start with these upper-case words.
const DECLARATION_WORDS = [
  "COLUMN", "TABLE", "VIEW", "SCHEMA", "DATABASE", "TYPE", "ALIAS", "CTE",
  "FUNCTION", "PROCEDURE", "ROLE", "PARAMETER", "ARGUMENT", "RELATION", "INDEX", "UNIQUE", "FOR", "ON",
];

const wordTokens = [
  ...caseInsensitive
    .filter((w) => !OWN_RULE.has(w.toUpperCase()))
    .map((w) => ({ word: w.toUpperCase(), token: token(ci(w)) })),
  ...upperCaseOnly
    .filter((w) => !OWN_RULE.has(w))
    .map((w) => ({ word: w, token: token(w) })),
  ...["CTE", "NORELY", "QUERY", "RELY", "VARIADIC", "SETOF", "ARGUMENT", "RELATION"].map((w) => ({
    word: w,
    token: token(w),
  })),
];
const typeWordTokens = [token(ci("precision")), token(ci("varying"))];
const functionTokens = wordTokens
  .filter(({ word }) => !NOT_FUNCTION.has(word))
  .map(({ token }) => token);

// One token per word, shared by every rule that uses the word.
const tokenOf = new Map(wordTokens.map(({ word, token }) => [word, token]));
const decl = (word) => tokenOf.get(word) ?? token(word);
const declarationTokens = DECLARATION_WORDS.map(decl);

// A name that is one of the given kinds of node.
const name = ($, kind) => alias($._word, $[kind]);

// `a`, `a.b`, `a.b.c`: the last name is `last`, the ones before are `prefix`.
const qualified = ($, prefix, last, max = 3) =>
  choice(
    ...Array.from({ length: max }, (_, i) =>
      seq(
        ...Array.from({ length: i }, () => seq(name($, prefix), ".")),
        name($, last),
      ),
    ),
  );

// One word of a type: a name, or a keyword, which is a type word here.
const typePart = ($, ...except) =>
  choice(
    alias($.identifier, "type_part"),
    ...[...wordTokens, ...typeWordTokens.map((token) => ({ word: "", token }))]
      .filter(({ word }) => !except.includes(word))
      .map(({ token }) => alias(token, "type_part")),
  );

module.exports = grammar({
  name: "sql_resource",

  word: ($) => $.identifier,

  conflicts: ($) => [[$._column_word, $._item], [$._column_word, $.type_word], [$._column_word, $.keyword], [$.references_clause], [$.constraint_reference], [$._type_after_as], [$.type_name], [$.using_reference], [$._item, $._qualified_call_head], [$._word, $.type_name]],

  extras: ($) => [/[ \t]+/, $.comment],

  rules: {
    source_file: ($) =>
      seq(optional($._line), repeat($._next_line)),

    _next_line: ($) =>
      choice(
        seq($._newline, optional($._line)),
        seq($._newline_two, optional($._line_two)),
        seq($._newline_indent, optional($._line)),
      ),

    // "\n" without indent / with exactly two spaces / with any other indent.
    _newline: () => token(/\r?\n/),
    _newline_two: () => token(/\r?\n  /),
    _newline_indent: () => token(/\r?\n[ \t]+/),

    _line: ($) =>
      choice(seq($._declaration, repeat($._item)), repeat1($._item)),

    // A line indented by two spaces is a column of a table when a word and a
    // type follow.
    _line_two: ($) =>
      choice(
        seq($._declaration, repeat($._item)),
        seq($.column_definition, repeat($._item)),
        repeat1($._item),
      ),

    column_definition: ($) =>
      prec.dynamic(
        2,
        seq(
          choice(
            alias($._column_word, $.column),
            alias($.loose_name, $.column),
          ),
          $.type_name,
        ),
      ),

    // A column is not named like a constraint.
    _column_word: ($) =>
      typePart($, "CONSTRAINT", "PRIMARY", "UNIQUE", "FOREIGN", "CHECK", "EXCLUDE", "INDEX"),

    // `?column?`, the name of a column nothing named.
    loose_name: () => token(/[?@#%&*+<>=!~^|:;\[\]{}$\\][^\s.(),]*/),

    _declaration: ($) =>
      choice(
        $.column_declaration,
        $.relation_declaration,
        $.schema_declaration,
        $.database_declaration,
        $.type_declaration,
        $.alias_declaration,
        $.cte_declaration,
        $.routine_declaration,
        $.role_declaration,
        $.parameter_declaration,
        $.argument_declaration,
        $.index_declaration,
      ),

    _item: ($) =>
      choice(
        $.string,
        $.number,
        $.operator,
        alias(decl("INDEX"), $.keyword),
        alias(decl("CHECK"), $.keyword),
        alias(decl("PRIMARY"), $.keyword),
        alias(decl("FOREIGN"), $.keyword),
        alias(decl("EXCLUDE"), $.keyword),
        alias(decl("UNIQUE"), $.keyword),
        $.constraint_reference,
      ),

    _declaration: ($) =>
      choice(
        $.column_declaration,
        $.relation_declaration,
        $.schema_declaration,
        $.database_declaration,
        $.type_declaration,
        $.alias_declaration,
        $.cte_declaration,
        $.routine_declaration,
        $.role_declaration,
        $.parameter_declaration,
        $.argument_declaration,
        $.condition_declaration,
        $.variable_declaration,
        $.label_declaration,
        $.index_declaration,
      ),

    column_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(decl("COLUMN"), $.keyword),
          choice(
            seq(
              name($, "namespace"), ".", name($, "namespace"), ".",
              name($, "relation"), ".", name($, "column"),
              optional($.type_name),
            ),
            seq(
              name($, "namespace"), ".", name($, "relation"), ".",
              name($, "column"), optional($.type_name),
            ),
            seq(name($, "relation"), ".", name($, "column"), optional($.type_name)),
            seq(name($, "column"), optional($.type_name)),
          ),
        ),
      ),

    relation_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(
            choice(
              decl("TABLE"),
              decl("VIEW"),
              decl("RELATION"),
              seq(decl("MATERIALIZED"), decl("VIEW")),
              seq(decl("FOREIGN"), decl("TABLE")),
            ),
            $.keyword,
          ),
          qualified($, "namespace", "relation"),
        ),
      ),

    schema_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(decl("SCHEMA"), $.keyword),
          qualified($, "namespace", "namespace", 2),
        ),
      ),

    database_declaration: ($) =>
      prec.right(3, seq(alias(decl("DATABASE"), $.keyword), name($, "namespace"))),

    type_declaration: ($) =>
      prec.right(3, seq(alias(decl("TYPE"), $.keyword), $.type_name)),

    alias_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(decl("ALIAS"), $.keyword),
          name($, "relation"),
          optional(
            seq(
              alias(decl("FOR"), $.keyword),
              alias(choice(decl("TABLE"), decl("VIEW")), $.keyword),
              optional(qualified($, "namespace", "relation")),
            ),
          ),
        ),
      ),

    cte_declaration: ($) =>
      prec.right(
        3,
        seq(alias(decl("CTE"), $.keyword), name($, "relation")),
      ),

    routine_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(
            choice(
              seq(decl("WINDOW"), decl("FUNCTION")),
              seq(decl("AGGREGATE"), optional(decl("FUNCTION"))),
              decl("FUNCTION"),
              decl("PROCEDURE"),
            ),
            $.keyword,
          ),
          qualified($, "namespace", "function", 2),
          optional($.type_parameter_list),
          optional(
            seq(
              alias("(", $.operator),
              optional($.routine_parameters),
              alias(")", $.operator),
            ),
          ),
        ),
      ),

    type_parameter_list: ($) =>
      seq(
        alias("<", $.operator),
        $.type_name,
        repeat(seq(alias(",", $.operator), $.type_name)),
        optional(seq(alias(decl("AS"), $.keyword), $.type_name)),
        alias(">", $.operator),
      ),

    routine_parameters: ($) =>
      seq(
        $.routine_parameter,
        repeat(seq(alias(",", $.operator), $.routine_parameter)),
      ),

    routine_parameter: ($) =>
      seq(
        choice(
          $.official_argument,
          $.named_parameter,
          $.continued_parameter,
          $.unnamed_parameter,
          alias("*", $.operator),
        ),
        optional(seq(alias(decl("NOT"), $.keyword), alias(decl("NULL"), $.keyword))),
        optional(seq(alias(decl("DEFAULT"), $.keyword), $.default_value)),
      ),

    official_argument: ($) =>
      seq(
        alias("<", $.operator),
        alias($._word, $.argument_name),
        alias(">", $.operator),
      ),

    named_parameter: ($) =>
      prec(
        5,
        seq(
          optional($.parameter_mode),
          name($, "argument_name"),
          $.parameter_type,
          repeat($.type_word),
        ),
      ),

    continued_parameter: ($) =>
      prec.dynamic(
        1,
        prec(
          6,
          seq(optional($.parameter_mode), $.parameter_type, $.type_word, repeat($.type_word)),
        ),
      ),

    unnamed_parameter: ($) =>
      prec(1, seq(optional($.parameter_mode), $.parameter_type)),

    parameter_mode: ($) =>
      prec(
        4,
        alias(
          choice(decl("OUT"), decl("INOUT"), decl("IN"), decl("VARIADIC")),
          $.keyword,
        ),
      ),

    parameter_type: ($) =>
      seq(
        $.type_name,
        repeat(seq(alias("[", $.operator), alias("]", $.operator))),
        optional($.type_modifier),
      ),

    type_modifier: ($) =>
      seq(
        alias("(", $.operator),
        optional(seq($.number, repeat(seq(alias(",", $.operator), $.number)))),
        alias(")", $.operator),
      ),

    default_value: ($) => repeat1($._default_atom),

    _default_atom: ($) =>
      choice(
        $.string,
        $.number,
        $.keyword,
        $.identifier,
        $.call,
        $.operator,
        seq(
          alias("(", $.operator),
          optional($.default_value),
          alias(")", $.operator),
        ),
      ),

    role_declaration: ($) =>
      prec.right(3, seq(alias(decl("ROLE"), $.keyword), name($, "variable_name"))),

    parameter_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(decl("PARAMETER"), $.keyword),
          alias($.parameter_name, $.argument_name),
          optional($.type_name),
        ),
      ),

    // `ARGUMENT OUT x INTEGER DEFAULT 1`: an argument of a routine's declaration.
    argument_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(decl("ARGUMENT"), $.keyword),
          optional(alias(choice(decl("IN"), decl("OUT"), decl("INOUT"), decl("VARIADIC")), $.keyword)),
          name($, "argument_name"),
          optional($.type_name),
        ),
      ),

    // `VARIABLE blk.x CONSTANT INTEGER NOT NULL DEFAULT 1`: a PL/pgSQL
    // variable. The label of `blk.x` is a namespace, as in the SQL file; the
    // rest of the line (`NOT NULL`, `DEFAULT <expression>`) is read as items.
    variable_declaration: ($) =>
      prec.right(
        3,
        seq(
          alias(decl("VARIABLE"), $.keyword),
          optional(seq(name($, "namespace"), ".")),
          name($, "variable_name"),
          optional(alias(decl("CONSTANT"), $.keyword)),
          $.type_name,
          optional(seq("(", qualified($, "namespace", "relation"), ")")),
        ),
      ),

    condition_declaration: ($) =>
      prec.right(3, seq(alias(decl("CONDITION"), $.keyword), name($, "variable_name"))),

    // `LABEL blk`: the label of a PL/pgSQL block or loop is a namespace.
    label_declaration: ($) =>
      prec.right(3, seq(alias(decl("LABEL"), $.keyword), name($, "namespace"))),

    index_declaration: ($) =>
      prec.right(
        3,
        seq(
          optional(alias(decl("UNIQUE"), $.keyword)),
          alias(decl("INDEX"), $.keyword),
          qualified($, "namespace", "relation"),
          optional(
            seq(
              alias(decl("ON"), $.keyword),
              qualified($, "namespace", "relation"),
            ),
          ),
        ),
      ),

    _item: ($) =>
      choice(
        $.string,
        $.number,
        $.cast,
        $.as_clause,
        $.constraint_reference,
        $.using_reference,
        $.references_clause,
        $.routine_argument,
        $.returns_clause,
        $.type_word,
        $.call,
        $._qualified_call,
        $.keyword,
        $.operator,
        alias(".", $.operator),
        $.identifier,
      ),

    cast: ($) => prec(2, seq(alias("::", $.operator), $.type_name)),

    as_clause: ($) =>
      prec.right(
        2,
        seq(
          alias(token(ci("as")), $.keyword),
          optional(
            choice(alias($._type_after_as, $.type_name), alias(decl("IDENTITY"), $.keyword)),
          ),
        ),
      ),

    constraint_reference: ($) =>
      prec(
        2,
        seq(
          alias(token(ci("constraint")), $.keyword),
          choice(
            seq(
              optional(seq(name($, "namespace"), ".")),
              optional(seq(name($, "namespace"), ".")),
              name($, "relation"), ".", name($, "constraint_name"),
            ),
            name($, "constraint_name"),
          ),
        ),
      ),

    using_reference: ($) =>
      prec(
        2,
        seq(
          alias(token(ci("using")), $.keyword),
          optional(prec.dynamic(1, name($, "variable_name"))),
        ),
      ),

    references_clause: ($) =>
      prec(
        2,
        seq(
          alias(token(ci("references")), $.keyword),
          qualified($, "namespace", "relation"),
        ),
      ),

    routine_argument: ($) =>
      prec(
        2,
        seq(alias(token(/arg[0-9]+/), $.argument_name), $.type_name),
      ),

    returns_clause: ($) =>
      prec.right(
        2,
        seq(
          alias(token(ci("returns")), $.keyword),
          choice(
            seq(
              alias(decl("TABLE"), $.keyword),
              alias("(", $.operator),
              optional($.returns_table_columns),
              optional(alias(")", $.operator)),
            ),
            seq(
              optional(alias(decl("SETOF"), $.keyword)),
              optional($.type_name),
            ),
          ),
        ),
      ),

    returns_table_columns: ($) =>
      seq(
        $.returns_table_column,
        repeat(seq(alias(",", $.operator), $.returns_table_column)),
      ),

    returns_table_column: ($) =>
      prec.right(
        seq(
          choice(alias($._column_word, $.column), alias($.loose_name, $.column)),
          $.type_name,
          repeat($.type_word),
          optional(seq(alias(decl("NOT"), $.keyword), alias(decl("NULL"), $.keyword))),
        ),
      ),

    // `DOUBLE PRECISION`, `CHARACTER VARYING`, `... WITH TIME ZONE`: the words
    // that continue a type.
    type_word: () =>
      choice(
        ...typeWordTokens,
        token(
          seq(ci("with"), optional(ci("out")), /\s+/, ci("time"), /\s+/, ci("zone")),
        ),
      ),

    call: ($) =>
      prec(
        3,
        seq(
          choice(
            alias($.identifier, $.function),
            ...functionTokens.map((t) => alias(t, $.function)),
          ),
          alias($._call_paren, "("),
        ),
      ),

    _call_paren: () => token.immediate("("),

    _qualified_call_head: ($) =>
      seq(alias($.identifier, $.namespace), alias(".", $.operator)),

    _qualified_call: ($) =>
      prec.dynamic(
        3,
        seq(
          $._qualified_call_head,
          choice(
            alias($.identifier, $.function),
            ...functionTokens.map((t) => alias(t, $.function)),
          ),
          alias($._call_paren, "("),
        ),
      ),

    keyword: () => choice(...wordTokens.map(({ token }) => token), ...declarationTokens),

    operator: () => token(prec(0, /[^\s\p{L}\p{N}_'"]/u)),

    string: () =>
      token(
        choice(
          /[Ee]'(?:[^'\\]|\\.|'')*'/,
          /(?:[BbNnXx]|[Uu]&)?'(?:[^']|'')*'/,
          /\$\$(?:[^$]|\$[^$])*\$\$/,
        ),
      ),

    number: () => token(/\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/),

    parameter_name: () => token(/[:$][^\s]+/),

    // Any word: a name, or a keyword used as a name.
    _word: ($) => $._type_part,

    _type_part: ($) => typePart($),

    // A bare or a double-quoted name.
    identifier: () => /"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_$]*/u,

    // `public.mood`: a type is coloured whole, the dots included. Any word is
    // a type here, as in the TextMate grammar.
    type_name: ($) =>
      seq(
        $._type_part,
        repeat(prec.dynamic(1, seq(alias(".", "type_part"), $._type_part))),
      ),

    // A type after `AS` is not `IDENTITY`.
    _type_after_as: ($) =>
      seq(
        typePart($, "IDENTITY"),
        repeat(prec.dynamic(1, seq(alias(".", "type_part"), typePart($)))),
      ),

    comment: () =>
      token(choice(/--[^\r\n]*/, /\/\*(?:[^*]|\*[^/])*\*\//)),
  },
});
