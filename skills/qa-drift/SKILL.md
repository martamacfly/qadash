---
name: qa-drift
description: >
  Comprueba si los casos de una sección de TestRail siguen cuadrando con la realidad: la spec/HU,
  las decisiones posteriores (comentarios, subtareas, diseños de ClickUp) y el código actual de
  origin/master. Clasifica cada caso en vigente, desfasado (qué decía → qué es ahora, con la fuente),
  obsoleto (la funcionalidad ya no existe o salió del alcance) o no verificable; actualiza los
  desfasados en TestRail sin preguntar, no borra nada y deja un informe con todo. Lo contrario de
  qa-regresion (que busca lo que falta): esta busca lo que sobra o se quedó viejo. Úsala cuando la
  usuaria invoque /qa-drift o pida "¿siguen valiendo los casos de X?", "revisa si los casos están
  desactualizados", "han cambiado los corner cases, actualiza los casos", "qué casos sobran",
  "casos obsoletos de la sección…", "comprueba los casos contra el código / la spec". NO usar para
  crear casos nuevos (qa / qa-code / qa-regresion) ni para ejecutarlos (qa-auto).
argument-hint: "[ID de sección de TestRail] [PD-XXXXX opcional]"
---

# qa-drift — ¿siguen valiendo los casos?

Los casos se escriben un día y la feature sigue cambiando: un comentario de producto cambia un corner case, un PR quita una opción, un diseño nuevo mueve un botón. Los casos viejos dan Fail falsos en qa-auto o, peor, prueban algo que ya no existe. Esta skill compara cada caso con las fuentes actuales e informa **solo de lo que diverge**.

## 1. Entrada

- **ID de sección de TestRail**: obligatorio. Si no viene en la invocación ni en el mensaje, pregúntalo (única pregunta). Nunca lo adivines con `getSections`.
- Todo lo demás se deduce, sin preguntar:
  - **Proyecto y casos**: `mcp__testrail__getSection(sectionId)` → proyecto/suite; `getCases` de la sección **y sus subsecciones** (paginando de 100 en 100). De cada caso: id, título, `custom_testrail_bdd_scenario`, `custom_clickup_url`, refs, fecha de actualización.
  - **Tarea de ClickUp**: la del mensaje, o la de `custom_clickup_url` / refs de los casos, o la de la descripción de la sección. Mira también las memorias del proyecto (`~/.claude/projects/*/memory/`) por el ID de sección: suelen apuntar la tarea, las dudas abiertas y lo que ya se sabe desfasado.
  - **Código**: `git fetch origin <rama principal>` en el repo del producto (`perfil.product.repo`, del perfil de equipo que indica `[perfil_qa]` en tu `CLAUDE.md`) y lee siempre **`origin/<rama principal>`** (nunca la rama local, que puede estar vieja). Localiza el código por los nombres de la feature flag, los textos visibles de los casos (búscalos en `lang/projects/**` para llegar a la clave y de ahí al componente), los endpoints y los PR enlazados en la tarea.

## 2. Fuentes de verdad, por orden

Cuando dos fuentes chocan, manda la de más arriba **y se dice en el informe**:

1. **Decisiones posteriores con fecha**: comentarios de la tarea y su padre/HU (`clickup_get_task_comments`, con hilos), subtareas nuevas, descripción editada después de crear los casos. Compara su fecha con la de actualización del caso.
2. **Código en origin/master** (lo que de verdad hace el producto), incluidos los textos de `lang/projects/**` en el idioma del caso.
3. **Diseños adjuntos** (Figma o imágenes de la tarea; `clickup_get_task` con `include: ["attachments"]`).
4. **Spec/PRD original**.

Si el código hace algo distinto de lo que decidió producto, el caso **no** se cambia para copiar el código: se marca `desfasado` con nota «el código no cumple la decisión del <fecha>» y se lista como posible bug.

## 3. Revisión por lotes, con ojos nuevos

1. Escribe en el chat una línea con lo que vas a comparar: `Reviso N casos de la sección S contra: PD-XXXXX (+K comentarios desde <fecha>), origin/master (<flag / carpetas>), diseño <sí/no>.`
2. Prepara las fuentes en disco, en `[ruta_local]/featuretest/<feature-slug>/drift-<fecha>/` (el revisor no tiene MCP ni git: solo lee ficheros):
   - `fuentes.md`: decisiones con fecha (cita literal y enlace), qué hace cada fichero de código relevante, textos visibles actuales, rutas de las capturas de diseño descargadas.
   - `codigo/`: los ficheros relevantes **tal como están en origin/master**, con `git show origin/master:<ruta> > codigo/<ruta>` (la copia de trabajo puede ser de otra rama).
3. Reparte los casos en lotes de ~20 y lanza un agente **`qa-revisor`** por lote (herramienta `Agent`, `subagent_type: "qa-revisor"`, varios en paralelo), modo `DRIFT`. Pásale: la ruta de `fuentes.md`, la de `codigo/` y los casos del lote (id + título + Gherkin) en un fichero. Pídele, por caso, `vigente` / `desfasado` / `obsoleto` / `no verificable` con la fuente concreta (comentario con fecha, `fichero:línea` de origin/master, captura) y, para `desfasado`, qué decía → qué debería decir.
4. **Comprueba tú cada `desfasado` y `obsoleto`** antes de tocar nada: abre la fuente que cita. Si no lo sostiene, vuelve a `vigente` o `no verificable`.

## 4. Qué se hace con cada uno

| Veredicto | Acción |
|---|---|
| `vigente` | Nada. Solo cuenta en el recuento. |
| `desfasado` | **Actualízalo sin preguntar** con `mcp__testrail__updateCase`: solo `custom_testrail_bdd_scenario` (formato `[{"content":"..."}]`, sin emojis ni caracteres fuera de Latin-1). No toques título, sección ni otros campos, salvo que el título diga algo que ya es falso (entonces cámbialo también y dilo). Si la causa es «el código no cumple la decisión», **no lo actualices**: va a la lista de posibles bugs. |
| `obsoleto` | **No se borra ni se edita.** Se lista con la fuente para que la usuaria decida (borrarlo, moverlo o dejarlo). |
| `no verificable` | Se lista con lo que faltó para verificarlo (no se encontró el código, la decisión no está escrita…). |

`updateCase` puede devolver error aunque haya guardado: comprueba con `getCase` antes de darlo por fallido.

## 5. Informe

Guarda `[ruta_local]/featuretest/<feature-slug>/drift-<fecha>/DRIFT.md`:

```markdown
# Drift — <sección> (<fecha>)
Fuentes: PD-XXXXX (decisiones hasta <fecha>), origin/master <sha corto>, diseño …
Resumen: N casos · V vigentes · D actualizados · O obsoletos · X no verificables · B posibles bugs

## Actualizados
- C<id> <título> — antes: … → ahora: … — fuente: …
## Obsoletos (decide tú)
- C<id> <título> — por qué — fuente
## Posibles bugs (el código no cumple lo decidido)
- C<id> — decisión (<fecha>, enlace) vs código (`fichero:línea`)
## No verificables
- C<id> — qué faltó
```

En el chat, el mismo resumen corto con los enlaces a los casos (`<perfil.tools.testcases.url>/index.php?/cases/view/<id>`), y termina. Si hay posibles bugs, ofrece `/bug-clickup-finder` y `/report-bug` (no los crees tú). Si la sección tiene una memoria de proyecto, actualízala con el resultado (casos desfasados corregidos, obsoletos pendientes de decisión).

## Errores que hay que evitar

| Tentación | Por qué no |
|---|---|
| Comparar contra la rama local | Puede llevar semanas sin actualizar; lo que vale es origin/master |
| Copiar el código al caso cuando contradice una decisión de producto | Eso convierte un bug en «comportamiento esperado» |
| Borrar o vaciar los obsoletos | No es reversible desde aquí y puede que sigan siendo útiles en otra sección |
| Dar por desfasado un caso porque un texto cambió de idioma o de mayúsculas | Si el comportamiento es el mismo, es vigente; solo se ajusta el texto citado |
| Fiarse del veredicto del revisor sin abrir la fuente | El revisor puede equivocarse igual que quien escribió el caso |
