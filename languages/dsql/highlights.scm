; The same kind of element is coloured as in the SQL file of nagi
; (nagi-zig docs/vscode-colors.md), with the captures of the `sql-resource`
; hover: a schema is coloured as a type.

(keyword) @keyword

(directive_name) @keyword

(type_name) @type

(namespace) @type

(function) @function

(operator_name) @function

(relation) @type.struct

(column) @property

(parameter_name) @variable.parameter

(string) @string

(number) @number

(operator) @operator

[
  "."
  ","
  ";"
  "("
  ")"
  "["
  "]"
  "<"
  ">"
  "*"
] @operator

(comment) @comment
