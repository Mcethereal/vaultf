import json
from graphify.detect import detect
from pathlib import Path
from graphify.paths import out_path
from graphify.watch import _read_build_excludes, _read_build_gitignore

result = detect(
    Path('D:/Vault_F'),
    extra_excludes=_read_build_excludes(out_path()),
    gitignore=_read_build_gitignore(out_path())
)
Path('graphify-out/.graphify_detect.json').write_text(
    json.dumps(result, ensure_ascii=False), encoding='utf-8'
)
print(f"Detected {result['total_files']} files")
code_files = result.get('files', {}).get('code', [])
doc_files  = result.get('files', {}).get('document', [])
print(f"  code: {len(code_files)}")
print(f"  docs: {len(doc_files)}")
