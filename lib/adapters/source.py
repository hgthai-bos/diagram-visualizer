"""Parse supplied text only. No modules from the analyzed program are imported."""
import ast
import json
import sys

result = {}
for path, text in json.loads(sys.stdin.buffer.read()).items():
    tree = ast.parse(text, filename=path)
    records = result[path] = []
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and node.module:
            records.append(["import", node.module, node.lineno])
        if isinstance(node, ast.Import):
            records.extend(["import", item.name, node.lineno] for item in node.names)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            records.append(["def", node.name, node.lineno])
            for call in ast.walk(node):
                if isinstance(call, ast.Call) and isinstance(call.func, (ast.Name, ast.Attribute)):
                    records.append(["call", ast.unparse(call.func), call.lineno, node.name])
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name):
            records.append(["call", node.value.func.id, node.lineno, ""])
        if isinstance(node, ast.If) and isinstance(node.test, ast.Compare) and isinstance(node.test.left, ast.Name) and node.test.left.id == "__name__":
            for call in ast.walk(node):
                if isinstance(call, ast.Call) and isinstance(call.func, ast.Name):
                    records.append(["call", call.func.id, call.lineno, ""])
sys.stdout.buffer.write(json.dumps(result).encode())
