#!/usr/bin/env python3
"""Comprobación determinista de una ejecución de qa-auto, antes de subir nada a TestRail.

Uso: python3 check_run.py <carpeta-del-log>

Lee plan.json (la lista cerrada que se escribió antes de ejecutar) y report.json, y comprueba:
  1. Cobertura: cada escenario del plan aparece en report.json con un estado final
     (passed / failed / retest / blocked / skipped). Ninguno "pending" ni ausente.
  2. Saltados, Retest y Blocked llevan motivo (detail o reason).
  3. Cada Pass tiene, en cada Then/And/But, lo observado (observed) y al menos una captura.
  4. Lo observado no es una copia del texto del step (patrón P1: valida el texto, no el producto).
  5. Cada Pass tiene la revisión independiente (verification) hecha.

Sale con código 1 si hay algo bloqueante y lo lista; con 0 si todo cuadra.
Escribe además check.json en la carpeta con el detalle, y la lista de Pass por revisar.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

FINAL = {"passed", "failed", "retest", "blocked", "skipped"}
ALIAS = {"pass": "passed", "fail": "failed", "ok": "passed"}
THEN_KW = {"then", "and", "but", "entonces", "y", "pero"}


def norm_status(v):
    v = str(v or "").strip().lower()
    return ALIAS.get(v, v)


def norm_text(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9 ]+", " ", s).split()


def similar(a, b):
    """Proporción de palabras de `a` (observed) que ya estaban en `b` (texto del step)."""
    wa, wb = norm_text(a), set(norm_text(b))
    if len(wa) < 3:
        return 0.0
    return sum(w in wb for w in wa) / len(wa)


def key(sc):
    tr = sc.get("testrail") or {}
    base = str(tr.get("caseId") or sc.get("caseId") or sc.get("scenario") or sc.get("name") or "").strip()
    combo = "@".join(x for x in (sc.get("browser"), sc.get("viewport")) if x)
    return f"{base}|{combo}" if combo else base


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    d = Path(sys.argv[1]).expanduser()
    report = json.loads((d / "report.json").read_text())
    scenarios = report.get("scenarios") or []
    plan_path = d / "plan.json"
    plan = json.loads(plan_path.read_text()) if plan_path.exists() else None

    problems, warnings, to_verify = [], [], []

    by_key = {}
    for sc in scenarios:
        by_key.setdefault(key(sc), []).append(sc)

    # 1. Cobertura contra la lista cerrada
    if plan is None:
        problems.append("Falta plan.json: no se puede comprobar que se ejecutó todo lo previsto.")
    else:
        for item in plan.get("scenarios", []):
            k = key(item)
            if k not in by_key:
                problems.append(f"Sin resultado: {item.get('scenario') or k}")
        planned = {key(i) for i in plan.get("scenarios", [])}
        for k in by_key:
            if k not in planned:
                warnings.append(f"En report.json pero no en el plan: {k}")

    for sc in scenarios:
        name = sc.get("scenario") or sc.get("name") or key(sc)
        st = norm_status(sc.get("status"))
        if st not in FINAL:
            problems.append(f"Estado no final ({sc.get('status')!r}): {name}")
            continue
        # 2. Motivo en lo que no es Pass/Fail
        if st in {"retest", "blocked", "skipped"} and not (sc.get("detail") or sc.get("reason")):
            problems.append(f"{st} sin motivo: {name}")
        if st != "passed":
            continue
        # 3-4. Evidencia de cada Then
        thens = [s for s in sc.get("steps") or [] if str(s.get("keyword", "")).strip().lower() in THEN_KW]
        has_shot = bool(sc.get("screenshots")) or any(s.get("screenshot") for s in sc.get("steps") or [])
        if not has_shot:
            problems.append(f"Pass sin ninguna captura: {name}")
        shots = [s.get("screenshot") for s in sc.get("steps") or [] if s.get("screenshot")]
        shots += [x.get("file") if isinstance(x, dict) else x for x in sc.get("screenshots") or []]
        for p in filter(None, shots):
            if not (Path(p) if Path(p).is_absolute() else d / p).exists():
                problems.append(f"Captura que no existe en disco: {name} → {p}")
        for s in thens:
            obs = s.get("observed")
            if not obs:
                problems.append(f"Pass con un Then sin «observed»: {name} → {s.get('text', '')[:80]}")
            elif similar(obs, s.get("text", "")) >= 0.8:
                warnings.append(f"«observed» casi igual al step (¿se validó el texto y no el producto?): {name} → {obs[:80]}")
        # 5. Revisión independiente
        v = sc.get("verification") or {}
        if not v.get("verdict"):
            to_verify.append(name)

    if to_verify:
        problems.append(f"{len(to_verify)} Pass sin revisión independiente (verification).")

    out = {"problems": problems, "warnings": warnings, "toVerify": to_verify,
           "counts": {"scenarios": len(scenarios), "planned": len((plan or {}).get("scenarios", []))}}
    (d / "check.json").write_text(json.dumps(out, ensure_ascii=False, indent=2))

    print(f"Escenarios en report: {len(scenarios)} · en plan: {out['counts']['planned']}")
    for p in problems:
        print("✗", p)
    for w in warnings[:8]:
        print("!", w)
    if len(warnings) > 8:
        print(f"! … y {len(warnings) - 8} avisos más en check.json")
    if not problems:
        print("✓ Todo cuadra: se puede subir a TestRail y generar el informe.")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
