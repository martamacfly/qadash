---
name: clickup-release-doc-qa
description: Úsala cuando haya que preparar o rellenar la página de Release del sprint en el Doc de releases de ClickUp (`perfil.release.doc.name`), o pasar a Closed las tareas DONE del board de QA (`perfil.sprints.board.name`), o avisar en el canal del equipo de que la release está lista. Frases típicas, "/clickup-release-doc-qa", "haz la release del sprint", "pasa las DONE a la release", "rellena la release", "crea la página de la release", "cierra el sprint en el doc de releases". NO usar para el informe visual de números (eso es /clickup-report-qa) ni para cambiar la etiqueta Pokémon del sprint (eso es /clickup-sprint-qa).
---

# /clickup-release-doc-qa — Página de Release del sprint

Al cerrar cada sprint de dos semanas, QA deja constancia en el Doc de releases (`perfil.release.doc.name`) de lo que se ha probado. Esta skill crea la página del sprint a partir de la plantilla y escribe en "Manual" las tareas DONE del board y en "WIP" las tareas IN PROGRESS. Después pasa las DONE a Closed y publica la URL en Slack.

**El orden no se puede cambiar.** Una tarea DONE solo pasa a Closed cuando ya se ve en la release, porque al cerrarla deja de contar como DONE y nadie la volvería a anotar.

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

| Qué | Valor (del perfil) |
|---|---|
| Workspace | `perfil.tools.tracker.workspaceId` (`<ws>` en las URLs) |
| Board | vista `perfil.sprints.board.viewId` (`perfil.sprints.board.name`, lista `perfil.qa.qaTask.list`) |
| Doc | `perfil.release.doc.id` (`<doc>`). Las páginas cuelgan de la del año: `perfil.release.doc.yearPage.<año>` |
| Plantilla | página `perfil.release.doc.template` |
| Sprints | listas como `perfil.sprints.name` de la carpeta `perfil.sprints.folderName` del espacio `perfil.tools.tracker.spaceId` |
| Slack | canal `perfil.release.notify.channel` = `perfil.release.notify.channelId`; personas a avisar: `perfil.release.notify.people` (`me` = `perfil.people.me`; el resto, por nombre en `perfil.people.team`), cada una con su `slack` |
| URL de una página | `perfil.release.pageUrl` |

## Flujo

### 1. Calcular la release (solo lectura)

La skill se lanza en los últimos días del sprint, antes de que acabe. Toma la fecha de hoy con `date` (no la supongas) y enséñala en la vista previa.

1. **Sprint:** con `clickup_get_workspace_hierarchy` (espacio `perfil.tools.tracker.spaceId`, `max_depth: "2"`), busca la lista de `perfil.sprints.folderName` cuyo rango contiene hoy. De ahí salen N, el inicio y el fin.
2. **Release anterior:** con `clickup_list_document_pages` (`max_page_depth: -1`), toma la última página de la carpeta del año, sin contar la plantilla (`2.X.X`, `ZZZZZ`, `[TEMPLATE]`).
   - Si ya existe una página con `Sprint N:` en el título, no la crees: salta al paso 3 y rellénala.
   - Si la última página no es la del sprint N − 1, falta una release o la skill se lanza tarde. Para y pregunta qué sprint hay que hacer.
3. **Título:** `<versión> (<pokémon>) Sprint <N>: <dd/mm/aa inicio> - <dd/mm/aaaa fin>`, con el Pokémon en minúsculas. Ejemplo: `2.4.7 (magmar) Sprint 21: 12/10/26 - 25/10/2026`.
   - **Versión:** la anterior + 0.0.1, y el dígito pasa de 9 a 0 llevándose una (2.4.9 → 2.5.0). En el Doc hay errores antiguos (una 2.5.0 que tenía que ser 2.4.7, 2.4.3 repetida), así que calcula siempre a partir de la anterior y nunca a ojo.
   - **Pokémon:** el siguiente de la Pokédex al de la release anterior. Se calcula con `perfil.sprints.label` (ver «Perfil de equipo»). Si las dos cuentas no coinciden, para y pregunta.
   - **Fechas:** las de la lista del sprint, con dos cifras para el día y el mes (la lista dice `8/11/26` y el título lleva `08/11/2026`). Deben empezar el día siguiente al fin de la release anterior y durar 14 días. Si no cuadra, pregunta.
4. **Tareas:** `clickup_filter_tasks` con `view_id` = `perfil.sprints.board.viewId` y `fields: ["custom_id","status"]`. Si `has_more` es true, sigue con `page: next_page` hasta el final. Las de estado `done` van a **Manual** y las de `in progress` van a **WIP**, en el orden en que llegan. Las demás (to-do, blocked, Closed…) no se anotan. El `id` (869…) es el que se usa en los pasos 3 y 5, no el `custom_id`.
   - **Si no hay ninguna DONE, para y pregunta.** El board puede estar sin actualizar, y una release sin nada en Manual no se publica.
   - Si hay tareas en `review`, `qa review` o `ready for deployment`, enséñalas aparte y pregunta si cuentan como DONE.
   - Es normal que WIP repita tareas de la release anterior: las tareas largas siguen en curso varios sprints.
5. **A quién notificar:** pregunta a cuál de las personas de `perfil.release.notify.people` va el aviso de Slack. Usa `AskUserQuestion` con esas opciones (si solo hay una, no preguntes). No lo deduzcas de quién lanza la skill.
6. **Vista previa en el chat:** la fecha de hoy; el título; las listas de Manual y WIP con su `custom_id`; lo que se va a cerrar, y el mensaje de Slack del paso 6, con la persona elegida y `<page_id>` como marcador. **No escribas nada hasta tener un OK explícito.** Ese OK cubre los pasos 2 a 6.

### 2. Crear la página duplicando la plantilla (navegador)

El conector no puede duplicar páginas, y una página creada con él sale sin portada. Por eso se duplica en el navegador: el integrado (`mcp__Claude_Browser__*`) o Claude in Chrome. Si ClickUp pide iniciar sesión, pide al QA que la inicie y espera.

1. Abre la plantilla, `<perfil.release.pageUrl con la plantilla>`.
2. Duplícala desde el menú de la página en la barra lateral del Doc. El botón solo aparece al pasar el ratón; con JS se puede pulsar igualmente: en la fila cuyo `[data-test="dashboard-doc-sidebar-item__sidebar-name"]` empieza por `2.X.X`, sube hasta el contenedor que tiene `[data-test="dashboard-doc-sidebar-item__add-subpage"]` y haz `.click()` en su **último** `button`. Luego pulsa `[data-test="item-menu__duplicate"]` ("Duplicar página"). No pide confirmación.
3. La copia aparece al final de la carpeta del año, como `2.X.X (ZZZZZ) Sprint XX: XX/XX/26 - XX/XX/2026 (copy)`, y conserva la portada. Ponle el título con `clickup_update_document_page`, pasando **solo** `name`, sin `content`.
4. Comprueba con `clickup_list_document_pages` que cuelga de la carpeta del año y toma su `page_id`. Si ha quedado en otro sitio, díselo al QA y no sigas hasta que esté donde toca.

> Validado el 20/11/2026 con la 2.4.9 (tauros). Si la release es la primera de un año y la carpeta de ese año no existe, para y pregunta.
>
> **Desde QAdash (sesión del SDK)** no hay navegador integrado ni Claude in Chrome. El MCP chrome-devtools está configurado con `--browserUrl http://127.0.0.1:9222`, que falla con 404 cuando Chrome tiene activada la depuración remota desde `chrome://inspect` (solo expone el websocket). En ese caso se usa CDP directamente: el websocket está en `~/Library/Application Support/Google/Chrome/DevToolsActivePort` (puerto en la 1.ª línea, ruta en la 2.ª), y con el `WebSocket` nativo de Node 22 basta con `Target.createTarget`, `Target.attachToTarget` (flatten), `Runtime.evaluate` y `Input.dispatchKeyEvent` para Backspace. **No uses `await`/`setTimeout` dentro de `Runtime.evaluate`**: si la pestaña queda en segundo plano, la promesa no se resuelve y el script se cuelga. Pon el cursor con JS síncrono y en otra llamada pulsa la tecla.

### 3. Escribir las tareas (navegador)

**Nunca uses `clickup_update_document_page` con `replace` en esta página.** Las vistas incrustadas (QA production, QA criteria, Wiki, WIP) se exportan como "You do not have access to this View": al reescribir la página se perderían. Las tareas se insertan desde el navegador, pegando HTML con las menciones de tarea, con el formato de las releases anteriores (una viñeta con la ficha de la tarea).

| Lo que se intenta | Lo que pasa |
|---|---|
| Clicar con coordenadas en una línea vacía | El cursor acaba al principio del doc y el texto se escribe encima de "How to create this report" |
| Teclear `* ` y la URL | Se queda en texto plano, sin viñeta ni mención |
| Pegar la URL en una línea vacía | Sale una tarjeta grande de la tarea |
| Pegar la URL con texto seleccionado | Se convierte en un enlace normal |
| **Pegar HTML con `task-mention` y el cursor puesto con JS** | **Viñetas con la ficha de cada tarea ✅** |

Abre la página nueva, espera unos 5 s y localiza los bloques con `javascript_tool`:

```js
const ed = document.querySelector('.ql-editor');
[...ed.children].map((e, i) => i + ' ' + e.tagName + ' | ' + e.textContent.replace(/﻿/g, '').slice(0, 50))
```

Debajo de cada H2 hay un DIV con la vista incrustada. En **Manual**, le sigue un DIV vacío; en **WIP** (como en QA production, QA criteria y Wiki), una OL con una viñeta vacía. Si la estructura no es esa, para y enséñasela al QA antes de pegar nada. Pega cada lista con una sola llamada, así:

```js
const ed = document.querySelector('.ql-editor');
const target = ed.children[IDX];             // Manual: el DIV vacío; WIP: target = ed.children[IDX].querySelector('li')
ed.focus();
const r = document.createRange();
r.setStart(target, target.childNodes.length); r.collapse(true);   // cursor colapsado, nada seleccionado
getSelection().removeAllRanges(); getSelection().addRange(r);
await new Promise(res => setTimeout(res, 200));
const li = id => `<li class="ql-list-item" data-list="bullet"><span class="task-mention" data-test="task-mention__root" data-raw='{"task_id":"${id}"}' data-task-mention="${id}">﻿</span></li>`;
const ids = [/* ids internos (869…), NO los PD- */];
const dt = new DataTransfer();
dt.setData('text/html', `<ol>${ids.map(li).join('')}</ol>`); dt.setData('text/plain', ' ');
ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
```

Después de pegar, vuelve a listar los bloques:
- **Manual:** entre la lista y "QA production" debe quedar **una** línea vacía. Si hay más, pon el cursor en la que sobra (con JS, como arriba) y pulsa `Backspace`.
- **WIP:** al pegar en la viñeta vacía queda otra viñeta vacía al final. Pon el cursor en ella y pulsa `Backspace` una vez.
- Si algo sale mal, `ctrl+z` lo deshace. Comprueba después con el listado de bloques que la página ha quedado como estaba.

Si una sección no tiene tareas, déjala como está. Si una tarea ya aparece en la página porque se relanzó la skill, no la vuelvas a pegar.

### 4. Verificar contra el servidor

Lee la página con `clickup_get_document_pages` (`content_format: "text/md"`). Cada tarea debe aparecer en su sección como `*   <nombre> ([<perfil.tools.tracker.taskUrl>](…))`. Si falta alguna, repite el paso 3 solo para esa.

### 5. Pasar a Closed las DONE

Solo las DONE que el paso 4 encontró en Manual, y todas en una sola llamada:

```
clickup_execute_operator  model: task, operator: update_many
body: { task_ids: [<ids internos>], status_label: "closed" }
```

La respuesta devuelve los `task_ids` que se han actualizado. Compáralos con los que pediste. Compruébalo también con `clickup_filter_tasks` y el `view_id`: las tareas cerradas siguen saliendo en el board, con estado `Closed`. Una DONE que no se pudo anotar se queda en DONE, y se avisa en el chat.

### 6. Publicar en Slack

`slack_send_message` al canal `perfil.release.notify.channelId`, mencionando a la persona elegida en el paso 1 (su `slack`), con este mensaje y nada más:

```
<@<user_id>> Release: <perfil.release.pageUrl>
```

Devuelve en el chat el enlace del mensaje.

## Cierre en el chat

En unas pocas líneas: el título y la URL de la página, cuántas tareas hay en Manual y en WIP, cuántas se han cerrado, el enlace del mensaje de Slack y cualquier desviación (por ejemplo, una tarea que no se pudo anotar o un paso que se hizo distinto).
