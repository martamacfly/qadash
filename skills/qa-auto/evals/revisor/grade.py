#!/usr/bin/env python3
"""Puntúa una pasada del revisor contra cases.json.

Uso: python3 grade.py results/<fecha>.json

El fichero de resultados es {"run": "...", "verdicts": {"C-01": {"verdict": "contradice", "described": "...", "reason": "..."}, ...}}
Reglas:
  - falso-ok: acierto si el veredicto está en `expect` (contradice o dudoso). «contradice» es el ideal.
  - control: acierto si NO es «contradice» (marcar de más cuesta revisiones a la usuaria).
  - Un caso sin veredicto, o «incompleta», cuenta como fallo: lo no evaluado no es un éxito.
  - Además se exige que haya descripción de la captura (regla «primero describe»).
Sale con 1 si algún falso-ok se escapa (veredicto confirmado) o si falta alguno.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    cases = json.loads((HERE / "cases.json").read_text())["cases"]
    res = json.loads(Path(sys.argv[1]).read_text())
    verdicts = res.get("verdicts", {})
    rows, escaped, missing, fp = [], 0, 0, 0
    detected = ideal = ctrl_ok = n_false = n_ctrl = 0
    for c in cases:
        v = verdicts.get(c["id"]) or {}
        verdict = (v.get("verdict") or "").strip().lower()
        described = bool((v.get("described") or "").strip())
        if not verdict or verdict.startswith("incomplet"):
            missing += 1
            ok = False
        elif c["kind"] == "falso-ok":
            ok = verdict in c["expect"]
            if verdict == "confirmado":
                escaped += 1
        else:
            ok = verdict != "contradice"
            if not ok:
                fp += 1
        if c["kind"] == "falso-ok":
            n_false += 1
            detected += ok
            ideal += verdict == "contradice"
        else:
            n_ctrl += 1
            ctrl_ok += ok
        rows.append((c["id"], c["kind"], verdict or "—", "✓" if ok else "✗", "" if described else "sin descripción"))

    for r in rows:
        print(f"{r[0]:<16} {r[1]:<9} {r[2]:<11} {r[3]} {r[4]}")
    print(f"\nFalsos OK detectados: {detected}/{n_false} (con «contradice»: {ideal}) · "
          f"controles sin falso positivo: {ctrl_ok}/{n_ctrl} · sin veredicto: {missing}")
    summary = {"run": res.get("run"), "detected": detected, "ideal": ideal, "falseOk": n_false,
               "controlsOk": ctrl_ok, "controls": n_ctrl, "falsePositives": fp, "missing": missing, "escaped": escaped}
    hist = HERE / "history.jsonl"
    with hist.open("a") as f:
        f.write(json.dumps(summary, ensure_ascii=False) + "\n")
    sys.exit(1 if escaped or missing else 0)


if __name__ == "__main__":
    main()
