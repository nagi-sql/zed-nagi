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

// `a`, `a.b`, `a.b.c`: the last name is `last`, the ones before a schema.
const qualified = ($, last) =>
  seq(repeat(seq(alias($._name, $.namespace), ".")), alias($._name, last));

const typeOf = ($, ...typeArguments) =>
  seq(
    qualified($, $.type_name),
    ...typeArguments,
    optional($.type_modifiers),
    optional(
      choice(
        alias(ci("PRECISION"), $.type_name),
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

  conflicts: ($) => [[$.mode, $.parameter], [$.type]],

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
      seq(
        choice(
          seq(optional(kw($, "AGGREGATE", "WINDOW")), kw($, "FUNCTION")),
          kw($, "PROCEDURE"),
        ),
        qualified($, $.function),
        optional($.type_parameters),
        $._signature,
      ),

    _operator_declaration: ($) =>
      seq(
        kw($, "OPERATOR"),
        repeat(seq(alias($._name, $.namespace), ".")),
        $.operator_name,
        optional($._signature),
      ),
    operator_name: () => token(/(-?[+*/<>=~!@#%^&|`?])+-?|-/),

    _signature: ($) =>
      seq($.parameters, repeat(choice($._returns, $._attribute))),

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
          seq(optional($.mode), alias($._name, $.parameter_name), $.type),
          // `out INTEGER` is a parameter named `out`.
          prec.dynamic(1, seq(alias($._mode_word, $.parameter_name), $.type)),
          // An operand of an operator has no name of its own.
          $.type,
        ),
        repeat($._option),
      ),
    mode: ($) => alias($._mode_word, $.keyword),
    _mode_word: () => choice(ci("OUT"), ci("INOUT"), ci("VARIADIC")),

    _option: ($) => choice($._not_null, $.default),
    _not_null: ($) => seq(kw($, "NOT"), kw($, "NULL")),
    default: ($) =>
      seq(
        kw($, "DEFAULT"),
        choice(
          kw($, "NULL"),
          $.string,
          seq(optional(alias(choice("-", "+"), $.operator)), $.number),
          seq(
            qualified($, $.function),
            optional(seq("(", optional(list($._value)), ")")),
          ),
        ),
      ),
    _value: ($) => choice($.string, $.number, alias($._name, $.function)),

    _returns: ($) =>
      seq(
        kw($, "RETURNS"),
        choice(
          seq(kw($, "TABLE"), $.result_columns),
          seq(
            optional(kw($, "SETOF")),
            $.type,
            optional(alias($._not_null_columns, $.result_columns)),
            optional($._not_null),
          ),
          seq(kw($, "NULL"), kw($, "ON"), kw($, "NULL"), kw($, "INPUT")),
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
          list(seq(alias($._name, $.parameter_name), optional($._not_null))),
        ),
        ")",
      ),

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
        ),
        seq(kw($, "SECURITY"), kw($, "DEFINER", "INVOKER")),
        seq(kw($, "CALLED"), kw($, "ON"), kw($, "NULL"), kw($, "INPUT")),
      ),

    _relation: ($) =>
      seq(
        kw($, "TABLE", "VIEW"),
        qualified($, $.relation),
        optional($.columns),
      ),
    columns: ($) => seq("(", optional(list($.column_definition)), ")"),
    column_definition: ($) =>
      seq(alias($._name, $.column), optional($.type), repeat($._option)),

    // `DECLARE TYPE set` is a type named `set`.
    _type_declaration: ($) =>
      seq(
        kw($, "TYPE"),
        choice(
          qualified($, $.type_name),
          alias(ci("SET"), $.type_name),
          seq(alias(ci("SET"), $.namespace), ".", qualified($, $.type_name)),
        ),
        optional(
          seq(kw($, "AS"), choice($.columns, seq(kw($, "ENUM"), $.labels))),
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
      seq(
        kw($, "DOMAIN"),
        qualified($, $.type_name),
        optional(seq(kw($, "AS"), $.type, repeat(choice($._option, $.check)))),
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
        optional(kw($, "EXPLICIT", "ASSIGNMENT", "IMPLICIT")),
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
        alias(/[-+*/<>=~!@#%^&|`?:]/, $.operator),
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
    type_arguments: ($) => seq("<", optional(list($.type)), ">"),
    type_modifiers: ($) =>
      seq(
        "(",
        $.number,
        repeat(seq(",", choice($.number, alias($._identifier, $.column)))),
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

    string: () => token(/'([^']|'')*'/),
    number: () => token(/\d+(\.\d+)?/),

    _name: ($) => choice($._identifier, $._quoted_identifier),
    _identifier: () =>
      /[A-Za-z_\u{80}-\u{10FFFF}][A-Za-z0-9_$\u{80}-\u{10FFFF}]*/u,
    _quoted_identifier: () => token(/"([^"]|"")*"/),
  },
});
