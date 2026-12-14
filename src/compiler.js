
export class Compiler {
	ast;
	state = {};
	INDENT = '\t';
	constructor(ast) {
		this.ast = ast;
	}

	compile() {
		this.code = this.subcompile(this.ast);
	}

	static directCompileValue = new Set([
		"number",
		"string",
		"identifier",
		"comma",
		"generalBinaryOperator",
		"generalUnaryOperator",
		"openBracket",
		"simpleStatement",
	]);
	subcompile(node) {
		if (typeof(node) == 'string') return node;

		if (Compiler.directCompileValue.has(node.type)) {
			return node.fields.value;
		}
		let subcompiler = this[node.type];
		if (!subcompiler) throw new Error("Subcompiler not implemented for tree node of type "+node.type);
		return subcompiler.bind(this, node.fields)();
	}

	blank() {return ""}
	failure() {return "???"}

	// Helper functions
	join(...arr) { return arr.map(item => this.subcompile(item)).join("") }
	joinWith(delim, ...arr) { return arr.map(item => this.subcompile(item)).join(delim) }
	indent(str) {
		return this.subcompile(str).split("\n").map(line => this.INDENT + line).join("\n");
	}

	// sub-compilers

	binary({lhs, rhs, op}) {
		return `${this.subcompile(lhs)} ${this.subcompile(op)} ${this.subcompile(rhs)}`;
	}
	
	commaSeperated({lhs, rhs, op}) {
		return `${this.subcompile(lhs)}${this.subcompile(op)} ${this.subcompile(rhs)}`;
	}

	unary({op, operand}) {
		return `${this.subcompile(op)}${this.subcompile(operand)}`
	}

	bracketed({openBracket, body, closeBracket}) {
		return `${this.subcompile(openBracket)}${this.subcompile(body)}${closeBracket}`;
	}

	functioncall(fields) {
		return this.join(fields.function, "(", fields.args, ")");
	}

	index({object, index}) {
		return this.join(object, "[", index, "]");
	}

	dot({object, attribute}) {
		return this.join(object, ".", attribute);
	}

	type({type, args}) {
		return args ? this.join(type, '[', args, ']') : this.join(type);
	}

	declaration({type, name, value}) {
		return value ? this.join(name, ': ', type, ' = ', value) : this.join(name, ': ', type);
	}

	assignment({lhs, rhs}) {
		return this.join(lhs, " = ", rhs);
	}

	statements({statements}) {
		return this.joinWith('\n', ...statements);
	}

	functionDefinition({returnType, name, params, body}) {
		return this.join("def ", name, "(", params, ") -> ", returnType, ":\n", this.indent(body));
	}

	returnStatement({value}) {return this.join("return ", value)}

	forLoop({name, type, iterator, body}) {
		return this.join(name , ": ", type, "\nfor ", name, " in ", iterator, ":\n", this.indent(body));
	}

	ifLadder({ifCondition, ifBody, elseIfs, elseBody}) {
		let result = this.join("if ", ifCondition, ":\n", this.indent(ifBody));
		for (const [elseIfCondition, elseIfBody] of elseIfs) {
			result += this.join("\nelif ", elseIfCondition, ":\n", this.indent(elseIfBody));
		}
		if (elseBody)
			result += this.join("\nelse:\n", this.indent(elseBody));
		return result;
	}

	class({name, statements}) {
		return this.join("class ", name, ":\n", this.indent(this.joinWith("\n", ...statements)));
	}

	ternaryIf({condition, thenExp, elseExp}) {
		return this.join(thenExp, " if ", condition, " else ", elseExp);
	}
}