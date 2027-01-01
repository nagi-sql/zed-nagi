/// A tree-sitter grammar for the declaration files (`.dsql`) of nagi SQL.
///
/// It is for colours, not for checking: the language server reports the errors.
/// It mirrors editors/vscode/syntaxes/dsql.tmLanguage.json of nagi-zig: the same
/// element gets the same kind of node, so the colours of a `.dsql` file agree
/// with a SQL file. docs/vscode-colors.md of nagi-zig is the table of elements.

const ci = (word) =>
  new RegExp(
    word
      .split("")
      .map((c) => `[${c.toLowerCase()}${c.toUpperCase()}]`)
      .join(""),
  );

const kw = ($, ...words) =>
  words.length === 1
    ? alias(ci(words[0]), $.keyword)
    : choice(...words.map((word) => alias(ci(word), $.keyword)));

// Unlike most lists, one in a file being written ends with a comma.
const list = (item) => seq(item, repeat(seq(",", item)), optional(","));

// The names of a declaration, whose first one may be a project of BigQuery
// written without quotes (`bigquery-public-data.samples.t`).
const declared = ($, last) =>
  seq(
    optional(seq(alias($._dashed_name, $.namespace), ".")),
    qualified($, last),
  );

// `a`, `a.b`, `a.b.c`: the last name is `last`, the ones before a schema.
const qualified = ($, last) =>
  seq(repeat(seq(alias($._name, $.namespace), ".")), alias($._name, last));

const typeOf = ($, ...typeArguments) =>
  seq(
    // `RAW` and `ARRAY` are further words of a type too (`LONG RAW`,
    // `INTEGER ARRAY`), but `x RAW` is a parameter and its type.
    choice(
      seq(
        choice(
          alias($._name, $.type_name),
          seq(
            repeat1(seq(alias($._name_or_word, $.namespace), ".")),
            alias($._name_or_word, $.type_name),
          ),
          prec.dynamic(1, alias(ci("RAW"), $.type_name)),
        ),
        ...typeArguments,
        optional($.type_modifiers),
      ),
      seq(
        prec.dynamic(1, alias(ci("ARRAY"), $.type_name)),
        ...typeArguments,
        optional(alias($._array_modifiers, $.type_modifiers)),
      ),
    ),
    // The further words of a type: `DOUBLE PRECISION`, `INT UNSIGNED`, and
    // `ANY TYPE` of BigQuery.
    repeat(
      choice(
        ...[
          "PRECISION",
          "UNSIGNED",
          "SIGNED",
          "ZEROFILL",
          "RAW",
          "TYPE",
          "ARRAY",
        ].map((word) => alias(ci(word), $.type_name)),
        seq(alias(ci("VARYING"), $.type_name), optional($.type_modifiers)),
        $._time_zone,
      ),
    ),
    repeat(seq("[", optional($.number), "]")),
  );

module.exports = grammar({
  name: "dsql",

  word: ($) => $._identifier,

  // A declaration without `;` ends at the next `DECLARE`.
  reserved: { global: () => [ci("DECLARE")] },

  extras: ($) => [/\s/, $.comment],

  conflicts: ($) => [
    [$.mode, $.parameter],
    [$.type],
    [$._name_or_word, $.type],
    [$._name_or_word, $._operand_type],
  ],

  rules: {
    source_file: ($) => repeat(choice($.directive, $.declaration, $._stray)),

    // `@` and a name, then the rest of the line.
    directive: ($) => seq($.directive_name, optional($.directive_value)),
    directive_name: () => /@[A-Za-z_][A-Za-z0-9_]*/,
    directive_value: () => token.immediate(/[ \t]+[^\s][^\r\n]*/),

    // The tags of a doc comment (`-- @doc`) are comments too.
    comment: () => token(/--[^\r\n]*/),

    declaration: ($) =>
      prec.right(
        seq(
          kw($, "DECLARE"),
          choice(
            $._routine,
            $._operator_declaration,
            $._relation,
            $._type_declaration,
            $._type_set,
            $._domain,
            $._cast,
            $._unknown,
          ),
          optional(";"),
        ),
      ),

    _routine: ($) =>
      prec.right(
        seq(
          choice(
            seq(
              choice(
                seq(
                  optional(kw($, "SECURE")),
                  choice(
                    seq(
                      kw($, "AGGREGATE"),
                      optional(choice(kw($, "FUNCTION"), kw($, "MACRO"))),
                    ),
                    seq(optional(kw($, "WINDOW")), kw($, "FUNCTION")),
                    kw($, "PROCEDURE"),
                    kw($, "PROC"),
                    kw($, "MACRO"),
                  ),
                ),
                seq(kw($, "TABLE"), kw($, "FUNCTION")),
              ),
              declared($, $.function),
            ),
            // An aggregate of PostgreSQL that is named `macro`, or is in a
            // schema of that name.
            seq(
              kw($, "AGGREGATE"),
              choice(
                alias(ci("MACRO"), $.function),
                seq(
                  alias(ci("MACRO"), $.namespace),
                  ".",
                  qualified($, $.function),
                ),
              ),
            ),
          ),
          optional($.type_parameters),
          optional($._signature),
        ),
      ),

    _operator_declaration: ($) =>
      seq(
        kw($, "OPERATOR"),
        repeat(seq(alias($._name, $.namespace), ".")),
        $.operator_name,
        optional($._signature),
      ),
    operator_name: () => token(/(-?[+*/<>=~!@#%^&|`?])+-?|-/),

    // A function of MySQL and one of Oracle without parameters have no `(...)`,
    // and a procedure of SQL Server has its parameters without them.
    _signature: ($) =>
      choice(
        seq(
          choice(
            seq(optional(kw($, "ARGUMENTS")), $.parameters),
            alias($._bare_parameters, $.parameters),
          ),
          repeat($._tail),
        ),
        repeat1($._tail),
      ),
    _tail: ($) => choice($._returns, $._attribute),
    _bare_parameters: ($) =>
      prec.right(
        seq(
          alias($._argument, $.parameter),
          repeat(seq(",", alias($._argument, $.parameter))),
        ),
      ),
    _argument: ($) =>
      prec.right(
        seq(
          alias($._variable, $.parameter_name),
          optional(kw($, "AS")),
          $.type,
          repeat(choice($._option, kw($, "OUTPUT", "OUT", "READONLY"))),
        ),
      ),

    type_parameters: ($) => seq("<", list($.type_parameter), ">"),
    type_parameter: ($) =>
      seq(
        alias($._name, $.type_name),
        optional(seq(kw($, "AS"), qualified($, $.type_name))),
      ),

    parameters: ($) => seq("(", optional(choice("*", list($.parameter))), ")"),
    parameter: ($) =>
      seq(
        choice(
          seq(
            optional($.mode),
            alias($._name_or_word, $.parameter_name),
            optional($._mode_after_name),
            $._parameter_type,
          ),
          seq(optional($.mode), $._argument),
          // `out INTEGER` is a parameter named `out`.
          prec.dynamic(1, seq(alias(ci("OUT"), $.parameter_name), $.type)),
          prec.dynamic(
            1,
            seq(
              alias($._name_or_word, $.parameter_name),
              alias($._untyped_default, $.default),
            ),
          ),
          // `INTEGER` and `IN INTEGER` have no name.
          seq(optional($.mode), $._parameter_type),
          seq(kw($, "LEFTARG", "RIGHTARG"), alias("=", $.operator), $.type),
          // A parameter may have the name of an operand.
          seq(
            alias(choice(ci("LEFTARG"), ci("RIGHTARG")), $.parameter_name),
            $.type,
          ),
        ),
        repeat($._option),
      ),
    // The columns of an argument: `t TABLE<a INT64>`.
    _parameter_type: ($) =>
      choice($.type, seq(kw($, "TABLE"), $._angle_columns)),
    mode: ($) => kw($, "OUT", "INOUT", "VARIADIC", "IN"),
    // Oracle writes `a IN OUT NUMBER`, and Snowflake `a OUTPUT NUMBER`.
    _mode_after_name: ($) =>
      choice(
        kw($, "OUT", "INPUT", "OUTPUT"),
        seq(kw($, "IN"), optional(kw($, "OUT"))),
      ),

    _option: ($) => choice(kw($, "NOT", "NULL", "AGGREGATE"), $.default),
    default: ($) =>
      prec.right(
        seq(
          choice(kw($, "DEFAULT"), alias("=", $.operator), $._assign),
          repeat1($._default_value),
        ),
      ),
    _assign: ($) => alias(choice(":=", "=>"), $.operator),
    // The default of a parameter of a macro, which needs no type: `b := 1`.
    _untyped_default: ($) =>
      prec.right(seq($._assign, repeat1($._default_value))),
    _default_value: ($) =>
      prec.right(
        choice(
          kw($, "NULL"),
          $.string,
          $.number,
          alias($._operator, $.operator),
          seq(qualified($, $.function), optional($.arguments)),
          $.arguments,
          // A list: `[1, 2]`.
          seq("[", repeat(choice($._default_value, ",")), "]"),
          // A struct of DuckDB: `{'a': 1}`.
          seq("{", repeat(choice($._default_value, ",")), "}"),
        ),
      ),
    arguments: ($) => seq("(", repeat(choice($._default_value, ",")), ")"),

    _returns: ($) =>
      prec.right(
        seq(
          kw($, "RETURNS", "RETURN"),
          choice(
            seq(
              optional(alias($._variable, $.parameter_name)),
              kw($, "TABLE"),
              optional(choice($.result_columns, $._angle_columns)),
            ),
            // `VARIANT` and `ROW` are types where no column list follows.
            seq(kw($, "ROW"), $.result_columns),
            seq(
              optional(kw($, "SETOF")),
              $.type,
              optional(alias($._not_null_columns, $.result_columns)),
            ),
            kw($, "NULL"),
          ),
        ),
      ),
    result_columns: ($) =>
      seq(
        "(",
        optional(
          list(
            seq(
              alias($._name, $.parameter_name),
              optional($.type),
              repeat($._option),
            ),
          ),
        ),
        ")",
      ),
    // `RETURNS SETOF gis.dump_t (path NOT NULL)`: the columns have no type.
    _not_null_columns: ($) =>
      seq(
        "(",
        optional(
          list(
            seq(
              alias($._name, $.parameter_name),
              // `path NOT NULL` is not a column of the type `NOT`.
              optional(prec.dynamic(3, seq(kw($, "NOT"), kw($, "NULL")))),
            ),
          ),
        ),
        ")",
      ),

    // `RETURNS TABLE<a INT64>` of BigQuery.
    _angle_columns: ($) => seq("<", optional(list($.column_definition)), ">"),

    // The words of the options after a routine, not their order.
    _attribute: ($) =>
      choice(
        kw(
          $,
          "STRICT",
          "IMMUTABLE",
          "STABLE",
          "VOLATILE",
          "SECURE",
          "MEMOIZABLE",
          "EXTERNAL",
          "SECURITY",
          "DEFINER",
          "INVOKER",
          "CALLED",
          "ON",
          "NOT",
          "NULL",
          "INPUT",
          "LEAKPROOF",
          "PARALLEL",
          "SAFE",
          "UNSAFE",
          "RESTRICTED",
          "WINDOW",
          "AGGREGATE",
          "DETERMINISTIC",
          "PIPELINED",
          "PARALLEL_ENABLE",
          "RESULT_CACHE",
          "AUTHID",
          "CURRENT_USER",
          "READS",
          "MODIFIES",
          "CONTAINS",
          "NO",
          "SQL",
          "DATA",
          "ACTION",
          "EXECUTE",
          "EXEC",
          "AS",
          "CALLER",
          "OWNER",
          "SELF",
          "WITH",
          "SCHEMABINDING",
          "ENCRYPTION",
          "RECOMPILE",
          "NATIVE_COMPILATION",
        ),
        seq(kw($, "INLINE"), alias("=", $.operator), kw($, "ON", "OFF")),
        ",",
      ),

    _relation: ($) =>
      seq(kw($, "TABLE", "VIEW"), declared($, $.relation), optional($.columns)),
    columns: ($) => seq("(", optional(list($.column_definition)), ")"),
    column_definition: ($) =>
      seq(alias($._name, $.column), optional($.type), repeat($._option)),

    // `DECLARE TYPE set` is a type named `set`.
    _type_declaration: ($) =>
      prec.right(
        seq(
          optional(kw($, "DISTINCT")),
          kw($, "TYPE"),
          choice(
            declared($, $.type_name),
            alias(ci("SET"), $.type_name),
            seq(alias(ci("SET"), $.namespace), ".", qualified($, $.type_name)),
          ),
          optional(seq(kw($, "AS", "IS", "FROM"), $._type_body)),
          repeat($._type_rule),
        ),
      ),
    _type_body: ($) =>
      choice(
        $.columns,
        seq(kw($, "ENUM"), $.labels),
        seq(kw($, "OBJECT"), optional($.columns)),
        seq(kw($, "TABLE"), $.columns),
        seq(
          choice(
            kw($, "TABLE"),
            seq(
              choice(kw($, "VARRAY"), seq(kw($, "VARYING"), kw($, "ARRAY"))),
              $.type_modifiers,
            ),
          ),
          kw($, "OF"),
          $.type,
        ),
        $.type,
      ),
    _type_rule: ($) =>
      choice(
        $._option,
        $.check,
        seq(kw($, "CONSTRAINT"), alias($._name, $.type_name)),
        seq(
          kw($, "WITH"),
          kw($, "STRONG", "WEAK"),
          kw($, "TYPE"),
          kw($, "RULES"),
        ),
      ),
    labels: ($) => seq("(", optional(list($.string)), ")"),

    _type_set: ($) =>
      prec.right(
        1,
        seq(
          kw($, "TYPE"),
          kw($, "SET"),
          qualified($, $.type_name),
          optional(seq(kw($, "AS"), $.type_union)),
        ),
      ),
    type_union: ($) =>
      seq("(", $.type, repeat(seq(alias("|", $.operator), $.type)), ")"),

    _domain: ($) =>
      prec.right(
        seq(
          kw($, "DOMAIN"),
          qualified($, $.type_name),
          optional(seq(optional(kw($, "AS")), $.type, repeat($._type_rule))),
        ),
      ),
    check: ($) => seq(kw($, "CHECK"), $.expression),

    _cast: ($) =>
      seq(
        kw($, "CAST"),
        "(",
        $.type,
        kw($, "AS"),
        $.type,
        ")",
        optional(seq(optional(kw($, "AS")), kw($, "ASSIGNMENT", "IMPLICIT"))),
      ),

    // A kind nagi does not know has no colours.
    _unknown: ($) => prec.right(seq($._identifier, repeat($._stray_part))),

    // The words, not what they mean, in the expression of a CHECK.
    expression: ($) => seq("(", repeat($._term), ")"),
    _term: ($) =>
      choice(
        $.expression,
        $.string,
        $.number,
        $.cast_type,
        kw(
          $,
          "AND",
          "OR",
          "NOT",
          "IS",
          "NULL",
          "IN",
          "LIKE",
          "BETWEEN",
          "TRUE",
          "FALSE",
          "DISTINCT",
          "FROM",
        ),
        prec(1, seq(alias($._name, $.function), $.expression)),
        alias($._name, $.column),
        alias($._operator, $.operator),
        ".",
        ",",
        "[",
        "]",
      ),
    cast_type: ($) =>
      prec.right(
        1,
        seq(alias("::", $.operator), optional(alias($._operand_type, $.type))),
      ),

    type: ($) => typeOf($, optional($.type_arguments)),
    // The `<` after `VALUE::numeric` compares.
    _operand_type: ($) => prec.right(seq(typeOf($), repeat($._interval_field))),
    // `VALUE::interval day to second`.
    _interval_field: ($) =>
      alias(
        choice(
          ...["YEAR", "MONTH", "DAY", "HOUR", "MINUTE", "SECOND", "TO"].map(ci),
        ),
        $.type_name,
      ),
    _time_zone: ($) =>
      seq(
        alias(choice(ci("WITH"), ci("WITHOUT")), $.type_name),
        optional(alias(ci("LOCAL"), $.type_name)),
        alias(ci("TIME"), $.type_name),
        alias(ci("ZONE"), $.type_name),
      ),
    type_arguments: ($) =>
      seq("<", optional(list(choice($._element, $._field))), ">"),
    // `ARRAY<INT64 NOT NULL>` is not a field of the type `NOT`.
    _element: ($) =>
      seq($.type, optional(prec.dynamic(2, seq(kw($, "NOT"), kw($, "NULL"))))),
    _field: ($) =>
      seq(
        alias($._name_or_word, $.column),
        $.type,
        repeat(kw($, "NOT", "NULL")),
      ),
    // `(10, 2)`, `(100 CHAR)`, `('a', 'b')`, and the types of a composed one:
    // `STRUCT(a INTEGER)`, `Nullable(Float64)`.
    // `ARRAY(NUMBER NOT NULL)` of Snowflake is a type, not a type and its
    // columns as in `RETURNS SETOF t (path NOT NULL)`.
    _array_modifiers: ($) => prec.dynamic(3, seq("(", list($._element), ")")),
    type_modifiers: ($) =>
      seq(
        "(",
        list(
          choice(
            seq(
              optional(alias("-", $.operator)),
              $.number,
              optional(alias($._identifier, $.type_name)),
            ),
            // `Enum8('a' = 1)` of ClickHouse.
            seq($.string, optional(seq(alias("=", $.operator), $.number))),
            "*",
            $._element,
            $._field,
          ),
        ),
        ")",
      ),

    // What is outside every declaration.
    _stray: ($) => choice($._stray_part, ";"),
    _stray_part: ($) =>
      choice(
        alias($._identifier, "stray"),
        alias($._quoted_identifier, "stray"),
        alias($.number, "stray"),
        $.string,
        alias(token(prec(-1, /[^\s;'"]/)), "stray"),
      ),

    _operator: () => /[-+*/<>=~!@#%^&|`?:]/,
    string: () => token(/'([^']|'')*'/),
    number: () => token(/\d+(\.\d+)?|\.\d+/),

    _name: ($) => choice($._identifier, $._quoted_identifier),
    // Where a type may come too, its words are still names: `f(array ARRAY)`.
    _name_or_word: ($) =>
      choice($._name, prec.dynamic(1, choice(ci("RAW"), ci("ARRAY")))),
    _identifier: () =>
      /[A-Za-z_\u{80}-\u{10FFFF}][A-Za-z0-9_$\u{80}-\u{10FFFF}]*/u,
    // `"a"`, and the quotes of the other dialects: `` `a` `` and `[a]`.
    _quoted_identifier: () =>
      token(choice(/"([^"]|"")*"/, /`[^`\r\n]*`/, /\[[^\]\d\s][^\]\r\n]*\]/)),
    // A parameter of SQL Server; the `@` belongs to the name.
    // It wins over a directive, which is not expected in the same place.
    _variable: () =>
      token(
        prec(1, /@[A-Za-z_\u{80}-\u{10FFFF}][A-Za-z0-9_$#\u{80}-\u{10FFFF}]*/u),
      ),
    _dashed_name: () => /[A-Za-z_][A-Za-z0-9_]*(-[A-Za-z0-9_]+)+/,
  },
});
