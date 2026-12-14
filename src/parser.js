

class Expr {
	type;
	fields;
	constructor(type, fields) { this.type = type; this.fields = fields; }

	toString() {
		function indent(s) {
			return s.split('\n').map(x => '  ' + x).join('\n');
		}
		return `${this.type}[\n${indent(Object.keys(this.fields).map(f => `${f}=${String(this.fields[f])}`).join('\n'))}\n]`;
	}
}

const failure = new Expr("failure", {});

class Parser {
	code;
	index;

	constructor(code) {
		this.code = code;
	}

	parse() {
		// parses highest level (final level: parse program)
		return this.generalBinaryExpression();
	}

	error(...args) {
		console.error(args.join(' '));
	}

	eatRegex(regex, mandatory = false, eat = true) {
		if (regex.toString()[1] != '^') this.error("inedible regex");

		const groups = this.code.match(regex);
		if (groups === null) {
			if (mandatory)
				this.error("expected", regex, "but got", this.code.slice(0, 20));
			return "";
		}

		const match = groups[0];

		if (eat) this.code = this.code.slice(match.length);
		return match;
	}

	eatString(string) {
		this.w();
		return this.eatRegex(new RegExp("^" + string));
	}

	eatKeyword(string) {
		this.w();
		return this.eatRegex(new RegExp("^" + string + "\\b"));
	}

	w() { // skip whitespace and comments
		this.eatRegex(/^(\s*((\/\/|#)[^\n]+)?)+/, false);
	}

	lookAhead(exprCaller) { // returns function value but undoes its effect on string
		let backup = this.code;
		const found = exprCaller();
		this.code = backup;
		return found;
	}

	parseAll(...expressions) {
		let res = [];
		for (let expression of expressions) {
			if (expression.bind(this) == failure) return failure;
			res.push(expression);
		}
		return res;
	}

	parseAny(...expressions) {
		// fix case when there is partial eat then failure, before using
		for (let expression of expressions) {
			let eat = () => expression.bind(this)();
			let res;
			if ((res = this.lookAhead(eat)) != failure) return eat();
		}
		return failure;
	}

	static regexes = {
		number: /^\d+\b/,
		generalBinaryOperator: /^(\*\*|[+\-*\/%]|(==|>=|<=|>|<|!=)|(and|or)\b)/,
		generalUnaryOperator: /^(\+|\-|\*|not\b)/,
		string: /^('|").*?(?<!\\)\1/,
		openBracket: /^[\[\(\{]/,
		comma: /^,/,
		identifier: /^[a-zA-Z_][a-zA-Z_0-9]*\b/,
		returnFamilyKeyword: /^(return|break|continue|pass|)\b/,
	};

	number() {
		this.w();
		let number = this.eatRegex(Parser.regexes.number);
		return number ? new Expr('number', { value: number }) : failure;
	}


	simpleRegex(name) {
		this.w();
		let item = this.eatRegex(Parser.regexes[name]);
		return item ? new Expr(name, { value: item }) : failure;
	}

	string() {
		return this.simpleRegex('string');
	}

	elementary() {
		if (this.lookAhead(() => this.simpleRegex('openBracket')) != failure)
			return this.generalBracketedExpression();
		return this.parseAny(this.number, this.string, this.identifier);
	}

	primary() {
		return this.suffixChain(this.elementary());
	}

	generalUnaryExpression() {
		let op = this.simpleRegex('generalUnaryOperator');
		let operand = this.primary();
		return op == failure ? operand : (operand == failure ? failure : new Expr('unary', { op, operand }));
	}

	generalBinaryExpression() {
		let lhs = this.generalUnaryExpression();
		if (lhs == failure) return failure;

		let op;
		while ((op = this.simpleRegex('generalBinaryOperator')) != failure) {
			let rhs = this.generalUnaryExpression();
			if (rhs == failure) return failure;
			lhs = new Expr('binary', { lhs, op, rhs });
		}
		return lhs;
	}

	commaSeparated(expressionHandler) {
		let lhs = expressionHandler();
		if (lhs == failure) return failure;

		let op;
		while ((op = this.simpleRegex('comma')) != failure) {
			let rhs = expressionHandler();
			if (rhs == failure) return failure;
			lhs = new Expr('commaSeperated', { lhs, op, rhs });
		}
		return lhs;
	}

	ternaryExpression() {
		if (!this.eatKeyword("if")) return this.generalBinaryExpression();
		const condition = this.expression();
		if (!this.eatKeyword("then")) return failure;
		const thenExp = this.expression();
		if (!this.eatKeyword("else")) return failure;
		const elseExp = this.expression();
		return new Expr('ternaryIf', { condition, thenExp, elseExp })
	}

	generalBracketedExpression() {
		// bracketed expression, list or tuple or set
		const openBracket = this.simpleRegex("openBracket");
		let body = this.commaSeparated(() => this.ternaryExpression());
		if (body == failure) body = new Expr("blank", {});
		if (openBracket == failure) return body.type == 'blank' ? failure : body;

		const required = openBracket.fields.value == '(' ? '\\)' : openBracket.fields.value == '[' ? '\\]' : '\\}';
		const closeBracket = this.eatString(required);
		if (openBracket) {
			if (closeBracket == '') return failure;
		}
		return this.suffixChain(new Expr("bracketed", { openBracket, body, closeBracket }));
	}

	expression() {
		return this.generalBracketedExpression();
	}

	identifier() {
		const ident = this.simpleRegex('identifier');
		if (ident == failure) return failure;

		return ident;
	}

	suffixChain(expression) {
		// chain of suffixes e.g. object.attr1.attr2[index:index].fn()(4, 5)[0]
		if (expression == failure) return failure;

		if (this.eatString("\\(")) {
			// functioncall
			let args = this.expression();
			if (args == failure) args = new Expr('blank', {});
			if (!this.eatString("\\)")) return failure;
			return this.suffixChain(new Expr("functioncall", { function: expression, args }));
		} else if (this.eatString("\\.")) {
			// dot/member access
			let attribute = this.identifier();
			if (attribute == failure) return failure;
			return this.suffixChain(new Expr("dot", { object: expression, attribute }));
		} else if (this.eatString("\\[")) {
			// index/slice
			let slice = this.expression(); // TODO colon seperated, actual slicing
			if (slice == failure || !this.eatString("\\]")) return failure;
			return this.suffixChain(new Expr("index", { object: expression, index: slice }));
		}
		return expression;
	}

	type() {
		// datatype
		let type = this.identifier();
		if (type == failure) return failure;
		if (this.eatString("\\[")) {
			let args = this.commaSeparated(() => this.type());

			if (!this.eatString("\\]")) return failure;
			return new Expr('type', { type, args });
		}
		return new Expr('type', { type });
	}

	variableDeclaration() {
		let type = this.type();
		if (type == failure) return failure;
		let name = this.identifier();
		if (name == failure) return failure;

		if (this.eatString("=")) {
			let value = this.expression();
			if (value == failure) return failure;
			return new Expr('declaration', { type, name, value });
		}

		return new Expr('declaration', { type, name });
	}

	assignment() {
		let lhs = this.generalBracketedExpression(); // intense corner-cutting
		if (lhs == failure || !this.eatString("=")) return failure;

		let rhs = this.expression();
		if (rhs == failure) return failure;

		return new Expr('assignment', { lhs, rhs });
	}

	block() {
		let singleLine = false;
		if (!(this.eatString("\\{") || (singleLine = !!this.eatString(",")))) return failure;
		if (singleLine) {
			let statement = this.statement();
			return statement == failure ? failure : new Expr('statements', { statements: [statement] })
		}
		let statements = this.statements();
		return this.eatString("\\}") ? statements : failure;
	}

	functionDefinition() {
		// returntype
		let returnType = this.type();
		if (returnType == failure) return failure;
		let name = this.identifier();
		if (name == failure || !this.eatString("\\(")) return failure;

		// parameters
		let params = this.commaSeparated(() => this.variableDeclaration());
		if (params == failure) params = new Expr("blank", {});

		if (!this.eatString("\\)")) return failure;

		// body
		let body = this.block();
		if (body == failure) return failure;

		return new Expr('functionDefinition', { returnType, name, params, body });
	}

	returnFamilyStatement() {
		let keyword = this.simpleRegex("returnFamilyKeyword");
		if (keyword == failure) return failure;
		if (keyword.fields.value != "return") return new Expr("simpleStatement", { value: keyword.fields.value });

		let value = this.expression();
		return value == failure ? new Expr("simpleStatement", { value: keyword.fields.value }) : new Expr("returnStatement", { value });
	}

	forLoop() {
		if (!this.eatKeyword("for")) return failure;
		let isBracketed = this.eatString("\\(");

		let type = this.type();
		if (type == failure) return failure;

		let name = this.generalBracketedExpression(); // should be an lvalue
		if (name == failure) return failure;

		if (!this.eatString(":")) return failure;
		let iterator = this.expression();
		if (isBracketed && !this.eatString("\\)")) return failure;

		const body = this.block();
		return new Expr('forLoop', { name, type, iterator, body });
	}

	ifLadder() {
		if (!this.eatKeyword("if")) return failure;
		let ifCondition = this.expression();
		if (ifCondition == failure) return failure;
		let ifBody = this.block();
		if (ifBody == failure) return failure;

		let elseIfs = [];
		while (this.eatKeyword("else if")) {
			let elseIfCondition = this.expression();
			if (elseIfCondition == failure) return failure;
			let elseIfBody = this.block();
			if (elseIfBody == failure) return failure;
			elseIfs.push([elseIfCondition, elseIfBody]);
		}
		let elseBody;
		if (this.eatKeyword("else")) {
			elseBody = this.block();
			if (elseBody == failure) return failure;
		}

		return new Expr('ifLadder', { ifCondition, ifBody, elseIfs, elseBody })
	}

	classDefinition() {
		if (!this.eatKeyword("class")) return failure;
		const name = this.identifier();
		if (name == failure) return failure;
		
		// class body
		if (!this.eatString("\\{")) return failure;
		let statements = [];
		let statement;
		while ((statement = this.parseAny(
			this.functionDefinition,
			this.variableDeclaration
		)) != failure) {
			this.eatString(";");
			statements.push(statement);
		}
		return this.eatString("\\}") ? new Expr('class', { name, statements }) : failure;
	}

	statement() {
		const statement = this.parseAny(
			this.forLoop,
			this.ifLadder,
			this.classDefinition,
			this.returnFamilyStatement,
			this.functionDefinition,
			this.variableDeclaration,
			this.assignment,
			this.expression,
		);
		this.eatString(";");
		return statement;
	}

	statements() {
		let statements = [];
		while (true) {
			let statement = this.statement();
			if (statement == failure) break;
			statements.push(statement);
		}
		return new Expr('statements', { statements });
	}

}

export { Parser };