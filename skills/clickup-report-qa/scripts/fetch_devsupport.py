#!/usr/bin/env python3
"""Lee los registros de soporte de Airtable en una ventana de fechas y los agrega.

Uso:
  fetch_devsupport.py --base <base> --table <tabla> --from 2026-09-23 --to 2026-10-07 --out devsupport.json

La base, la tabla, los nombres de campo y la variable del token salen del perfil de equipo
(`support.table` y `tools.table.tokenEnv`). Nunca imprime el token.
Salida: {"total", "bug", "not_bug", "by_tipo": {tipo: n}, "by_origen": {origen: {tipo: n}}, "records": [...]}
"""
import argparse
import json
import os
import sys
import urllib.parse
import urllib.request
from collections import Counter, defaultdict


# Un "BUG" es cualquier Tipo que empiece por "Issue" (Issue NO reciente, Issue reciente QA pass,
# Issue reciente sin QA). Todo lo demás (Limitación, No es un bug, Servicio externo, Consulta,
# Error humano, Petición) cuenta como NOT BUG.
def is_bug(tipo: str) -> bool:
    return tipo.lower().startswith("issue")


def fetch(a) -> list:
    token = os.environ.get(a.token_env)
    if not token:
        sys.exit(f"{a.token_env} no está definida en el entorno")
    formula = (
        f"AND(NOT(IS_BEFORE({{{a.date_field}}}, '{a.date_from}')), "
        f"NOT(IS_AFTER({{{a.date_field}}}, '{a.date_to}')))"
    )
    fields = (a.date_field, a.link_field, f"Name (from {a.type_field})", f"Name (from {a.origin_field})", a.title_field)
    records, offset = [], None
    while True:
        params = [("filterByFormula", formula), ("pageSize", "100")]
        for f in fields:
            params.append(("fields[]", f))
        if offset:
            params.append(("offset", offset))
        url = f"https://api.airtable.com/v0/{a.base}/{a.table}?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
        with urllib.request.urlopen(req) as resp:
            data = json.load(resp)
        records.extend(data.get("records", []))
        offset = data.get("offset")
        if not offset:
            return records


def aggregate(records: list, a) -> dict:
    by_tipo = Counter()
    by_origen = defaultdict(Counter)
    flat = []
    for r in records:
        f = r.get("fields", {})
        tipo = (f.get(f"Name (from {a.type_field})") or ["Sin tipo"])[0]
        origen = (f.get(f"Name (from {a.origin_field})") or ["Sin origen"])[0]
        by_tipo[tipo] += 1
        by_origen[origen][tipo] += 1
        flat.append({
            "fecha": f.get(a.date_field),
            "tipo": tipo,
            "origen": origen,
            "titulo": f.get(a.title_field),
            "link": f.get(a.link_field),
        })
    bug = sum(n for t, n in by_tipo.items() if is_bug(t))
    return {
        "total": len(records),
        "bug": bug,
        "not_bug": len(records) - bug,
        "by_tipo": dict(by_tipo.most_common()),
        "by_origen": {o: dict(c) for o, c in sorted(by_origen.items())},
        "records": sorted(flat, key=lambda x: x["fecha"] or ""),
    }


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True, help="support.table.base del perfil")
    ap.add_argument("--table", required=True, help="support.table.records del perfil")
    ap.add_argument("--token-env", default="AIRTABLE_PAT", help="tools.table.tokenEnv del perfil")
    ap.add_argument("--date-field", default="Fecha", help="support.table.fields.date")
    ap.add_argument("--link-field", default="Link a Slack", help="support.table.fields.link")
    ap.add_argument("--type-field", default="Tipo", help="support.table.fields.type")
    ap.add_argument("--origin-field", default="Origen", help="support.table.fields.origin")
    ap.add_argument("--title-field", default="Título", help="support.table.fields.title")
    ap.add_argument("--from", dest="date_from", required=True)
    ap.add_argument("--to", dest="date_to", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    result = aggregate(fetch(a), a)
    with open(a.out, "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, indent=2)
    print(f"dev-support {a.date_from}→{a.date_to}: {result['total']} registros "
          f"({result['bug']} bug / {result['not_bug']} not bug)")
