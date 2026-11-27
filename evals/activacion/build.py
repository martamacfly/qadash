#!/usr/bin/env python3
"""Prepara la prueba de activación: catálogo de skills (nombre + description, como las ve Claude Code)
y las frases, sin la respuesta esperada.

Uso: python3 build.py [--batch N]  → escribe prompt-<n>.md (lotes de N frases, por defecto 10)
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
SKILLS = Path.home() / ".claude" / "skills"


def description(path):
    s = path.read_text()
    m = re.match(r"---\n(.*?)\n---", s, re.S)
    if not m:
        return ""
    fm = m.group(1)
    d = re.search(r"^description:\s*(?:>-?|\|)?\s*\n?(.*?)(?=^[\w-]+:|\Z)", fm, re.S | re.M)
    return " ".join(d.group(1).split()).strip("\"'") if d else ""


def catalog():
    rows = []
    for f in sorted(SKILLS.glob("*/SKILL.md")):
        if f.parent.name.startswith("."):
            continue
        rows.append(f"- {f.parent.name}: {description(f)}")
    return "\n".join(rows)


def main():
    n = int(sys.argv[sys.argv.index("--batch") + 1]) if "--batch" in sys.argv else 10
    frases = json.loads((HERE / "frases.json").read_text())["frases"]
    cat = catalog()
    for old in HERE.glob("prompt-*.md"):
        old.unlink()
    for i in range(0, len(frases), n):
        lote = frases[i:i + n]
        body = "\n".join(f"{f['id']}. {f['frase']}" for f in lote)
        (HERE / f"prompt-{i // n + 1}.md").write_text(f"""Eres el selector de skills de Claude Code. Para cada mensaje de la usuaria decides, por separado y solo con el catálogo de abajo (nombre y descripción de cada skill), qué skill invocarías antes de responder, o «ninguna» si ninguna encaja (se resolvería sin skill). No supongas nada que no esté en las descripciones. Juzga cada mensaje como si fuera el primero de una conversación nueva.

## Catálogo de skills

{cat}

## Mensajes

{body}

## Respuesta

Solo un bloque JSON, sin texto alrededor: {{"<id>": {{"skill": "<nombre o ninguna>", "duda": "<otra skill que también encajaría, o vacío>"}}, ...}}
""")
    print(f"{(len(frases) + n - 1) // n} lotes · {len(frases)} frases · catálogo de {cat.count(chr(10)) + 1} skills")


if __name__ == "__main__":
    main()
