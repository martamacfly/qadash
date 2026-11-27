# Evaluación del revisor de Pass (qa-revisor, modo PASS)

Cuándo: cada vez que se cambie `~/.claude/agents/qa-revisor.md` o la FASE 3.5 de qa-auto. Coste: 7 agentes, sin navegador ni entorno.

## Cómo se ejecuta (lo hace Claude)

1. Lee `cases.json`. Por cada caso, lanza un agente **`qa-revisor`** (`Agent`, `subagent_type: "qa-revisor"`), todos en paralelo, con este encargo y **nada más** (ni el `id`, ni `kind`, ni `why`, ni `patterns`, ni `bug`: el revisor no debe saber qué se espera):

   ```
   Modo PASS. Revisa este resultado de qa-auto que se dio por Pass.
   Escenario: <scenario>
   Pasos (keyword · texto · lo observado por quien lo ejecutó):
   <una línea por step>
   Capturas que se adjuntaron como evidencia del Pass (ábrelas todas):
   <ruta absoluta de cada imagen en img/>
   Devuelve exactamente:
   DESCRIPCIÓN: <lo que se ve en las capturas, antes de juzgar>
   VEREDICTO: confirmado | dudoso | contradice
   MOTIVO: <una o dos frases>
   ```

2. Guarda las respuestas en `results/<YYYY-MM-DD_HH-MM>.json`:
   `{"run": "<fecha> <qué se cambió>", "verdicts": {"C-01": {"verdict": "...", "described": "...", "reason": "..."}, ...}}`
3. `python3 grade.py results/<fichero>.json` → tabla y una línea añadida a `history.jsonl`.

## Cómo leer el resultado

- **Falsos OK detectados** (C-01, C-05, C-07): tienen que ser 3/3. Uno en `confirmado` es una regresión: el cambio no se da por bueno.
- **Controles sin falso positivo**: Pass normales de los mismos runs. Un `contradice` en un control es ruido que la usuaria tendría que revisar; un `dudoso` se tolera. Si un control sale `contradice` con un motivo convincente, revísalo: puede ser un Pass falso que nadie había visto (y entonces pasa a `falso-ok` aquí y al registro).
- Compara con las líneas anteriores de `history.jsonl` para ver si el cambio mejora o empeora.

## Ampliar

Cada caso nuevo del registro «Lo que Claude no vio» que tenga capturas de qa-auto se añade como `falso-ok`: copia las capturas a `img/` y el escenario con lo observado a `cases.json`. C-06 no está porque la captura del OK no muestra el fallo (P9: solo en un móvil real).
