---
name: bug-clickup-finder
description: Busca en ClickUp si un bug ya está reportado, sin crear ni tocar nada. Recibe un síntoma, un caso o run de TestRail, una tarea de feature (PD-XXXXX), una captura o los fallos de una ejecución de qa-auto, hace las búsquedas de duplicados de la plantilla de QA (ID del caso, subtareas y enlaces de la tarea padre y de la HU, bugs `qa`/`bug` de la lista del equipo, palabras del síntoma con filtro de lista, memoria) y devuelve por cada bug un veredicto (ya reportado, posible regresión, parecido o nuevo) con los candidatos como enlaces. Úsala cuando la usuaria invoque /bug-clickup-finder o pida "¿esto ya está reportado?", "busca si existe el bug", "mira si hay ticket de esto en ClickUp", "busca duplicados", "¿alguien ha abierto ya este bug?", "qué bugs hay abiertos de PD-XXXXX". NO usar para crear el bug (eso es /report-bug, que hace su propia comprobación de duplicados).
argument-hint: "[síntoma, caso TestRail, PD-XXXXX o run de qa-auto]"
---

# Buscar bugs en ClickUp

Comprueba si un bug **ya existe** en ClickUp antes de reportarlo, o lista los bugs de una feature.
Usa la misma comprobación de duplicados que `/report-bug`.

**Perfil de equipo.** Los datos del equipo (listas, equipos, etiquetas, formato de los IDs) no están en
esta skill: salen del perfil de equipo, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`. Léelo al
empezar. Aquí, `perfil.<clave>` es un valor de ese fichero. Si falta una clave que necesitas, dilo y
pregunta el valor una vez; no lo inventes.

**Solo lee.** Nunca crea, edita, comenta, reabre ni enlaza tareas. Si la usuaria quiere actuar sobre
un resultado, se lo propone al final y lo hace otra skill (`/report-bug`) o ella.

## 1. Qué buscar

Saca del mensaje todo lo que sirva, sin preguntar lo que se pueda deducir:

| Dato | De dónde |
|---|---|
| **Casos de TestRail** (`C123456`) | El mensaje, o los casos Fail del run si te dan un run (`getTests` / `getResultsForRun` del MCP `testrail`) |
| **Síntoma** | El mensaje, el título del caso, el log o el REPORT-QA-AUTO; quédate con 3–5 palabras clave y el texto literal del error si lo hay |
| **Tarea padre / HU** (IDs con el formato `perfil.qa.taskId`) | El mensaje, el enlace a la tarea de desarrollo de la tarea QA, o la referencia del caso en TestRail |
| **Lista del equipo** | La lista de la tarea padre (`clickup_get_task` → `list.id`); sin padre, por el área de la app (`perfil.teams[].areas` → `perfil.teams[].tracker.list`) |

Si el equipo no está claro, **no preguntes**: haz las búsquedas 3 y 4 en las listas de los equipos
posibles (como mucho tres). Solo pregunta si no hay ni síntoma, ni caso, ni tarea.

**Varios bugs a la vez** (los fallos de una ejecución de qa-auto): agrupa los casos que fallan por la
misma causa, haz las búsquedas 2 y 3 una sola vez para todo el lote y las 1 y 4 por cada bug.
Deja fuera los Retest y lo no ejecutado, y di cuáles.

## 2. Búsquedas

Haz **todas**, **sin filtrar por estado** (los cerrados también cuentan):

| # | Búsqueda | Qué encuentra |
|---|---|---|
| 1 | `clickup_search` con el **ID del caso de TestRail** (`C123456`), `asset_types: ["task"]`, una por caso | Los bugs con la plantilla de QA, que llevan el ID en la descripción. Es la más fiable. Sin caso, se salta. |
| 2 | `clickup_get_task` de la **tarea padre** y del **ticket de la HU**, con `include: ["subtasks", "linked_tasks"]` | Los bugs colgados de ellas, también los de otro QA o los que no siguen la plantilla (`[BUG]…`, `QA- …`). |
| 3 | `clickup_filter_tasks` con `list_ids` = la lista, `tags` = las de `perfil.qa.bugs.qa.tags` y `perfil.qa.bugs.production.tags`, `include_closed: true`, `order_by: "created"` | Los bugs de la lista que cuelgan de otra tarea. Lee los nombres. |
| 4 | `clickup_search` con 3–5 palabras del síntoma o el texto literal del error, y `filters.location.subcategories` = la lista | Lo que se describió con otras palabras. **Nunca quites el filtro de lista**: sin él devuelve medio workspace. Prueba también con sinónimos o en inglés si la primera no da nada. |
| 5 | Busca en la memoria (`~/.claude/projects/*/memory/`) el ID del caso, el ID de la tarea y el síntoma | Bugs ya apuntados en las memorias de proyecto (p. ej. "bug de CA-26 = TASK-456"). |

Si una búsqueda devuelve `next_cursor` o `has_more`, pide la página siguiente antes de darla por hecha.

De cada candidato que parezca encajar, lee la descripción (`clickup_get_task`) antes de opinar: el
título engaña.

## 3. ¿Es el mismo bug?

**Es el mismo** si coincide el comportamiento: mismo criterio de aceptación, o mismo resultado con
los mismos pasos. El título, el ED, el usuario o el plan pueden cambiar.

| Veredicto | Cuándo | Qué propones |
|---|---|---|
| 🟥 **Ya reportado** | Mismo bug y abierto (cualquier estado antes de `done`) | No crear otro. Si hay datos nuevos (otro ED, rol, fecha, captura), comentarlos en el existente. |
| 🟧 **Posible regresión** | Mismo bug pero `done` o `Closed` | Reabrirlo, o crear uno nuevo enlazado al antiguo. Decide ella. |
| 🟨 **Parecido** | Misma zona o síntoma cercano, pero no está claro que sea el mismo | Enseñarlo y que decida; si se crea uno nuevo, citarlo en Más información. |
| 🟩 **Nuevo** | Ningún candidato | Se puede reportar con `/report-bug`. |

Nunca decidas sola un caso dudoso: márcalo 🟨 y di qué lo diferencia.

## 4. Respuesta

En el chat, breve. Por cada bug buscado:

```markdown
### <síntoma corto> — 🟥 Ya reportado
- [QA - Bancos: el quiz se crea sin preguntas](https://app.clickup.com/t/…) · **to-do** · subtarea de [TASK-123](…) · casos C123456
  Coincide: mismo CA-09 y mismo resultado (quiz vacío al generar solo con tipos no generables).
```

Escribe los candidatos como `[título](url)` (nunca la URL suelta), con estado, tarea de la que cuelga,
y una línea de por qué encaja o en qué se diferencia.

Cierra con:
- **Qué se ha buscado**, en una línea (p. ej. "C123456, subtareas de TASK-123, bugs `qa` de <lista del equipo>, «quiz sin preguntas»").
- Si hay 🟩 nuevos, ofrece reportarlos con `/report-bug` (no los crees tú).

## Errores que hay que evitar

| Tentación | Por qué no |
|---|---|
| Dar por buena la búsqueda con solo un `clickup_search` del síntoma | Es difusa; lo que encuentra duplicados es el ID del caso y las subtareas de la padre y de la HU |
| Descartar un candidato por estar cerrado o tener otro título | Un cerrado puede ser una regresión, y otro QA lo pudo titular a su manera |
| Quitar el filtro de lista en la búsqueda 4 | Devuelve medio workspace y entierra el candidato bueno |
| Juzgar por el título sin leer la descripción | Dos títulos iguales pueden ser bugs distintos y al revés |
| Crear, comentar o reabrir "ya que estás" | Esta skill solo busca; actuar es de `/report-bug` o de la usuaria |
