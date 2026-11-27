#!/usr/bin/env python3
"""Valida los hallazgos de una sesión exploratoria (qa-exploratorio) (findings.json) y, si se pasa, el registro de cobertura.

Uso: python3 check_findings.py <carpeta-del-informe> [<registro-de-cobertura.json>]

findings.json:
{"feature": "...", "date": "YYYY-MM-DD", "findings": [{
   "id": "HALLAZGO-001", "title": "...", "verdict": "confirmado|pendiente|descartado",
   "severity": "critical|high|medium|low",          # solo en confirmado
   "category": "visual|funcional|ux|contenido|rendimiento|consola|accesibilidad",
   "personas": ["novata"], "profile": "alumno-iphone-se",   # profile opcional
   "url": "...", "steps": [{"text": "...", "screenshot": "screenshots/h-001-1.png"}],
   "result": "qué pasa", "expected": "qué debería pasar",
   "missingFact": "el dato exacto que falta",       # solo en pendiente
   "reason": "por qué se descarta",                  # solo en descartado
   "verification": {"verdict": "se sostiene|falta dato|no se sostiene", "reason": "..."}}]}

Sale con 1 y lista los problemas si algo no cuadra.
"""
import json
import sys
from pathlib import Path

VERDICTS = {"confirmado", "pendiente", "descartado"}
SEV = {"critical", "high", "medium", "low"}
CAT = {"visual", "funcional", "ux", "contenido", "rendimiento", "consola", "accesibilidad"}
UNIT_STATUS = {"cubierto", "parcial", "sin probar"}


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    d = Path(sys.argv[1]).expanduser()
    data = json.loads((d / "findings.json").read_text())
    problems, seen = [], set()
    counts = {v: 0 for v in VERDICTS}
    for f in data.get("findings", []):
        fid = f.get("id") or "?"
        if fid in seen:
            problems.append(f"{fid}: id repetido")
        seen.add(fid)
        v = f.get("verdict")
        if v not in VERDICTS:
            problems.append(f"{fid}: veredicto «{v}» no válido")
            continue
        counts[v] += 1
        if not f.get("title"):
            problems.append(f"{fid}: sin título")
        if v == "confirmado":
            if f.get("severity") not in SEV:
                problems.append(f"{fid}: confirmado sin severidad válida")
            if f.get("category") not in CAT:
                problems.append(f"{fid}: categoría «{f.get('category')}» no válida")
            steps = f.get("steps") or []
            if len(steps) < 2:
                problems.append(f"{fid}: confirmado con menos de 2 pasos de repro")
            if not any(s.get("screenshot") for s in steps):
                problems.append(f"{fid}: confirmado sin ninguna captura")
            if not (f.get("result") and f.get("expected")):
                problems.append(f"{fid}: falta resultado actual o esperado")
            if not f.get("personas"):
                problems.append(f"{fid}: sin persona")
            ver = (f.get("verification") or {}).get("verdict")
            if ver != "se sostiene":
                problems.append(f"{fid}: confirmado sin verificación independiente que lo sostenga (verification: {ver})")
        elif v == "pendiente":
            if not f.get("missingFact"):
                problems.append(f"{fid}: pendiente sin el dato exacto que falta (missingFact)")
            if f.get("severity"):
                problems.append(f"{fid}: un pendiente no lleva severidad")
        elif v == "descartado" and not f.get("reason"):
            problems.append(f"{fid}: descartado sin motivo")
        for s in f.get("steps") or []:
            p = s.get("screenshot")
            if p and not ((Path(p) if Path(p).is_absolute() else d / p).exists()):
                problems.append(f"{fid}: la captura {p} no existe")

    if len(sys.argv) > 2:
        lp = Path(sys.argv[2]).expanduser()
        if not lp.exists():
            problems.append(f"No existe el registro de cobertura {lp}")
        else:
            led = json.loads(lp.read_text())
            if not led.get("units"):
                problems.append("Registro de cobertura sin unidades")
            ids = set()
            for u in led.get("units", []):
                uid = u.get("id") or "?"
                if uid in ids:
                    problems.append(f"Unidad repetida en el registro: {uid}")
                ids.add(uid)
                if u.get("status") not in UNIT_STATUS:
                    problems.append(f"Unidad {uid}: estado «{u.get('status')}» no válido")
                if u.get("status") in ("cubierto", "parcial") and not u.get("covered"):
                    problems.append(f"Unidad {uid}: marcada {u.get('status')} sin decir cuándo ni con quién")
            run_date = data.get("date")
            if run_date and not any(r.get("date") == run_date for r in led.get("runs", [])):
                problems.append(f"El registro no tiene la sesión del {run_date}")

    print(f"Hallazgos: {counts['confirmado']} confirmados · {counts['pendiente']} pendientes · {counts['descartado']} descartados")
    for p in problems:
        print("✗", p)
    if not problems:
        print("✓ Todo cuadra")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
