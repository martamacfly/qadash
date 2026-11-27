#!/usr/bin/env python3
"""Puntúa una pasada de activación.

Uso: python3 grade.py results/<fecha>.json   (JSON con {"run": "...", "answers": {"1": {"skill": "...", "duda": "..."}, ...}})
Acierto si la skill elegida es la esperada o está en `alt`. Los «duda» se listan: son las parejas
cuyas descripciones habría que separar mejor. Añade el resumen a history.jsonl.
"""
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    frases = json.loads((HERE / "frases.json").read_text())["frases"]
    res = json.loads(Path(sys.argv[1]).read_text())
    ans = res.get("answers", {})
    ok, fails, dudas = 0, [], Counter()
    by_group = Counter(), Counter()
    for f in frases:
        a = ans.get(str(f["id"])) or {}
        got = (a.get("skill") or "—").strip()
        good = got == f["skill"] or got in f.get("alt", [])
        ok += good
        by_group[0][f["grupo"]] += 1
        by_group[1][f["grupo"]] += good
        if not good:
            fails.append((f["id"], f["frase"], f["skill"], got))
        d = (a.get("duda") or "").strip()
        if d and d not in ("ninguna", got):
            dudas[tuple(sorted((got, d)))] += 1
    print(f"Aciertos: {ok}/{len(frases)}")
    for g in by_group[0]:
        print(f"  {g:<16} {by_group[1][g]}/{by_group[0][g]}")
    if fails:
        print("\nFallos (esperada → elegida):")
        for i, fr, exp, got in fails:
            print(f"  {i:>2}. {exp} → {got} · «{fr}»")
    if dudas:
        print("\nParejas con duda (descripciones a separar):")
        for (a, b), n in dudas.most_common():
            print(f"  {a} / {b}: {n}")
    with (HERE / "history.jsonl").open("a") as fh:
        fh.write(json.dumps({"run": res.get("run"), "ok": ok, "total": len(frases),
                             "fails": [x[0] for x in fails]}, ensure_ascii=False) + "\n")
    sys.exit(0 if not fails else 1)


if __name__ == "__main__":
    main()
