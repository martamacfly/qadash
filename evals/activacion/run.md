# Prueba de activación de skills

Comprueba que, con las descripciones actuales, cada frase activaría la skill correcta. Repetir cuando se cree una skill o se cambie una `description` (sobre todo las que se solapan: qa / qa-code / qa-regresion / qa-drift / qa-analitico, report-bug / bug-clickup-finder / fix-bug, create-task-qa / clickup-task-creator / new-task).

1. `python3 build.py` → `prompt-1..4.md` (catálogo de todas las skills de `~/.claude/skills` + 10 frases cada uno, sin la respuesta).
2. Un agente `general-purpose` por lote, en paralelo: «Lee prompt-N.md y haz exactamente lo que pide. No leas ningún otro fichero de esa carpeta ni de ~/.claude/skills. Devuelve solo el JSON».
3. Junta los JSON en `results/<fecha>.json` → `{"run": "...", "answers": {...}}` y `python3 grade.py results/<fecha>.json`.

Lee también las «parejas con duda»: aunque acierte, una pareja que aparece mucho necesita descripciones más separadas. Cada frase nueva real que active mal una skill se añade a `frases.json`.

Limitación: simula la elección leyendo solo nombre + descripción (lo mismo que ve Claude Code), no una sesión real; las skills de plugins no están en el catálogo.
