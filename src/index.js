import { Parser } from './parser.js';
import { Compiler } from './compiler.js';

const code = `
None fizz_buzz(int n) { # void function
	for int i : range(1, n + 1) {
		str message = "";
		if i % 3 == 0 {
			message = message + "Fizz";
		}
		if i % 5 == 0 {
			message = message + "Buzz";
		}
		print(message or i);
	}
}
fizz_buzz(15)
# no need to seperate statements with semicolons or newlines!
int a int b a = 3 b = 2 print(a + b)
`;

let p = new Parser(code);
let ast = p.statements();
let c = new Compiler(ast);

// console.log(ast.toString())

c.compile();
console.log(c.code)
