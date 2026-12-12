import json
from graphify.extract import collect_files, extract
from pathlib import Path

detect = json.loads(Path('graphify-out/.graphify_detect.json').read_text(encoding='utf-8'))
code_files = []
for f in detect.get('files', {}).get('code', []):
    p = Path(f)
    code_files.extend(collect_files(p) if p.is_dir() else [p])

if __name__ == '__main__':
    if code_files:
        result = extract(code_files, cache_root=Path('D:/Vault_F'), root=Path('D:/Vault_F'), parallel=False)
        Path('graphify-out/.graphify_ast.json').write_text(
            json.dumps(result, indent=2, ensure_ascii=False), encoding='utf-8'
        )
        print(f"AST: {len(result['nodes'])} nodes, {len(result['edges'])} edges")
    else:
        empty = {'nodes': [], 'edges': [], 'input_tokens': 0, 'output_tokens': 0}
        Path('graphify-out/.graphify_ast.json').write_text(json.dumps(empty), encoding='utf-8')
        print("No code files")
