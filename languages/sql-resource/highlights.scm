; The same kind of element is coloured as in the SQL file of nagi
; (nagi-zig docs/vscode-colors.md). Zed themes have no `namespace` and no
; `variable` colour that looks like VS Code's, so a database or a schema is
; coloured as a type (VS Code colours both alike). An index is a `relation`
; (VS Code colours it as a struct), a constraint an `@enum` (VS Code's
; `enumMember`) and the name of an argument or a placeholder a
; `@variable.parameter` (VS Code's `parameter`). The name of a PL/pgSQL variable
; is a `variable_name` (a property) and a label a `namespace` (a type), as in
; the SQL file.

(keyword) @keyword

(type_name) @type

(type_word) @type

(function) @function

(namespace) @type

(relation) @type.struct

(column) @property

(variable_name) @property

(constraint_name) @enum

(argument_name) @variable.parameter

; A name nothing declared: a column in an expression.
(identifier) @property

(string) @string

(number) @number

(operator) @operator

"." @operator

"(" @operator

(comment) @comment
