#!/bin/bash
# Comprueba que check_run.py para cada report.json roto (y deja pasar el bueno).
# Uso: bash run.sh   → sale con 1 si algún fixture no da lo esperado.
cd "$(dirname "$0")"
S=../../scripts/check_run.py; fail=0
while IFS=$'\t' read -r name exp msg; do
  tmp=$(mktemp -d); cp -R fixtures/$name/. "$tmp"/
  out=$(python3 "$S" "$tmp" 2>&1); code=$?; rm -rf "$tmp"
  if [[ $code -eq $exp && "$out" == *"$msg"* ]]; then echo "✓ $name"; else echo "✗ $name (salida $code, esperaba $exp y «$msg»)"; echo "$out" | sed 's/^/    /'; fail=1; fi
done < <(python3 -c "import json;[print(f\"{c['name']}\t{c['expectExit']}\t{c['expectMessage']}\") for c in json.load(open('cases.json'))]")
exit $fail
