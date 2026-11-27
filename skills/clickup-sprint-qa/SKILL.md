---
name: clickup-sprint-qa
description: Cambia la etiqueta de sprint (nombre de Pokémon) en el board de QA de ClickUp al empezar un sprint nuevo. Calcula el Pokémon que toca (el siguiente en la Pokédex), pone la etiqueta nueva a todas las tareas activas de la lista de QA del perfil de equipo y les quita la del sprint anterior. Las tareas en done/Closed conservan su etiqueta. También actualiza con Chrome el filtro de la vista del board (`perfil.sprints.board.name`) para que muestre la etiqueta anterior y la nueva. Si la etiqueta todavía no existe en el Space, la crea con Chrome. Si las comprobaciones cuadran, escribe directamente y al final enseña lo que ha cambiado; solo para ante una anomalía (ancla de la Pokédex desfasada, saltos de etiqueta). Úsala cuando la usuaria invoque /clickup-sprint-qa o pida "cambia la etiqueta del sprint", "empieza el sprint en el board de QA", "pon el Pokémon nuevo a las tareas", "pasa las tareas al siguiente Pokémon". NO usar para el informe del release (eso es /clickup-report-qa) ni para crear tareas (eso es /create-task-qa).
---

# /clickup-sprint-qa — Cambio de etiqueta de sprint en el board de QA

Cada sprint, el equipo de QA marca las tareas de su board con el nombre de un Pokémon, y cada sprint toca el siguiente de la Pokédex. Al empezar un sprint, esta skill:

- pone la etiqueta nueva a **todas las tareas activas** del board (no a las subtareas), tengan o no la del sprint anterior;
- quita de esas mismas tareas la etiqueta Pokémon del sprint anterior (y cualquier otra etiqueta Pokémon antigua que tengan);
- **no toca** las tareas en `done` o `Closed`: se quedan con la etiqueta del sprint en que se cerraron, porque es lo que usa `/clickup-report-qa` para contar las New Features de cada release.

## Perfil de equipo

Los IDs (workspace, espacio, board, doc, canal), las personas y el esquema de etiquetas de sprint no
están en esta skill: salen del **perfil de equipo**, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`
(secciones `tools.tracker`, `sprints`, `release` y `people`). Léelo al empezar. Aquí, `perfil.<clave>` es
un valor de ese fichero. Si falta una clave que necesitas, dilo y para; no la inventes.

**Etiqueta de sprint.** Con `perfil.sprints.label.scheme: pokemon`, la etiqueta del sprint N es el
Pokémon nº N + `perfil.sprints.label.offset` (nombre en minúsculas de
`https://pokeapi.co/api/v2/pokemon-species/<n>`); `perfil.sprints.label.anchor` sirve para comprobarlo.
Con `number`, la etiqueta es `sprint-<N>`. Con `none`, no hay etiqueta de sprint. Si el esquema no es `pokemon`, donde esta skill dice «Pokémon» lee «etiqueta de sprint» y sáltate PokeAPI.

## Configuración fija

| Qué | Valor |
|---|---|
| Workspace | `perfil.tools.tracker.workspaceId`; espacio `perfil.tools.tracker.spaceName` `perfil.tools.tracker.spaceId` |
| Board | `perfil.sprints.board.url` = lista `perfil.qa.qaTask.list` |
| Sprints | carpeta `perfil.sprints.folderName`; listas como `perfil.sprints.name`, de `perfil.sprints.lengthDays` días y empiezan en `perfil.sprints.startsOn` |
| Etiqueta de sprint | `perfil.sprints.label` (ver «Perfil de equipo») |
| Activa | cualquier estado salvo `done` y `Closed` (incluye backlog, analysis and alternatives, solution validation, to-do, blocked, in progress, review, qa review, ready for deployment) |
| Subtareas | **nunca se tocan** (decisión de la usuaria del 13/10/2026). Son sobre todo bugs reportados en backlog y, si llevaran la etiqueta del release, `/clickup-report-qa` las contaría como New Features |

## Flujo

### 1. Sprint y Pokémon que toca

1. `clickup_get_workspace_hierarchy` sobre el espacio `perfil.tools.tracker.spaceId` con `max_depth: "2"`. En `perfil.sprints.folderName`, la lista cuyo rango contiene hoy es el sprint en curso; de ahí sale **N**. Si la usuaria nombra otro sprint, usa ese.
2. Calcula la **etiqueta nueva** con `perfil.sprints.label` (ver «Perfil de equipo»), en minúsculas tal cual (p. ej. `magmar`, `mr-mime`).
3. Si el año cambia y la numeración de los sprints vuelve a 1, el ancla deja de valer. En ese caso, el Pokémon nuevo es el siguiente a la etiqueta Pokémon más alta de las tareas del board. Díselo a la usuaria y pídele que lo confirme antes de seguir. Después, actualiza la fila "Ancla Pokédex" de esta skill.

### 2. Estado actual del board

1. `clickup_filter_tasks` con `list_ids: [perfil.qa.qaTask.list.id]`, `subtasks: false` y `statuses` = la lista de estados activos de la tabla de arriba (así no hace falta paginar las cientos de cerradas). Para la comprobación de cordura del punto 4, basta una segunda llamada con `include_closed: true`, `subtasks: false`, `order_by: "updated"` y la primera página.
   - Con `subtasks: false` no salen las subtareas. **No uses `subtasks: true`**: mezcla las subtareas y no hay campo para distinguirlas.
2. Separa las tareas **activas** (estado distinto de `done`/`closed`, sin distinguir mayúsculas) de las cerradas.
3. **Detecta las etiquetas Pokémon.** Descarga una sola vez la lista de especies (`curl -s "https://pokeapi.co/api/v2/pokemon-species?limit=2000"`). Es etiqueta Pokémon la que coincide con un `name` de esa lista. Las demás (las de la tarea de QA, las de equipo, `qa`…) no se tocan nunca.
4. **Comprobación de cordura.** La etiqueta Pokémon más alta de todo el board (activas y cerradas) debería ser la nueva (si el cambio ya se empezó) o la inmediatamente anterior. Si hay un salto mayor, o si alguna tarea tiene una etiqueta Pokémon **posterior** a la nueva, para y pregunta a la usuaria: el ancla puede estar desfasada.

### 3. Plan de cambios

Para cada tarea activa que **no** sea subtarea:
- **Añadir** la etiqueta nueva si no la tiene.
- **Quitar** todas sus etiquetas Pokémon distintas de la nueva.

Las tareas que ya están bien (tienen la nueva y ninguna otra Pokémon) no se tocan. Por eso puedes relanzar la skill sin riesgo: si el cambio se quedó a medias, solo completa lo que falta.

**Sin vista previa ni OK:** si la comprobación de cordura del paso 2 ha pasado, aplica el plan directamente (pasos 4–6). Antes de empezar, una línea en el chat: `Sprint N → <nueva> (quito <anterior>) · X tareas cambian · Y ya estaban bien · Z cerradas no se tocan`.

Al terminar, enseña la tabla de lo hecho: tarea (enlace markdown con el nombre), estado, `+ nueva`, `− quitada`. Si algo hay que deshacer, basta con relanzar la skill con la etiqueta correcta: es idempotente.

### 4. Asegurar que la etiqueta existe en el Space

`clickup_add_tag_to_task` falla si la etiqueta no existe en el Space.

- Si alguna tarea (de cualquier lista del espacio) ya tiene la etiqueta nueva, la etiqueta existe. Compruébalo con `clickup_filter_tasks` `tags: ["<nueva>"]`, `space_ids: [perfil.tools.tracker.spaceId]` e `include_closed: true`.
- Si no, créala con `clickup_create_space_tag` (`space_id` = `perfil.tools.tracker.spaceId`, `name: "<nueva>"`, `tag_bg` y `tag_fg` = el color que toca). Funciona desde el 26/10/2026 (creó `pinsir`) y no hace nada si la etiqueta ya existe. Dilo en la línea de inicio, con el color.
- **Color**: cada sprint uno distinto, nunca negro ni el que trae ClickUp por defecto. Toca el de la posición `nº Pokédex mod 12` de esta lista (así dos sprints seguidos nunca repiten):

  | # | Color | # | Color | # | Color |
  |---|---|---|---|---|---|
  | 0 | `#E53935` rojo | 4 | `#00897B` verde azulado | 8 | `#D81B60` rosa |
  | 1 | `#FB8C00` naranja | 5 | `#1E88E5` azul | 9 | `#6D4C41` marrón |
  | 2 | `#FDD835` amarillo | 6 | `#3949AB` índigo | 10 | `#00ACC1` cian |
  | 3 | `#43A047` verde | 7 | `#8E24AA` morado | 11 | `#7CB342` lima |

  Pasa el mismo valor en `tag_bg` y `tag_fg`. Si la etiqueta ya existía (la respuesta trae `created: false`), no cambies su color.
- Si la crea Chrome (abajo), elige en el selector de color el más parecido al que toca.
- Solo si esa llamada falla, **créala con Chrome**:
  1. Carga en una sola llamada a ToolSearch `tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `find`, `computer`, `read_page` y `tabs_close_mcp` de claude-in-chrome.
  2. Abre en una pestaña nueva la URL de la primera tarea activa del plan.
  3. En la cabecera de la tarea, abre el selector de etiquetas ("Tags"/"Etiquetas"), escribe el nombre exacto de la etiqueta nueva y elige la opción de crearla ("Create"/"Crear"). Así se crea en el Space y además se queda puesta en esa tarea.
  4. Haz una captura para comprobarlo y cierra la pestaña.
  5. Si Chrome no responde o no encuentras el selector después de 2-3 intentos, para y pide a la usuaria que cree la etiqueta a mano. Sigue cuando te lo confirme.

### 5. Aplicar

Para cada tarea del plan, en este orden:
1. `clickup_add_tag_to_task` con la etiqueta nueva, si le falta.
2. `clickup_remove_tag_from_task` por cada etiqueta Pokémon antigua.

Añade siempre antes de quitar: si algo se corta a mitad, la tarea se queda con las dos etiquetas, nunca sin ninguna. Usa el `id` de la tarea (o su `custom_id` `PD-…`). Si una llamada falla, apúntala y sigue con las demás. Si falla con `Resource not found`, puede que `filter_tasks` haya devuelto una tarea ya eliminada porque su índice va con retraso (ha pasado alguna vez). Ábrela en Chrome: si dice "Esta tarea no está disponible", sáltala y no la cuentes como fallo.

### 6. Filtro de la vista del board (`perfil.sprints.board.name`)

El board (`<perfil.sprints.board.url>`, la vista del board (`perfil.sprints.board.name`) de la lista `perfil.qa.qaTask.list.name`) filtra por la etiqueta del sprint. El filtro debe quedar como **`Etiquetas` `Es` `<anterior>`, `<nueva>`**: un solo filtro con dos valores, que ClickUp combina como "cualquiera de". Se deja la anterior para seguir viendo las tareas que se cerraron en el sprint pasado. La de hace dos sprints se quita. Por ejemplo, al pasar de Magmar a Pinsir, el filtro pasa de `electabuzz, magmar` a `magmar, pinsir`.

Hazlo en el mismo turno que el paso 5, sin pedir confirmación. En el resumen final, una línea: "Filtro de la vista: `<valores actuales>` → `<anterior>, <nueva>`".

**Vía preferente: MCP (funciona desde el 24/11/2026).**
1. `clickup_execute_operator` `view.get` con `parameters: {"view_id": <perfil.sprints.board.viewId>}` **sin `query`**, y guarda la respuesta entera.
2. `view.update` con el mismo `view_id`. **Cuidado: el update resetea todo lo que no envíes** (el 24/11 se borraron la agrupación por estado y las columnas, y hubo que restaurarlas). Por eso el body debe llevar siempre:
   - `type: "board"` y `name` = `perfil.sprints.board.name` (obligatorios);
   - `filters`, copiado de lo que se ha leído, con `values` = `["<anterior>", "<nueva>"]`;
   - `grouping`, `columns` y `sorting`, copiados tal cual de lo que se ha leído (sin `idx`, `name` ni `display` cuando sean null);
   - `settings`, con los seis campos que se han leído; `show_subtasks` se manda como número (`collapsed` = `1`).
3. Repite `view.get` y comprueba que el filtro tiene los dos valores, la agrupación es `status` y las columnas visibles son las de antes (`assignee`, `dateCreated`, `customId`, `tag`). Si algo se ha reseteado, vuelve a mandarlo.

**Plan B: Chrome**, solo si el MCP falla:

1. Carga las herramientas de claude-in-chrome con una sola llamada a ToolSearch (`tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `computer`, `find`, `tabs_close_mcp`). Abre la URL del board en una pestaña nueva y espera unos 6 s.
2. Pulsa el botón de filtros de arriba a la derecha (pone "1 filtro"). Se abre el panel "Filtros" con la fila `Etiquetas | Es | <valores>`.
3. Abre el desplegable de valores:
   - quita los que no sean `<anterior>` ni `<nueva>`, desmarcándolos en la lista o pulsando la × del chip;
   - escribe el nombre de la etiqueta nueva y márcala; haz lo mismo con la anterior si no estaba.
4. Cierra el desplegable con Escape. **Los filtros de esta vista NO se guardan solos**: a la izquierda del botón de filtros aparece "Guardar vista". Púlsalo. Con el panel de filtros abierto, el primer clic solo lo cierra, así que haz un zoom a esa zona y, si "Guardar vista" sigue ahí, vuelve a pulsarlo. Está guardado cuando el botón desaparece.
5. Recarga la vista, abre de nuevo el panel de filtros y comprueba que la fila muestra exactamente los dos chips. Después cierra el panel y comprueba que en el board salen tareas activas (no solo CLOSED).
6. Cierra la pestaña. Si no consigues editar el filtro después de 2-3 intentos, díselo a la usuaria y que lo cambie a mano. No sigas intentándolo.

### 7. Verificar y cerrar

1. Repite el `filter_tasks` del paso 2 y comprueba que ninguna tarea activa tiene una etiqueta Pokémon distinta de la nueva y que todas tienen la nueva.
2. En el chat:
   - el sprint, el Pokémon (`#nº Nombre`) y la etiqueta;
   - cuántas tareas se han actualizado, cuántas ya estaban bien y cuántas cerradas se han dejado igual;
   - los fallos, si hubo alguno, con su tarea enlazada;
   - si la etiqueta se creó con Chrome;
   - cómo ha quedado el filtro de la vista.
3. **Automatización "Actualizar pokemon sprint".** Es una automatización de la lista `perfil.qa.qaTask.list.name` (id `perfil.sprints.board.labelAutomation.id`). Se abre en `<perfil.sprints.board.url>?automation_id=<perfil.sprints.board.labelAutomation.id>&deeplink=automation`. Hace esto: **Cuando** una tarea o subtarea cambia a cualquiera de 9 estados, **entonces** la *Agrega a la lista* `Sprint N (…)` **y** *Actualiza etiquetas*: agrega la etiqueta del sprint y quita las de sprints anteriores. Cada sprint hay que cambiar en ella:
   - la lista: `Sprint N-1` → `Sprint N` (la de `perfil.sprints.folderName`);
   - "Agregar etiquetas": la anterior → la nueva;
   - "Quitar etiquetas": añadir la anterior. Las que ya estaban se quedan.
   - Después, pulsar **Guardar**.

   El MCP no puede editar automatizaciones. El 13/10/2026 el clasificador de permisos de Claude Code bloqueó escribir en el buscador del editor con Chrome. Por eso, en el cierre, dile a la usuaria exactamente estos tres cambios con los valores concretos y el enlace de arriba para que los haga ella. Solo inténtalo con Chrome si te lo pide y tiene ese permiso habilitado.

## Reglas

- Solo se tocan las etiquetas de las tareas activas de la lista `perfil.qa.qaTask.list.name` y el filtro de etiquetas de la vista del board (`perfil.sprints.board.name`). No se cambian estados, asignados ni ningún otro campo.
- Nunca se borra una etiqueta del Space, solo se quita de la tarea.
- Solo se para ante una anomalía (comprobación de cordura del paso 2, cambio de año, error al crear la etiqueta); en el caso normal se escribe sin pedir OK.
