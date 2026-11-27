---
name: clickup-report-qa
description: Genera el informe visual de QA del release (el que luego se traslada a mano al panel del release del equipo) a partir de ClickUp y Airtable — nombre del release y su etiqueta de sprint desde el Doc de releases, tickets cerrados vs abiertos (Bugs Prod., Bugs new features, New Features), reportes de dev-support desde la fecha que indique la usuaria (total, BUG vs NOT BUG, por área y tipo) y total de bugs en backlog — y lo guarda como HTML local. Úsala cuando la usuaria invoque /clickup-report-qa o pida "el informe del release", "el report de QA del sprint", "los números del release para el panel", "cómo ha ido el sprint en bugs y dev-support", "prepara la imagen del release", aunque no diga "ClickUp" explícitamente. NO usar para registrar reportes de dev-support en Airtable (eso es /dev-support) ni para crear tareas (eso es /create-task-qa o /report-bug).
---

# /clickup-report-qa — Informe de QA del release

Produce un HTML local con el mismo layout que el panel del release que monta el equipo (etiqueta del sprint, dev-support, barras de tickets, total de bugs en backlog) más una sección de análisis y el detalle. La usuaria copia los números y gráficos al panel a mano, así que lo importante es que **los números sean correctos y trazables**: cada cifra debe poder justificarse con la lista de tareas o registros que hay debajo.

Todo es solo lectura: no se modifica nada en ClickUp ni en Airtable.

## Perfil de equipo

Los IDs (workspace, espacio, doc, dashboard, base de soporte) y el esquema de etiquetas de sprint no
están en esta skill: salen del **perfil de equipo**, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`
(secciones `tools.tracker`, `sprints`, `release`, `support`, `stats` y `qa`). Léelo al empezar. Aquí,
`perfil.<clave>` es un valor de ese fichero. Si falta una clave que necesitas, dilo y para; no la
inventes.

**Etiqueta de sprint.** Con `perfil.sprints.label.scheme: pokemon`, la etiqueta del release es el
Pokémon nº N + `perfil.sprints.label.offset` y el informe lleva su imagen (`fetch_pokemon.py`). Con otro
esquema, donde esta skill dice «Pokémon» lee «etiqueta de sprint» y sáltate la imagen y la Pokédex.

## Configuración fija

| Qué | Valor (del perfil) |
|---|---|
| Workspace ClickUp | `perfil.tools.tracker.workspaceId`; espacio `perfil.tools.tracker.spaceId` |
| Doc de releases | `perfil.release.doc.id` (una página por release, agrupadas por año) |
| Dashboard de referencia | `perfil.release.dashboardUrl` (el MCP no puede leerlo) |
| Base de soporte | `perfil.support.table` (base, tabla de registros y campos); token en la variable `perfil.tools.table.tokenEnv` |
| Scripts | `scripts/fetch_devsupport.py`, `scripts/fetch_pokemon.py`, `scripts/build_report.py` (en el directorio de esta skill) |
| Salida | `[ruta_local]/<perfil.release.reportDir>/sprint-<N>-<etiqueta>.html` |

Nunca muestres ni escribas el valor del token. Si no está definido, pide a la usuaria que lo exporte y para.

## Ventana de datos

**No preguntes la fecha.** Si la usuaria la da al invocar la skill (por ejemplo `/clickup-report-qa desde el 15/09`), usa esa. Si no, la fecha de inicio es la **del sprint en curso**, que sale del nombre de su lista en el paso 1 (`Sprint N (d/m/aa-d/m/aa)`). Repítela en una línea ("Datos del … al …") y sigue sin esperar.

- La fecha final es hoy, salvo que diga otra.
- Acepta fechas en formato europeo (`23/09`, `23/09/2026`) o relativas ("desde el lunes", "desde que empezó el sprint 20"). Pásalas a ISO para las consultas y repítele la fecha interpretada en una línea antes de seguir.
- La ventana elegida se muestra en el informe ("Datos del … al …").

## Flujo

Trabaja en un directorio temporal (el scratchpad de la sesión) y guarda ahí los JSON intermedios.

### 1. Release

El informe es del **sprint en curso** (el que contiene la fecha de hoy), no del último que aparece en el Doc. El Doc QA Releases se rellena al cerrar el sprint, así que suele ir uno por detrás.

1. **Sprint en curso:** `clickup_get_workspace_hierarchy` y busca la carpeta `perfil.sprints.folderName` del espacio `perfil.tools.tracker.spaceId`. Sus listas se llaman como `perfil.sprints.name`; quédate con la que contiene hoy. Ahí salen el número del sprint y sus fechas.
2. **Doc:** `clickup_list_document_pages` sobre `perfil.release.doc.id` con `max_page_depth: 2`. Dentro de la carpeta del año más reciente, busca la página de ese sprint (formato `2.4.5 (jynk) Sprint 19: 14/09/26 - 27/09/2026`) e ignora las plantillas (`X.X`, `ZZZZZ`, `[TEMPLATE]`).
   - **Si existe**, saca de ella la versión y el Pokémon.
   - **Si todavía no existe**, parte de la última página del Doc. El Pokémon es el **siguiente en la Pokédex**: consulta el número del último en PokeAPI, súmale uno por cada sprint de diferencia y pide `https://pokeapi.co/api/v2/pokemon-species/<n>` para obtener el nombre. La versión es la última más 0.0.1 por sprint, y es una estimación.
   - Confírmalo comprobando que hay tareas de la lista `perfil.qa.qaTask.list` con la etiqueta de ese Pokémon (`clickup_filter_tasks tags:["<pokemon>"]`). Si no las hay, avisa en el chat.
   - Ejemplo: Sprint 20 → no está en el Doc; el último es Jynx (#124), así que toca Electabuzz (#125), versión 2.4.6, etiqueta `electabuzz`.
3. El nombre a veces viene mal escrito en el Doc (`jynk` → Jynx). Normalízalo al nombre real del Pokémon y menciónalo en el chat.
4. URL de la página (vacía si aún no existe): `perfil.release.pageUrl`. URL de la Pokédex: `https://www.pokemon.com/es/pokedex/<nombre-en-minúsculas>`.
5. Descarga la ilustración oficial (el número sale de PokeAPI y la imagen de los assets de pokemon.com):
   ```bash
   python3 <skill>/scripts/fetch_pokemon.py <nombre> [ruta_local]/<reportDir>/img
   ```
   Guarda la ruta que imprime en `release.pokemon_image`; `build_report.py` la incrusta en el HTML. Si falla, sigue sin imagen (la casilla queda con el enlace a la Pokédex) y avísalo en el chat. El PNG suelto también sirve para pegarlo en el panel del release.

Si la usuaria nombra otro release, usa esa página.

### 2. Frontera de la ventana en ClickUp

`clickup_filter_tasks` no devuelve fecha de creación, pero los `custom_id` (formato `perfil.qa.taskId`) son correlativos. Para fijar el primer ID de la ventana:

- `clickup_search` con `keywords: ""`, `filters: {asset_types:["task"], created_date_from:"<from> 00:00", created_date_to:"<from> 23:59", location:{projects:[perfil.tools.tracker.spaceId]}}`, `count: 20`.
- Frontera = el menor número de `custom_id` de los resultados. Si ese día no hay resultados, avanza un día.

Una tarea entra en la ventana si su número de `custom_id` ≥ frontera.

### 2b. Leer el dashboard (fuente de verdad para Bugs Prod., Bugs new features y backlog)

El equipo usa el dashboard de `perfil.release.dashboardUrl` como referencia. Sus widgets combinan ubicaciones (incluidas las secundarias) que la API del MCP no reproduce con exactitud, así que **estas tres cifras se leen del propio dashboard** con Claude in Chrome. Es solo lectura: no actives el modo de edición ni guardes nada.

1. Carga las herramientas de Chrome en una sola llamada a ToolSearch (`tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `get_page_text`, `computer`, `tabs_close_mcp`). Abre `perfil.release.dashboardUrl` en una pestaña nueva, espera unos 6 s y llama a `get_page_text`. Los widgets solo se pintan cuando la pestaña se ve: si en el texto aparece `Actualizando…` o faltan los grupos de estado, haz un `screenshot` de la pestaña y vuelve a pedir el texto.
2. En el texto:
   - **Bugs in Backlog:** es el número que va justo después de la línea `Bugs in Backlog`.
   - **Widget `qa_production` → Bugs Prod.:** los grupos de estado que hay entre `qa_production` y `qa` (líneas `TO-DO` + número, `BACKLOG` + número…). La suma es lo **abierto**. El widget oculta las cerradas, así que lo **cerrado** se calcula por la API como se describe en "Cómo calcular Bugs Prod." (sección 3).
   - **Widget `qa` → Bugs new features:** los grupos de estado del widget `qa`. **Cerrado** = CLOSED + DONE; **abierto** = el resto (TO-DO, BLOCKED, BACKLOG, IN PROGRESS…). Su configuración es: origen la carpeta de sprints, filtro etiqueta `qa`.
   - Los nombres de las tareas que salgan en el texto van a `tasks`, para que la barra sea trazable. Si un grupo viene plegado y sin nombres, basta con el número.
3. Cierra la pestaña.

Si Chrome no está disponible o el dashboard no carga, usa los cálculos por API de las secciones 3 y 4 y avisa en el chat de que las cifras pueden diferir del dashboard.

### 3. Tickets (barras cerrados vs abiertos)

`clickup_filter_tasks` con `tags: ["bug"]`, `include_closed: true`, `order_by: "created"`, `space_ids: [perfil.tools.tracker.spaceId]`, paginando hasta que el `custom_id` caiga por debajo de la frontera. Clasifica cada tarea de la ventana:

| Barra | Criterio |
|---|---|
| **Bugs Prod.** | el widget **qa_production** del dashboard: etiqueta `qa-production` **y** (está en la lista del sprint en curso **o** se creó a partir de 3 días antes del inicio del sprint). Ver "Cómo calcular Bugs Prod." más abajo. No usa la frontera `PD-` de la ventana de la usuaria |
| **Bugs new features** | el widget **qa** del dashboard (origen la carpeta de sprints, etiqueta `qa`), leído como en la sección 2b. Cerrado = CLOSED + DONE |
| **New Features** | tareas de la lista `perfil.qa.qaTask.list` con la **etiqueta del release** (el nombre del Pokémon en minúsculas y bien escrito, p. ej. `jynx`). Se obtienen con `clickup_filter_tasks` `tags:["<pokemon>"]`, `include_closed:true`, **`subtasks:false`** (solo tareas principales: la etiqueta se hereda a las subtareas —bugs encontrados, triajes…— y con subtareas el recuento sale inflado; corregido por la usuaria el 23/10/2026: 27 tareas, no 37). No usa la frontera `PD-`: el release ya delimita el periodo |

**Cerrado** = estado `done` o `closed` (sin distinguir mayúsculas). Todo lo demás cuenta como abierto.

#### Cómo calcular Bugs Prod.

Replica los filtros del widget qa_production, que la usuaria compartió el 07/10/2026:
`(Etiquetas = qa-production Y Ubicación = Sprint N) O (Etiquetas = qa-production Y Fecha de creación > <inicio del sprint − 3 días>)`. En el Sprint 20 (28/09) la fecha era el 25/09/2026. El widget oculta las cerradas; para la barra, las cerradas son las que cumplen el mismo filtro con estado done/closed.

1. **Candidatas abiertas:** `clickup_filter_tasks` con `tags:["qa-production"]`, `statuses:[los estados abiertos de la sección 4]` y sin espacio.
2. **Candidatas cerradas:** `clickup_filter_tasks` con `tags:["qa-production"]`, `statuses:["done","Closed","closed"]`, `include_closed:true` y `order_by:"updated"`. Quédate con las actualizadas desde la fecha de corte; las anteriores no pueden haberse cerrado dentro del sprint.
3. **Pertenencia al sprint:** `filter_tasks` con `list_ids` **no** devuelve las tareas que están en la lista del sprint como ubicación secundaria (que es lo habitual). Usa `clickup_search` con `filters.location.subcategories:["<id de la lista del sprint>"]`, que sí las incluye. O busca todo con `keywords:""` y pagina, o comprueba cada candidata buscando por su nombre.
4. **Creación tras la fecha de corte:** calcula la frontera de `custom_id` de esa fecha igual que en la sección 2 y compara números.
5. Una tarea entra si cumple 3 **o** 4. Cerrada = done/closed.

Cuando la usuaria valide la cifra contra el widget, apúntalo aquí como referencia. Si la fecha de corte o el filtro del widget cambian, la usuaria lo dirá; no la deduzcas de otra forma.

Los bugs no llevan la etiqueta del release; solo la llevan las tareas de la lista de QA. Por eso las dos barras de bugs van por ventana de fechas y New Features va por release. Si el sprint siguiente ya tiene etiqueta (por ejemplo `electabuzz`) y cae dentro de la ventana, menciona en el análisis cuántas tareas suyas hay abiertas y cerradas.

Estos criterios son una primera versión que todavía no ha validado la usuaria. Escríbelos en el campo `criteria` de cada barra para que se vean en el informe, y si ella los corrige, actualiza esta tabla.

### 4. Total de bugs en backlog

Usa el número de la tarjeta "Bugs in Backlog" leído en la sección 2b. Lo que sigue es el cálculo por API, que solo se usa si no se puede leer el dashboard.

Es el mismo criterio que la tarjeta "Bugs in Backlog" del dashboard (comprobado el 07/10/2026 leyendo sus tareas): etiqueta `bug`, **cualquier estado salvo `done`/`closed`** (backlog, to-do, blocked, in progress, review, qa review, solution validation, analysis and alternatives…), en **todo el workspace**, sin filtrar por espacio.

Cuenta con la API, no a mano. `include_closed:false` sigue devolviendo las tareas en `done`, así que pasa la lista de estados explícita:
- `clickup_filter_tasks` con `tags:["bug"]`, `subtasks:true`, `statuses:["backlog","to-do","blocked","in progress","review","qa review","solution validation","analysis and alternatives"]` y sin `space_ids`, paginando hasta `has_more:false`.
- Si delegas el recuento en un subagente, pídele que sume los `count` de cada página en lugar de copiar las tareas una a una; contándolas a mano se cuela algún error.

Referencia: el dashboard marcaba 184 y este criterio dio 182 el 07/10/2026. Una diferencia de 1 o 2 es normal por el momento de la consulta. Si se desvía más, dilo en el chat en vez de maquillarla.

### 5. dev-support (Airtable)

```bash
python3 <skill>/scripts/fetch_devsupport.py --base <support.table.base> --table <support.table.records> \n  --token-env <tools.table.tokenEnv> --date-field <fields.date> --link-field <fields.link> \n  --type-field <fields.type> --origin-field <fields.origin> --title-field <fields.title> \n  --from <from> --to <to> --out <tmp>/devsupport.json
```

El script devuelve el total, BUG / NOT BUG (BUG = Tipo que empieza por "Issue"), el desglose por Origen × Tipo y los registros.

### 6. Análisis

Escribe de 3 a 6 frases cortas y con números concretos, sin relleno. Por ejemplo:
- qué porcentaje de cada tipo de ticket está cerrado y cuál va más retrasado;
- qué áreas acumulan más reportes de dev-support y si son bugs o no;
- cuántos reportes son "Issue reciente sin QA" (es una señal para QA: algo salió sin pasar por QA) y de qué áreas;
- si la cifra de backlog cambia mucho respecto a la del dashboard o al release anterior, si la conoces.

### 7. Generar el HTML

Monta `<tmp>/report.json` con el esquema de `references/report-schema.md` (pon en `tasks` los ids, nombres, estados y URLs para que cada barra sea trazable) y ejecuta:

```bash
mkdir -p [ruta_local]/<reportDir>
python3 <skill>/scripts/build_report.py <tmp>/report.json [ruta_local]/<reportDir>/sprint-<N>-<etiqueta>.html
open [ruta_local]/<reportDir>/sprint-<N>-<etiqueta>.html
```

La casilla "QA Release Link here!" se queda vacía a propósito, porque la usuaria la rellena en el panel del release.

### 8. Cierre en el chat

Una tabla corta con las cifras clave (dev-support total y BUG/NOT BUG, cerrados/total de cada barra, backlog), la ruta del HTML y una línea con cualquier supuesto o desviación (normalización del nombre, frontera de `custom_id` usada, diferencia con el dashboard).

**Y ahí termina.** No añadas «qué te toca», pasos pendientes (validar con el dashboard, pasarlo al panel del release, crear la página del Doc…), preguntas ni ofertas de seguir: la usuaria no tiene nada que hacer y, si hay algo que cambiar, lo dirá ella.

## Reglas

- Solo lectura en ClickUp y Airtable.
- No inventes cifras: si una fuente falla, deja la cifra a 0, márcala en el análisis como "sin datos" y explica por qué.
- No preguntes nada al terminar (ni por automatizar el informe ni por siguientes pasos); si la usuaria quiere algo, lo pedirá ella.
