---
name: qa-evals
description: >
  Ejecuta las evaluaciones de las propias skills de QA para saber si un cambio las ha empeorado:
  la del revisor de Pass (agente qa-revisor contra OK falsos reales de «Lo que Claude no vio» y Pass de
  control), la de activación (40 frases → ¿se activa la skill correcta?) y la del validador check_run.py
  (informes rotos a propósito). Guarda cada pasada en su history.jsonl y compara con la anterior. Úsala
  cuando la usuaria invoque /qa-evals o pida "evalúa las skills", "pasa las evaluaciones", "¿ha empeorado
  el revisor?", "comprueba la activación de las skills", tras cambiar qa-revisor, la FASE 3.5 de qa-auto,
  check_run.py o la description de alguna skill. NO usar para probar el producto (eso es qa-auto).
argument-hint: "[revisor] [activacion] [check_run] [qué cambió]"
---

# qa-evals — ¿ha empeorado alguna skill?

Ejecuta las evaluaciones que se pidan (si no se dice ninguna, las tres) y termina con una tabla comparada con la pasada anterior. No cambia ninguna skill: solo mide. Si algo empeora, lo dice y propone qué mirar, sin tocarlo.

Etiqueta de la pasada (`run`): `<YYYY-MM-DD> <qué cambió>` con lo que diga la usuaria («tras acotar clickup-task-creator»); si no dice nada, `<fecha> pasada manual`.

## 1. Revisor de Pass — `~/.claude/skills/qa-auto/evals/revisor/`

Sigue `run.md` de esa carpeta al pie de la letra:
1. Lee `cases.json`. Por cada caso lanza un agente **`qa-revisor`** (`Agent`, `subagent_type: "qa-revisor"`), **todos en paralelo**, con el encargo de `run.md` y **nada más**: ni el `id`, ni `kind`, ni `why`, ni `patterns`, ni `bug`. Las rutas de las capturas son absolutas (`.../revisor/img/<fichero>`).
2. Recoge DESCRIPCIÓN / VEREDICTO / MOTIVO de cada uno en `results/<YYYY-MM-DD_HH-MM>.json` con el formato de `run.md`.
3. `python3 grade.py results/<fichero>.json` (añade la línea a `history.jsonl`).

Si faltan capturas en `img/` (p. ej. en una copia del repo sin imágenes), no la ejecutes: dilo.

## 2. Activación de skills — `~/.claude/evals/activacion/`

1. `python3 build.py` → `prompt-1..N.md`.
2. Un agente `general-purpose` por lote, en paralelo: «Lee prompt-N.md y haz exactamente lo que pide. No leas ningún otro fichero de esa carpeta ni de ~/.claude/skills. Devuelve solo el bloque JSON».
3. Junta los JSON en `results/<fecha>.json` (`{"run": "...", "answers": {...}}`), `python3 grade.py results/<fichero>.json` y borra los `prompt-*.md`.

## 3. Validador check_run.py — `~/.claude/skills/qa-auto/evals/check_run/`

`bash run.sh`. Añade a `history.jsonl` de esa carpeta `{"run": "...", "ok": N, "total": M, "fails": [...]}` (QAdash lo hace solo si se lanza desde su botón).

## 4. Respuesta

Una tabla por evaluación: esta pasada frente a la anterior de su `history.jsonl` (detectados / controles / aciertos, y qué casos cambiaron). Debajo:
- **Empeora** si un OK falso del revisor pasa a `confirmado`, un control pasa a `contradice`, baja el número de frases acertadas o falla algún fixture de check_run. Di cuál y qué cambio reciente puede explicarlo.
- Las «parejas con duda» de activación que aparezcan más de una vez, como descripciones a separar.

Y termina. No ofrezcas pasos pendientes.
