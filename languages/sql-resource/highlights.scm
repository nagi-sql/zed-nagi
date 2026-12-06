; The same kind of element is coloured as in the SQL file of nagi
; (nagi-zig docs/vscode-colors.md): a table or a view is a struct, a column a
; property, an index or a constraint a variable.

(keyword) @keyword

(type_name) @type

(type_word) @type

(function) @function

(namespace) @namespace

(relation) @type.struct

(column) @property

(variable_name) @variable

; A name nothing declared: a column in an expression.
(identifier) @property

(string) @string

(number) @number

(operator) @operator

"." @operator

"(" @operator

(comment) @comment
