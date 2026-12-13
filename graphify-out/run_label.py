import json
from pathlib import Path
from graphify.build import build_from_json
from graphify.cluster import score_all
from graphify.analyze import god_nodes, surprising_connections, suggest_questions
from graphify.report import generate
from graphify.export import to_json

extraction = json.loads(Path('graphify-out/.graphify_extract.json').read_text(encoding='utf-8'))
detection  = json.loads(Path('graphify-out/.graphify_detect.json').read_text(encoding='utf-8'))
analysis   = json.loads(Path('graphify-out/.graphify_analysis.json').read_text(encoding='utf-8'))

G           = build_from_json(extraction, root=str(Path.cwd()), directed=False)
communities = {int(k): v for k, v in analysis['communities'].items()}
cohesion    = {int(k): v for k, v in analysis['cohesion'].items()}
tokens      = {'input': 0, 'output': 0}

labels = {
    0:  "UI Core & Shared Types",
    1:  "Auth, Audit & Agent Keys",
    2:  "Package Config & Dependencies",
    3:  "API Response Types & Shared Interfaces",
    4:  "Express Server & Middleware",
    5:  "CI Pipeline & GitHub Actions",
    6:  "Crypto & Key Derivation",
    7:  "Session Management",
    8:  "MCP Server & Tools",
    9:  "Database Schema & Migrations",
    10: "Profile & Secret CRUD",
    11: "UI Credentials & Connectors",
    12: "UI Agents & Settings",
    13: "UI Audit Log & Docs",
    14: "API Routes",
    15: "Test Suites",
    16: "Build & TypeScript Config",
}

questions = suggest_questions(G, communities, labels)
report    = generate(G, communities, cohesion, labels, analysis['gods'], analysis['surprises'],
                     detection, tokens, str(Path.cwd()), suggested_questions=questions)
Path('graphify-out/GRAPH_REPORT.md').write_text(report, encoding='utf-8')
Path('graphify-out/.graphify_labels.json').write_text(
    json.dumps({str(k): v for k, v in labels.items()}, ensure_ascii=False), encoding='utf-8'
)
to_json(G, communities, 'graphify-out/graph.json', community_labels=labels)
print("Report updated with community labels")
print("Questions generated:", len(questions))
