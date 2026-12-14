# zython &mdash; An alternate syntax for Python [WIP]

A transpiler for an alternate syntax for Python, featuring
- curly braces instead of indented blocks
- mandatory type declarations
- C-style `for` loops
- semicolons (optional but recommended)

... and more.

---
```py
None fizz_buzz(int n) { # void function
	for int i : range(1, n + 1) {
		str message = "";
		if i % 3 == 0 {
			message += "Fizz";
		}
		if i % 5 == 0 {
			message += "Buzz";
		}
		print(message or i);
	}
}
fizz_buzz(15)
# no need to seperate statements with semicolons or newlines!
int a int b a = 3 b = 2 print(a + b)
```

---
[To-Do List](./todo.md)
