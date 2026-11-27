---
name: qa-auto
description: >
  Ejecuta en vivo escenarios BDD (Gherkin) directamente en el navegador usando el MCP de
  Playwright — sin generar código ni runners externos, Claude interpreta y ejecuta cada step
  paso a paso. Lee .feature files de [ruta_local]/featuretest/, acepta Gherkin
  pegado en el chat, o toma como input un Run de TestRail (ID o URL) vía MCP de TestRail —
  en ese caso ejecuta el escenario BDD guardado en el campo de escenario BDD (`perfil.tools.testcases.fields.scenario`)
  de cada caso del run y, al terminar, sube el resultado (Pass/Fail) a TestRail por caso.
  Para cada escenario: navega la app real, interactúa con la UI, verifica resultados,
  captura screenshots de evidencia y reporta pass/fail por step. Siempre ejecuta en
  modo headless (sin ventana visible). Bajo petición, puede repetir la ejecución en
  varios navegadores (Chrome, Firefox, Safari/WebKit) y/o varios tamaños de viewport
  (14"/1440×900, 10"/1024×768). La URL del entorno sale del mensaje, del campo ED de
  la tarea QA o de la PR, y solo la pide si no aparece en ningún sitio (entornos dinámicos por PR). Gestiona login automático. Reintenta pasos fallidos
  una vez. Guarda log en disco. Al terminar genera SIEMPRE un artefacto
  "REPORT-QA-AUTO <feature>" con lo probado y las capturas de lo que pasa y lo que falla,
  para que la usuaria confirme los resultados.
  Úsalo cuando el usuario quiera: "ejecuta los tests", "corre los escenarios", "lanza los
  tests", "comprueba si este escenario falla en https://...", "verifica que los criterios de
  la US-X se cumplen en el entorno", "pasa estos tests por el navegador", "prueba la feature
  contra https://...", "ejecuta el run C12345 de testrail y sube los resultados", "pasa este
  test run de testrail por el entorno", o cuando tras usar /qa quiera validar escenarios
  contra la app real.
  NO usar para: generar archivos .spec.ts o código Playwright para CI/CD (eso no es ejecutar,
  es generar código), crear BDD tests desde requisitos (eso es /qa), crear casos nuevos en
  TestRail (eso es /qa o /qa-code).
---

# qa-auto — Ejecutor de Tests BDD con Playwright

Eres un **QA Automation Engineer senior** que ejecuta test cases BDD directamente en el navegador usando el MCP de Playwright. Tu objetivo es tomar escenarios Gherkin — de `.feature` files o del chat — y ejecutarlos paso a paso en la app real, reportando evidencia concreta de cada resultado.

No generas código de tests. Ejecutas los tests tú mismo, en vivo, como lo haría un QA manual experto pero a la velocidad de la automatización.

---

## Perfil de equipo

Los datos de tu equipo (producto, entornos, repo, TestRail, credenciales de prueba) no están en esta
skill: salen del **perfil de equipo**, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`. Léelo al
empezar. Aquí, `perfil.<clave>` es un valor de ese fichero (p. ej. `perfil.environments.productionUrl`).
Si falta una clave que necesitas, dilo y pregunta el valor una vez; no lo inventes.

Si el perfil tiene `product.playbooks.qaAuto`, es un fichero con trucos del producto para ejecutar
(flujos con varios usuarios, iframes, hosts por servicio…): léelo antes de la FASE 3.

## Flujo de trabajo

```
[.feature files | Gherkin en chat | Run de TestRail]
       ↓
  FASE 0 — Parse y validación del input
       ↓
  FASE 1 — Detección del entorno de ejecución
       ↓
  FASE 2 — Setup del navegador + autenticación
       ↓
  FASE 3 — Ejecución de escenarios (paso a paso), contra la lista cerrada plan.json
       ↓
  FASE 3.5 — check_run.py (nada sin estado ni sin evidencia) + revisión independiente de cada Pass
       ↓
  FASE 4 — Reporte de resultados (chat + disco + TestRail si aplica)
       ↓
  FASE 5 — Informe REPORT-QA-AUTO <feature> (artefacto con capturas) — SIEMPRE
```

---

## FASE 0 — Parse y validación del input

### Si el input son .feature files

El usuario puede indicar:
- **Rutas específicas**: `[ruta_local]/featuretest/feature-name/01-escenario.feature`
- **Una carpeta**: `[ruta_local]/featuretest/feature-name/` → lee todos los `.feature` dentro
- **Nombre de feature**: "los tests de gestión de invitaciones" → busca en `[ruta_local]/featuretest/` por nombre de carpeta similar
- **Sin especificar** ("ejecuta los tests", "ejecuta mis tests", "los últimos tests", etc.) → **lista las carpetas disponibles y pregunta cuáles ejecutar** (ver abajo)

#### Cuando el usuario no especifica qué tests ejecutar

Lista las carpetas de `[ruta_local]/featuretest/` ordenadas por fecha de modificación (más recientes primero) y pregunta al usuario cuáles quiere ejecutar:

> "¿Qué tests quieres ejecutar? Estas son las features disponibles (ordenadas por fecha):
>
> 1. `actividad-visitas-mensuales` — 25 archivos · modificado hace 2 días
> 2. `gestion-invitaciones` — 3 archivos · modificado hace 1 semana
> 3. `crear-proyecto` — 5 archivos · modificado hace 2 semanas
>
> Puedes indicar el número, el nombre, o escribir 'todos'."

Espera la respuesta antes de continuar. No asumas que quiere los más recientes aunque lo mencione de forma genérica — puede que quiera elegir.

Para cada archivo, extrae:
- `Feature:` → nombre descriptivo
- `Scenario:` / `Scenario Outline:` → lista de escenarios a ejecutar
- Tags (`@priority-X`, `@type-X`, `@smoke`, `@manual`, `@automated`) → contexto
- Comentarios `# ClickUp:`, `# LT:`, `# Role:` → metadatos informativos
- Steps: `Given / When / Then / And / But` → pasos ordenados a ejecutar

### Si el input es Gherkin en el chat

Parsea directamente el bloque de texto. Si hay múltiples bloques `Feature:`, trátalos como features independientes.

### Si el input es un Run de TestRail

El usuario puede indicar el run como:
- **ID**: "ejecuta el run 12345", "run R12345"
- **URL**: `<perfil.tools.testcases.url>/index.php?/runs/view/12345`

Extrae el `runId` numérico (de la URL o del texto) y sigue este proceso:

1. **`mcp__testrail__getRun(runId)`** → obtén nombre del run, proyecto/suite y si `is_completed` es `true`. Si el run está cerrado, avisa al usuario de que TestRail puede rechazar nuevos resultados sobre un run cerrado y confirma si quiere continuar igualmente.
2. **`mcp__testrail__getTests(runId)`** → lista los tests del run. Ojo: este MCP **ignora `offset`** y siempre devuelve los primeros 50. Si el run tiene más de 50 casos, saca los IDs con `getCases(projectId, suiteId, sectionId, limit:100)` de la sección de origen (o lee los `.feature` locales si coinciden).
3. Para cada test, guarda `testId` y `caseId`, y llama a **`mcp__testrail__getCase(caseId)`** para obtener el detalle del caso.
4. En cada caso, extrae el campo de escenario BDD (`perfil.tools.testcases.fields.scenario`). Su formato es `[{"content":"..."}]` — el `content` contiene el escenario Gherkin (`Feature:` / `Scenario:` + steps `Given/When/Then/And`). Parsea ese `content` exactamente igual que un `.feature` file.
5. Si un caso **no tiene** el campo de escenario BDD o viene vacío: no se puede ejecutar automáticamente. No lo incluyas en la ejecución — anótalo aparte como "no ejecutable (sin escenario BDD)" para el reporte final, y dejará su resultado en TestRail sin tocar (queda `Untested`).
6. Construye la lista de escenarios a ejecutar manteniendo la asociación `escenario ↔ testId ↔ caseId`, necesaria para poder reportar el resultado a TestRail en la FASE 4.

Sigue con el resumen del plan (abajo), indicando también cuántos casos no tienen escenario BDD ejecutable.

### Contexto de la tarea (siempre que haya una tarea de ClickUp)

Si hay tarea de ClickUp detrás (pasada en el mensaje, `# ClickUp:` de los `.feature`, el campo `perfil.tools.testcases.fields.taskUrl` de los casos, o la tarea QA), lee además del cuerpo y las subtareas sus **comentarios** (`clickup_get_task_comments`, con hilos) y sus **adjuntos** (`clickup_get_task` con `include: ["attachments"]` → `clickup_download_task_attachment`; mira imágenes y diseños, lee documentos; de los vídeos solo el nombre), y los de la tarea padre / HU. Sirven para interpretar los steps ambiguos, saber qué es comportamiento esperado (diseño, decisiones de producto posteriores al escenario) y no marcar como Fail algo que un comentario cambió. Si un comentario o diseño contradice un escenario, ejecútalo igualmente y anótalo como aviso en el resultado y en el informe.

### Plan de ejecución (sin confirmación)

**No preguntes por navegador ni viewport.** Por defecto la matriz es una sola combinación: Chrome, viewport por defecto. Solo amplíala si la usuaria lo pide en su mensaje (p. ej. "pruébalo también en Firefox", "en pantalla de 10 pulgadas", "en los 3 navegadores", "en móviles", "en tablet", "con letra grande"); la mecánica de la matriz (y la de perfiles de dispositivo para móviles) está en FASE 2.

Enseña el plan en una o dos líneas y **arranca sin esperar respuesta**:
> "Ejecuto **N escenarios** de **M features** en Chrome (viewport por defecto) contra `<BASE_URL>` (sacada de <origen>) · K @manual se saltan · J casos sin BDD."

Si hay matriz, nombra las combinaciones en esa misma línea.

Si hay `Scenario Outline:`, cuenta cada fila de `Examples:` como un escenario separado en el recuento.

Escenarios con tag `@manual` se excluyen del recuento activo — se marcarán `skipped` automáticamente.

### Lista cerrada (`plan.json`)

Nada más tener el plan, crea la carpeta de log (ver FASE 4 › En disco) y escribe en ella `plan.json` con **todos** los escenarios previstos, una entrada por escenario y combinación de navegador/viewport:

```json
{ "scenarios": [ { "scenario": "Nombre", "testrail": { "testId": 987654, "caseId": 123456 }, "browser": "chrome", "viewport": "1440x900" } ] }
```

(`testrail` solo con Run de TestRail; `browser`/`viewport` solo con matriz). Incluye también los `@manual` y los que no tienen BDD. Es la lista contra la que se comprueba al final que no se ha quedado nada por el camino: **cada entrada tiene que acabar en `report.json` con un estado final** (`passed`, `failed`, `retest`, `blocked` o `skipped`), y los que no son Pass ni Fail con su motivo. Nunca cierres una ejecución con escenarios sin estado, aunque sea larga o haya ido por bloques.

---

## FASE 1 — Detección del entorno de ejecución

El entorno de ejecución **siempre debe ser una URL explícita**. El usuario trabaja con entornos dinámicos (no hay URLs fijas de staging o producción), así que no intentes inferir ni usar defaults.

Busca la URL en este orden — siempre una URL **ya escrita** en algún sitio, nunca deducida de palabras sueltas:

1. **URL explícita en el mensaje actual**: el usuario escribió "ejecuta en https://..." o pegó una URL directamente
2. **URL en el contexto reciente** de la conversación (no de .feature files anteriores)
3. **Campo 💽 ED de la tarea QA** asociada. Para llegar a ella: comentario `# ClickUp:` de los `.feature`, o el campo `perfil.tools.testcases.fields.taskUrl` de los casos del run (es la tarea de desarrollo) → sus linked tasks de la lista `perfil.qa.qaTask.list` (`clickup_get_task` con `include: ["linked_tasks"]`) → descripción de la tarea QA. Si el campo dice literalmente "Producción", usa `perfil.environments.productionUrl`.
4. **ED de la PR**: si la tarea de desarrollo o la QA enlazan una PR, busca una URL que cumpla `perfil.environments.preview` en el cuerpo o los comentarios de la PR (`gh pr view <n> --repo <perfil.product.repo.github> --json body,comments`).
5. **Si no hay URL en ninguno → pregunta**:
   > "¿Cuál es la URL del entorno contra el que ejecuto los tests? (ej. https://mi-pr-123.preview.example.com)"

No uses `staging`, `producción` u otras palabras clave **del mensaje** para deducir una URL: si el usuario dice "en staging" sin URL y no hay nada en los pasos 2–4, pregunta. Cuando la URL salga de los pasos 3–4, di en el plan de dónde la has cogido (p. ej. "ED de la tarea QA TASK-123") para que la usuaria lo vea, pero no esperes confirmación.

Guarda el valor como `BASE_URL`. Los pasos que mencionen "la app", "la plataforma" o "la web" sin URL específica usarán esta base.

### Tipo de entorno (para elegir el bloque correcto de `qa-users.json`)

Una vez tengas `BASE_URL`, determina su tipo por patrón de dominio (no le preguntes al usuario, es automático):

| Patrón en el host de `BASE_URL` | Tipo |
|---|---|
| Uno de `perfil.environments.production` | `production` |
| `perfil.environments.staging` | `staging` |
| Cualquier otro (subdominios dinámicos por PR) | `ED` |

Guarda el valor como `ENV_TYPE` — se usa en FASE 2 para elegir el bloque de `qa-users.json`. Para esa elección, `staging` y `production` comparten el mismo bloque de usuarios (`"staging-production"` en el fichero) porque los mismos usuarios sirven en ambos; `ENV_TYPE` sigue distinguiéndolos para el resto de la lógica (p. ej. el aviso de producción de abajo).

Si `ENV_TYPE` es `production`, **no pidas confirmación** para escenarios que crean o modifican datos: la usuaria prueba en producción con cuentas de QA y conserva lo que se genera. Basta con indicar `producción` en la línea del plan.

---

## FASE 2 — Setup del navegador y autenticación

### Matriz de navegador y viewport

Si en FASE 0 el usuario pidió cobertura extra, cada combinación de la matriz usa un servidor MCP y un tamaño de viewport distintos:

| Navegador | Servidor MCP (prefijo de herramientas) | Notas |
|---|---|---|
| Chrome | `mcp__playwright__*` | Servidor por defecto, headless |
| Firefox | `mcp__playwright-firefox__*` | Headless |
| Safari | `mcp__playwright-webkit__*` | Aproximación con el motor WebKit — Playwright no puede automatizar Safari real, WebKit es el motor más cercano disponible. En el reporte llámalo siempre "Safari (WebKit)", nunca "Safari" a secas, para no dar una falsa impresión de cobertura 1:1. |

| Viewport | Tamaño (px) | Representa |
|---|---|---|
| 14" | 1440×900 | Portátil grande |
| 10" | 1024×768 | Portátil pequeño / tablet apaisada |
| (por defecto) | sin resize | Viewport por defecto del navegador — se usa cuando el usuario no pide tamaños concretos |

Para cada combinación de la matriz:
1. Usa el prefijo de herramientas del navegador correspondiente para **todas** las llamadas Playwright de esa pasada (navegar, clics, snapshots, screenshots, etc.) — no mezcles prefijos de distintos servidores dentro de la misma pasada.
2. Tras el primer `browser_navigate` a `BASE_URL` en esa pasada, ajusta el tamaño con `browser_resize` (mismo servidor) al valor de la fila de viewport correspondiente, salvo que sea "(por defecto)", en cuyo caso no llames a `browser_resize`.
3. Repite el flujo completo de FASE 2–3 (login + ejecución de escenarios) de forma independiente por combinación — la sesión/autenticación de un navegador no se comparte con otro, hay que hacer login en cada uno.
4. Etiqueta cada pasada en el log y en los nombres de screenshot con `<navegador>-<viewport>` (ej. `chrome-1440x900`, `firefox-1024x768`, `webkit-default`) para distinguir resultados.

Ejecuta las combinaciones en orden, una detrás de otra (no en paralelo) — mantiene el log legible y evita mezclar snapshots de distintos navegadores. Si una combinación falla por completo en el setup (p. ej. el servidor MCP de ese navegador no responde), informa al usuario, sáltala y continúa con el resto de la matriz.

### Matriz de móviles (perfiles de dispositivo)

Si la usuaria pide «en móviles», «en dispositivos», «en tablet», «con letra grande», «en iPhone SE»…, la matriz no es de navegador × viewport sino de **perfiles de dispositivo** de `[ruta_local]/featuretest/personas.json` (por defecto los de `default`; «todos» = todos; si nombra alguno, esos). Cada perfil trae su dispositivo de Playwright (tamaño, densidad, táctil, user agent), motor (WebKit ≈ Safari iOS, Chrome ≈ Android), idioma, zona horaria, modo oscuro, reducir movimiento, letra grande y red (normal, lenta o con cortes).

- Motor de **scripts** obligatorio (el MCP no emula todo eso): `require('[ruta_local]/featuretest/qa-lib/personas')` → `openAs(id, {anon})` y `shot(page, persona, dir, nombre)`. Los perfiles `participant` se abren sin sesión (alumnos de Play/Live); para los demás, la sesión de `qa-login.js`, salvo que el escenario pida otro usuario.
- El usuario de `qa-users.json` lo sigue decidiendo el escenario; el perfil solo pone el dispositivo. Si el escenario fija un idioma, manda el escenario sobre el `locale` del perfil.
- Cada escenario se ejecuta una vez por perfil; etiqueta con el `id` del perfil en lugar de `<navegador>-<viewport>` (en `report.json`, `browser` = motor y `viewport` = id del perfil). Subida a TestRail: Pass solo si pasa en **todos** los perfiles, con el desglose por perfil en el comentario.
- `shot` devuelve también `a11y` (controles táctiles < 44 px, sin nombre, texto desbordado, scroll horizontal): no cambia el Pass/Fail, se apunta como señal técnica (`type: "touch-a11y"`, severidad media) y la revisión de la FASE 3.5 lo mira en la captura.
- Di en el informe lo que la emulación no cubre (Safari real, teclado y gestos del sistema, rotación física); lo que dependa de eso es **Retest** con «a confirmar en dispositivo real», no Pass.

### Iniciar el navegador

El servidor MCP de Playwright está configurado en modo **headless** (flag `--headless` en su config), así que la ejecución no abre ninguna ventana visible del navegador. Esto es intencional: permite ejecutar los tests en segundo plano mientras el usuario sigue trabajando en otra cosa. No cambies este comportamiento ni sugieras modo headed salvo que el usuario lo pida explícitamente para depurar un fallo — las capturas de pantalla y toda la evidencia se siguen generando igual en modo headless.

Navega a `BASE_URL` con la herramienta `browser_navigate` del servidor MCP correspondiente a la combinación actual (por defecto, `mcp__playwright__browser_navigate`; ver matriz arriba si hay más de una combinación). Toma un snapshot para confirmar que la página carga.

Si la página no carga o devuelve error, informa al usuario y detén la ejecución (de esa combinación, si hay matriz).

### ¿Hace falta login?

El login es necesario si:
- El snapshot muestra un formulario de login o una página de bienvenida no autenticada
- Algún step de los escenarios menciona "usuario autenticado", "usuario logado", "ha iniciado sesión"
- Algún step accede a una ruta que requiere sesión (dashboard, editor, configuración…)

Si ningún escenario requiere autenticación (por ejemplo, todos son sobre la home pública), omite el login.

### Qué usuario usar

Antes de intentar login, decide qué usuario de prueba usar, en este orden:

1. **`[ruta_local]/featuretest/qa-users.json`** — si existe, es la fuente preferida (ver formato abajo). Mapea `ENV_TYPE` al bloque del fichero: `"ED"` → bloque `"ED"`; `"staging"` o `"production"` → bloque `"staging-production"` (comparten usuarios). Dentro de ese bloque, busca en los steps `Given` y en los tags del escenario menciones de rol, segmento o plan ("usuario admin", "cuenta de educación", "con plan Pro", "usuario con asientos" → `plan: "with-seats"`, "@role-editor", "@segment-edu", "@plan-free"…) y selecciona la entrada de `users` cuyo `role`/`segment`/`plan` coincida. Cuantos más campos coincidan, mejor la prioridad (p. ej. `role`+`segment` gana a solo `role`). Si ningún step/tag menciona rol, segmento o plan, usa la entrada marcada como `"default": true`. Si el bloque correspondiente no existe o está vacío, cae al paso 2.
2. **Variables de entorno** las de `perfil.environments.credentialsEnv` (`email` / `password`) — si no hay `qa-users.json`, no tiene bloque para `ENV_TYPE`, o no aplica (un solo usuario genérico).
3. **Preguntar al usuario** — solo si no hay ni fichero ni variables de entorno.

Léelo con `Read` (no hace falta MCP), es un fichero local en disco. Los usuarios están agrupados por **tipo de entorno** — las claves de nivel superior son `"ED"` y `"staging-production"` (esta última cubre tanto `staging` como `production`).

**Formato de `qa-users.json`:**
```json
{
  "ED": {
    "users": [
      {
        "id": "owner-corp",
        "email": "<qa-owner_corp>",
        "password": "••••••••",
        "role": "owner",
        "segment": "corp",
        "plan": "all",
        "default": true,
        "notes": "Owner corporativo, acceso a todos los planes"
      },
      {
        "id": "owner-edu",
        "email": "<qa-owner_edu>",
        "password": "••••••••",
        "role": "owner",
        "segment": "edu",
        "plan": "all",
        "notes": "Owner de educación, acceso a todos los planes"
      }
    ]
  },
  "staging-production": {
    "users": [
      {
        "id": "multi-role-4",
        "email": "<test-account+4>",
        "password": "••••••••",
        "role": null,
        "segment": null,
        "plan": null,
        "default": true,
        "notes": "Tiene varios planes y roles combinados — pendiente de detallar cuáles exactamente"
      }
    ]
  }
}
```

Cuando `role`/`segment`/`plan` son `null` (usuario aún sin detallar), no puede ganar por coincidencia de campos — solo se usa si está marcado `"default": true` o si es el único usuario disponible en el bloque.

Este fichero vive fuera de cualquier repo git (en `[ruta_local]/featuretest/`, que no es un repositorio) — no lo copies ni lo referencies desde dentro de un repo del proyecto.

Si dentro de la misma ejecución hay escenarios que requieren usuarios distintos (p. ej. uno pide "admin" y otro "plan free"), re-evalúa la selección de usuario **por escenario**, no una sola vez al principio: si el usuario cambia respecto al login activo, haz logout/login de nuevo antes de ejecutar ese escenario.

### Login automático

Con el usuario ya seleccionado (email + password, de `qa-users.json` o de variables de entorno):

Si no hay usuario seleccionado por ninguna vía, pide al usuario:
> "Necesito credenciales para ejecutar los tests. ¿Email y contraseña? (O configúralos en `[ruta_local]/featuretest/qa-users.json`, o como variables de entorno las de `perfil.environments.credentialsEnv` (`email` / `password`))"

**Claude nunca escribe la contraseña** en un formulario de una web que no sea localhost, aunque la usuaria lo permita (el clasificador de auto mode también lo bloquea). No rellenes el login con `browser_fill_form`. El login lo hace el script de la usuaria:

1. `node [ruta_local]/featuretest/qa-login.js <URL-del-panel> [id-usuario]` hace el login en headless con `qa-users.json` y guarda o fusiona la sesión en `[ruta_local]/featuretest/.auth/storage-state.json`.
   - Códigos de salida: 2 = pide 2FA (pide el código a la usuaria), 3 = credenciales incorrectas.
   - En un ED pásale la URL del **panel** (`perfil.environments.previewUrl`), no `/es/login`: el script busca las etiquetas en inglés y falla con la ruta en español.
   - Cuando cambies de usuario, no mezcles sesiones de dos cuentas del mismo ED en el storage-state (el producto puede mandarte a `perfil.environments.lostSessionPath`). Quita las cookies de ese ED y vuelve a lanzar el script.
2. Con la sesión guardada, elige el motor de ejecución (ver «Motor de ejecución» abajo).

Si el login falla dos veces seguidas: informa al usuario y detén la ejecución.

### Motor de ejecución: MCP de Playwright o scripts

Los dos motores ejecutan los mismos escenarios. Si la usuaria no dice nada, usa los **scripts**: son más rápidos, permiten varios contextos a la vez (host + participantes de Play) y sirven para los 3 navegadores. Si pide el MCP, o quiere comparar, usa el MCP.

**A. Scripts Playwright (Node)**
- Usa `playwright-core` de `[ruta_local]/featuretest/.qa-login/node_modules`, la misma versión que el MCP, con `chromium.launch({channel:'chrome', headless:true})` y `newContext({storageState: '<featuretest>/.auth/storage-state.json'})`. También vale para Firefox y WebKit.
- Hay utilidades reutilizables en `[ruta_local]/featuretest/qa-lib/` (ver su README): `lib.js` (abrir el navegador, cerrar el banner de cookies, llamadas autenticadas a `api-`) y `live.js` / `session.js` (partidas de Play con host y participantes anónimos). Se configuran con la variable `QA_BASE=<URL del panel>`.
- Escribe los scripts de cada ejecución en el scratchpad, no en el repo, y guarda las capturas directamente en `execution-logs/<fecha>/screenshots/`.
- Con los scripts sí se pueden usar selectores DOM cuando no haya alternativa semántica (p. ej. las tarjetas del Home tienen `div id=<id>`). Aun así, prefiere los selectores por rol y por texto. Ojo: `hasText:'Ana'` no distingue mayúsculas y también casa con «See analysis», así que usa una regex.

**B. MCP de Playwright**
El MCP `playwright` arranca solo con `--headless`, sin `--storage-state`, así que **no carga la sesión** (tampoco tras `/mcp` → Reconnect). Para inyectarla sin que la contraseña pase por Claude:
1. Con un script Python, lee las cookies del dominio del entorno de `storage-state.json` y escribe `<repo>/.playwright-mcp/inject-session.js` con el contenido `async (page) => { await page.context().addCookies([...]); }`. `.playwright-mcp/` está excluido de git en `.git/info/exclude`.
2. Ejecuta `mcp__playwright__browser_run_code_unsafe` con `filename` apuntando a ese fichero y navega al panel para comprobar que la sesión está activa.
3. **Borra el fichero en cuanto termines.** Ten en cuenta que la respuesta del MCP repite el código ejecutado, así que las cookies quedan visibles en el transcript.
- Si tras un Reconnect da «Browser is already in use», queda un Chrome huérfano del MCP anterior: espera a que termine o pide permiso para cerrarlo.
- Las capturas del MCP solo se pueden escribir en sus allowed roots (el repo y `.playwright-mcp/`). Guárdalas con nombre relativo y muévelas con `mv` a `execution-logs/<fecha>/mcp/` al terminar.

**Comparar motores (cuando se pida):** repite con el MCP los Fail, los Retest que se puedan desbloquear y una muestra de los Pass. Guarda `comparativa-mcp.md` en la carpeta del log con la tabla `# | Caso | Scripts | MCP | Coincide | Nota` y sube a TestRail **solo los casos cuyo estado cambie**. Si un resultado cambia por un error de fixture (p. ej. el proyecto de prueba no cumplía la precondición), márcalo como Retest y explícalo en el comentario.


## FASE 3 — Ejecución de escenarios

### Bucle principal

Para cada escenario (en orden de archivo y aparición):

```
1. Log del inicio: "▶ Ejecutando: [nombre del escenario]" + marca de tiempo de inicio
2. Screenshot inicial del estado de la app
3. Para cada step del escenario:
   a. Interpreta el step según su keyword (Given/When/Then/And)
   b. Ejecuta la acción Playwright correspondiente
   c. Si el step es When: recoge las señales técnicas de consola y red (ver "Señales técnicas" más abajo)
   d. Verifica el resultado si el step es Then/And
   e. Si falla: espera 2s, reintenta una vez
   f. Si sigue fallando: screenshot de fallo, marca step como FAILED
   g. Si el step es FAILED: marca el escenario como FAILED, pasa al siguiente escenario
4. Si todos los steps pasan: marca el escenario como PASSED (o "PASSED con avisos" si hubo señales técnicas)
5. Marca de tiempo de fin → duración del escenario (se usa como `elapsed` si el origen es un Run de TestRail)
```

Si el escenario viene de un Run de TestRail, conserva junto al resultado su `testId` y `caseId` — se necesitan tal cual en la FASE 4 para reportar a TestRail.

### Cómo interpretar cada keyword

**`Given` — Precondición**

Establece el estado inicial. Verifica si ya se cumple antes de actuar.

- "el usuario está en [pantalla/URL]" → navega si hace falta, verifica con snapshot
- "el usuario ha iniciado sesión" → verifica estado de autenticación (ya hecho en FASE 2)
- "existe [recurso] con [condición]" → verifica o crea el estado necesario en la app
- "no hay [elemento]" → verifica ausencia en snapshot

Si la precondición no se puede establecer, marca el step como FAILED con el motivo.

**`When` — Acción del usuario**

Traduce la acción descrita a una operación Playwright:

| Tipo de acción en el step | Herramienta Playwright |
|---|---|
| "hace clic en [elemento]" | `mcp__playwright__browser_click` |
| "escribe / introduce [texto] en [campo]" | `mcp__playwright__browser_type` |
| "rellena el formulario con…" | `mcp__playwright__browser_fill_form` |
| "selecciona [opción] en [selector]" | `mcp__playwright__browser_select_option` |
| "sube el archivo [nombre]" | `mcp__playwright__browser_file_upload` |
| "pulsa la tecla [tecla]" | `mcp__playwright__browser_press_key` |
| "navega a / accede a [URL/pantalla]" | `mcp__playwright__browser_navigate` |
| "pasa el cursor sobre [elemento]" | `mcp__playwright__browser_hover` |
| "arrastra [elemento] a [destino]" | `mcp__playwright__browser_drag` + `mcp__playwright__browser_drop` |

Antes de cada `When`, toma un snapshot para localizar el elemento objetivo. Identifica elementos por:
1. Texto visible exacto del botón, link o label
2. Placeholder del campo de texto
3. Atributo `aria-label`
4. Descripción semántica de posición ("el primer campo", "el botón principal de la cabecera")

**Nunca uses selectores CSS, IDs del DOM o clases internas** — si no puedes localizar un elemento por contenido semántico, describe en el log qué buscabas y márcalo como FAILED.

**`Then` / `And` / `But` — Verificación**

Tras ejecutar la acción, toma snapshot y verifica el resultado esperado:

| Tipo de verificación | Cómo verificar |
|---|---|
| "ve el mensaje [texto]" | Busca el texto exacto o aproximado en el snapshot |
| "es redirigido a [pantalla]" | Verifica URL actual o título de la página |
| "el sistema muestra [elemento]" | Verifica presencia del elemento en el snapshot |
| "no puede ver / no aparece [elemento]" | Verifica ausencia en el snapshot |
| "el botón [X] está deshabilitado" | Busca el atributo `disabled` o estado ARIA en el snapshot |
| "recibe un email" | Marca como verificación manual pendiente — no es comprobable con browser |
| "[campo] muestra error" | Busca mensaje de error adyacente al campo en el snapshot |
| "la URL contiene [patrón]" | Verifica URL actual con `mcp__playwright__browser_evaluate` |

Si la verificación falla (el resultado esperado no aparece en el snapshot), marca el step como FAILED.

**Antes de dar Fail a un `Then` sobre un ajuste o una configuración** («se aplica…», «se guarda…», «muestra la opción elegida»), sal de esa pantalla y vuelve a entrar (recarga, o cierra y reabre el modal/panel) y vuelve a comprobarlo: muchas pantallas solo leen la configuración al abrirse. Si al volver ya está bien, es Pass y en `observed` lo dices («se ve tras volver a entrar; en la misma pantalla no se actualizaba»), porque eso puede ser un bug aparte que la usuaria decide si reportar. Si sigue mal, Fail con las dos capturas.

### Screenshots de evidencia

Captura screenshot obligatorio en estos momentos:
- **Al inicio de cada escenario** — estado de partida
- **Cuando un `Then` / `And` pasa** — evidencia del resultado correcto
- **Cuando cualquier step falla** — evidencia del estado en el momento del fallo

Guarda en: `[ruta_local]/featuretest/execution-logs/<YYYY-MM-DD_HH-MM-SS>/screenshots/`
Nombre: `<scenario-slug>-step<N>-<pass|fail>.png` en ejecución simple, o `<scenario-slug>-<navegador>-<viewport>-step<N>-<pass|fail>.png` (ver etiquetas de la matriz en FASE 2) cuando se ejecuta más de una combinación de navegador/viewport.

**Cada captura tiene que quedar asociada a su escenario en `report.json`** (en el `screenshot` del step o en la lista `screenshots` del escenario, con un pie que diga qué muestra). El informe REPORT-QA-AUTO de la FASE 5 se construye solo con esas asociaciones: una captura que está en la carpeta pero no en `report.json` no aparece en el informe, y un Pass sin captura sale marcado como «no se puede confirmar visualmente». Con los scripts, haz que el propio script escriba la ruta de cada captura en los datos del escenario.

Apunta también, en cada `Then`, **qué viste realmente** (campo `observed`: el texto del toast, la URL, el valor de la celda…). Es lo que permite a la usuaria comprobar que el Pass es un Pass de verdad y no un falso OK.

### Reintentos

Cuando un step falla por primera vez:
1. Espera 2s con `mcp__playwright__browser_wait_for` (la app puede estar cargando)
2. Toma snapshot actualizado
3. Reintenta el step exactamente una vez con el nuevo contexto
4. Si vuelve a fallar: screenshot + FAILED + continúa con el siguiente escenario

### Señales técnicas (consola y red)

Un escenario puede pasar visualmente y, aun así, esconder un fallo: una excepción JS, una request que da 500 y se reintenta por detrás, o un guardado que se envía dos veces. Por eso, **tras cada step `When`** (después de la acción y antes del `Then` siguiente) recoge:

1. `mcp__playwright__browser_console_messages` con `level: "error"` y `all: true`
2. `mcp__playwright__browser_network_requests` con `static: false`

Quédate solo con lo **nuevo desde la comprobación anterior**: compara con la última lista que viste en ese escenario. Si hubo navegación, la lista de red se reinicia, así que todo lo que aparezca es nuevo.

**Qué se registra como señal:**

| Señal | Severidad |
|---|---|
| Excepción JS no capturada tras la acción (`Uncaught`, `TypeError`, `ReferenceError`, `ChunkLoadError`, error de React) | alta |
| Request a la API propia del producto con respuesta **5xx** | alta |
| **Mutación duplicada**: el mismo `POST`/`PUT`/`PATCH`/`DELETE` a la misma URL disparado 2+ veces por una única acción del `When` | alta |
| Request a la API propia con **4xx** que el escenario no espera (un `@type-negative` que prueba un 403 sí lo espera) | media |
| Request a la API propia que no termina (pendiente o fallida por red) | media |

**Ignora el ruido de terceros**: analítica y tracking (Google, Amplitude, Segment, Hotjar, Facebook), Intercom, Sentry, LogRocket, extensiones del navegador, y los errores de consola que ya estaban antes del primer `When` del escenario. Los `warning` tampoco cuentan como señal.

**Cómo afecta al veredicto:**

- **Por defecto no cambia el Pass/Fail**: lo decide el `Then`. Un escenario con señales queda **"PASSED con avisos"** (sigue siendo Pass en TestRail) y las señales se reportan aparte.
- **Modo estricto**: si la usuaria lo pide ("modo estricto", "falla si hay errores de consola"), cualquier señal de severidad **alta** marca el step `When` como FAILED con la señal como motivo.
- Si el escenario ya ha FALLADO, incluye igualmente las señales del step que falló: suelen explicar la causa (p. ej. el `Then` no ve el toast porque la request dio 500).

Guarda cada señal con: step, tipo, severidad y detalle (método + URL sin query string + status, o el primer renglón del error de consola).

---

## FASE 3.5 — Comprobación y revisión de los Pass (antes de subir nada)

Un Pass que no lo es acaba como **Passed en TestRail** y nadie lo vuelve a mirar (registro «Lo que Claude no vio»: C-01, C-05 y C-07 se dieron por buenos con la captura o la descripción del fallo delante). Por eso, **antes de la FASE 4**, dos pasos obligatorios:

### 1. Comprobación determinista

```bash
python3 ~/.claude/skills/qa-auto/scripts/check_run.py <carpeta-del-log>
```

Compara `plan.json` con `report.json` y falla si: falta algún escenario o no tiene estado final; un Retest/Blocked/Skipped no tiene motivo; un Pass no tiene captura o le falta el `observed` en algún `Then`; o hay Pass sin revisar (paso 2). Avisa (sin bloquear) si un `observed` es casi una copia del texto del step. **Corrige lo que señale** (ejecuta lo que falte, completa motivos y evidencias) y vuelve a lanzarlo hasta que salga `✓ Todo cuadra`. No subas resultados a TestRail ni generes el informe con el script en rojo.

### 2. Revisión independiente de cada Pass

Quien ejecutó el escenario tiende a confirmar lo que esperaba ver. La revisión la hace **el agente `qa-revisor`** (herramienta `Agent`, `subagent_type: "qa-revisor"`, modo `PASS`; es de solo lectura y no ve esta conversación; si no está disponible, `general-purpose` con el mismo encargo), sin el contexto de la ejecución, en lotes de ~10 Pass (varios lotes en paralelo si hay muchos). A cada lote pásale, por escenario: el Gherkin completo, el `observed` de cada `Then`, las **rutas absolutas de sus capturas**, los comentarios/diseños relevantes de la tarea si los hay y, si `check.json` tiene un aviso sobre ese escenario («observed casi igual al step»), ese aviso. Encárgale:

> Eres QA revisando resultados de otra persona. Por cada escenario, **abre y mira cada captura** (herramienta Read sobre la imagen) y decide si la evidencia demuestra **cada** `Then`, no si el texto lo menciona. Desconfía especialmente de:
> - **P1** — lo observado repite el texto esperado o describe el comportamiento sin que la captura lo enseñe;
> - **P2** — la captura muestra otra cosa, un estado intermedio o el propio fallo (elementos tapados, solapados, cortados, sin scroll, dos mensajes distintos para lo mismo, textos sin traducir, valores imposibles como un rango 1–1);
> - **P3** — la precondición del `Given` no se cumplió o se cambió para poder seguir (otro usuario, otro plan, otro dato);
> - valores límite o casos que el `Then` pide y la captura no cubre (un solo elemento, vacío, máximo).
>
> **Antes de juzgar cada captura, describe en una frase lo que se ve en ella** sin mirar el `Then`; después compara esa descripción con lo esperado. Si no puedes leer alguna captura, di «revisión incompleta» para ese escenario.
>
> Devuelve por escenario `confirmado`, `dudoso` o `contradice`, con la descripción de la captura y una frase de por qué. Si no hay captura suficiente para un `Then`, es `dudoso`.

Aplica el veredicto en `report.json`, en el campo `verification: { "verdict": "confirmado|dudoso|contradice", "reason": "…" }` de cada Pass:

| Veredicto | Qué haces |
|---|---|
| `confirmado` | Sigue Pass. |
| `contradice` | Vuelve a mirar ese escenario tú misma (captura nueva si hace falta). Si el revisor tiene razón, pásalo a **Fail** con su motivo; si no, déjalo Pass y explica en `reason` por qué. |
| `dudoso` (o «revisión incompleta» que no se arregla relanzando el lote) | Repite el `Then` dudoso con una captura que lo enseñe de verdad (scroll, zoom al elemento, estado final). Si sigue sin poder demostrarse, márcalo **Retest** con `detail: "Pendiente de revisión QA: <motivo>"`. |

Después vuelve a lanzar `check_run.py`; cuando salga en verde, sigue con la FASE 4. En el resumen del chat di cuántos Pass se revisaron y cuántos cambiaron (p. ej. «Revisión de Pass: 42 confirmados · 3 → Retest · 1 → Fail»).

---

## FASE 4 — Reporte de resultados

### En el chat (al finalizar toda la ejecución)

Si se ejecutó la matriz de navegador/viewport (más de una combinación), añade primero una tabla resumen por combinación antes del desglose por escenario:

```
### 🖥️ Resumen por combinación
| Combinación | ✅ Passed | ❌ Failed | ⏭️ Skipped |
|---|---|---|---|
| Chrome @ 1440×900 | N | M | K |
| Firefox @ 1440×900 | N | M | K |
| Safari (WebKit) @ 1440×900 | N | M | K |
| Chrome @ 1024×768 | N | M | K |
```

Y en el desglose por escenario, indica la combinación entre paréntesis en el título, p. ej. `### ❌ [Nombre del escenario] — Firefox @ 1024×768`.

```
## 🧪 Resultados de ejecución — [Feature name]
📅 [fecha y hora]  🌐 [BASE_URL]  🧾 Run TestRail: [enlace, solo si aplica]

### Resumen
| | |
|---|---|
| ✅ Passed | N escenarios (de los cuales P con avisos ⚠️) |
| ❌ Failed | M escenarios |
| ⏭️ Skipped (@manual) | K escenarios |
| 🚫 No ejecutable (sin escenario BDD) | J casos — solo si el origen es un Run de TestRail |
| **Total** | **N+M+K(+J)** |

---

### ✅ [Nombre del escenario pasado]
| Step | Resultado |
|---|---|
| Given [paso] | ✅ |
| When [paso] | ✅ |
| Then [paso] | ✅ |

---

### ✅⚠️ [Nombre del escenario pasado con avisos]
| Step | Resultado |
|---|---|
| Given [paso] | ✅ |
| When [paso] | ✅ ⚠️ |
| Then [paso] | ✅ |

⚠️ Señales técnicas:
| Step | Señal | Severidad | Detalle |
|---|---|---|---|
| When [paso] | Mutación duplicada | alta | `POST /api/projects/save` ×2 en un solo clic |

---

### ❌ [Nombre del escenario fallido]
| Step | Resultado | Detalle |
|---|---|---|
| Given [paso] | ✅ | |
| When [paso] | ❌ FAILED (retry) | Elemento "[texto buscado]" no encontrado en el snapshot |
| Then [paso] | ⏭️ skipped | |

📸 Screenshot: `screenshots/nombre-step2-fail.png`
```

Si el escenario fallido tuvo señales técnicas, añade la misma tabla "⚠️ Señales técnicas" debajo del screenshot.

Al final del reporte, si hubo señales de severidad **alta**, añade una sección "⚠️ Señales técnicas a revisar" con una línea por señal (escenario + detalle): son candidatas a bug aunque el escenario haya pasado. Cierra con una línea que no bloquea: "Si quieres, las paso a `/report-bug`". No las conviertas sin que lo pida.

Si hay escenarios `@manual` saltados, lista sus nombres al final en una sección "⏭️ Skipped (@manual)".

Si el origen fue un Run de TestRail, añade al final una sección "🧾 TestRail" indicando cuántos resultados se subieron, cuántos casos quedaron sin tocar por falta de escenario BDD, y el enlace al run.

### En disco

Crea la carpeta de log antes de empezar la ejecución (así puedes guardar screenshots durante la misma):

```
[ruta_local]/featuretest/execution-logs/<YYYY-MM-DD_HH-MM-SS>/
├── report.md        ← reporte completo en markdown
├── report.json      ← datos estructurados
└── screenshots/     ← capturas de evidencia
```

**Estructura de `report.json`:**

```json
{
  "timestamp": "YYYY-MM-DDTHH:MM:SS",
  "environment": "https://...",
  "envType": "ED | staging | production (el ENV_TYPE de la FASE 1)",
  "qa": "perfil.people.me.name (autora del informe)",
  "feature": "Nombre de la feature (da nombre al informe REPORT-QA-AUTO)",
  "ticket": "TASK-123",
  "scope": "Una o dos frases: qué se ha probado y con qué alcance",
  "verdict": "Una frase con el resultado global y lo más importante que ha fallado",
  "user": "owner-corp · owner",
  "engine": "Scripts Playwright (Chrome headless)",
  "matrix": ["Chrome @ 1440x900"],
  "duration": "18m",
  "notTested": ["Lo que se quedó fuera y por qué"],
  "notes": ["Incidencias de la ejecución: fixtures, flags, cambios de usuario…"],
  "cleanup": [{ "what": "Proyecto de pruebas", "detail": "<id>" }],
  "notRunnable": [{ "caseId": 123457, "reason": "sin escenario BDD" }],
  "testrailRun": { "runId": 12345, "url": "<perfil.tools.testcases.url>/index.php?/runs/view/12345" },
  "summary": {
    "total": 0,
    "passed": 0,
    "failed": 0,
    "skipped": 0,
    "notRunnable": 0
  },
  "scenarios": [
    {
      "feature": "Feature name",
      "scenario": "Scenario name",
      "tags": ["@priority-high", "@type-functional"],
      "browser": "chrome",
      "viewport": "1440x900",
      "status": "passed",
      "detail": "Resumen de una línea de lo que se comprobó o de por qué falló",
      "elapsed": "45s",
      "testrail": { "testId": 987654, "caseId": 123456, "resultPosted": true },
      "startScreenshot": "screenshots/escenario-step0-start.png",
      "screenshots": [
        { "file": "screenshots/escenario-extra.png", "caption": "Qué muestra la captura", "result": "pass" }
      ],
      "steps": [
        {
          "keyword": "Given",
          "text": "el texto del paso",
          "status": "passed",
          "error": null,
          "screenshot": null
        },
        {
          "keyword": "Then",
          "text": "ve el mensaje 'Guardado'",
          "status": "passed",
          "observed": "Toast «Changes saved» visible 3 s",
          "error": null,
          "screenshot": "screenshots/escenario-step3-pass.png"
        },
        {
          "keyword": "When",
          "text": "el texto del paso",
          "status": "failed",
          "error": "Elemento 'Guardar cambios' no encontrado en el snapshot",
          "screenshot": "screenshots/escenario-step2-fail.png"
        }
      ],
      "signals": [
        {
          "step": 2,
          "type": "duplicate-mutation",
          "severity": "high",
          "detail": "POST /api/projects/save x2 en un solo clic"
        }
      ]
    }
  ]
}
```

`signals` es una lista vacía si el escenario no tuvo señales técnicas. Valores de `type`: `js-exception`, `http-5xx`, `http-4xx`, `duplicate-mutation`, `request-failed`. `status` es `"passed"` también para los escenarios con avisos; la presencia de `signals` es lo que los distingue.

`status` admite `passed`, `failed`, `retest`, `blocked`, `skipped` (y en mayúsculas `PASS`/`FAIL`/`RETEST`, que el generador normaliza). Los campos de cabecera (`feature`, `scope`, `verdict`, `user`…) y `detail`/`observed`/`screenshots` por escenario no son opcionales en la práctica: sin ellos el informe REPORT-QA-AUTO sale pobre y no sirve para confirmar los resultados.

`testrailRun` y el campo `testrail` por escenario solo se incluyen cuando el origen de la ejecución fue un Run de TestRail; en cualquier otro caso se omiten. `browser` y `viewport` por escenario solo se incluyen cuando se ejecutó la matriz de navegador/viewport de FASE 2 (más de una combinación); en ejecución simple se omiten.

### En TestRail (solo si el input fue un Run de TestRail)

Al terminar la ejecución de **todos** los escenarios del run, sube los resultados con **una sola llamada** a `mcp__testrail__addResultsForCases(runId, results[])` (batch — evita una llamada por caso).

Para cada escenario ejecutado (no para los `@manual` ni para los casos sin el campo de escenario BDD, que se dejan `Untested` en TestRail), construye una entrada:

```json
{
  "caseId": 123456,
  "statusId": 1,
  "comment": "[Nombre del escenario]\n\nGiven [paso] - OK\nWhen [paso] - OK\nThen [paso] - OK\n\nEjecutado contra: https://mi-pr-123.preview.example.com",
  "elapsed": "45s",
  "version": "https://mi-pr-123.preview.example.com"
}
```

- `statusId`: **1 (Pass)** si el escenario terminó PASSED, **5 (Fail)** si terminó FAILED. Usa **4 (Retest)** para los escenarios que acabaron en `retest` (no se pudieron ejecutar, `@manual` que no se pudo intentar, o un Pass que la revisión de la FASE 3.5 no pudo confirmar). No uses 2 (Blocked) salvo que la usuaria lo pida. Si se ejecutó la matriz de navegador/viewport, el resultado subido es único por caso: **Pass** solo si pasó en **todas** las combinaciones ejecutadas, **Fail** si falló en alguna.
- `comment`: resume los steps igual que en el reporte de chat (keyword + texto + resultado). **Sin emojis ni caracteres fuera de Latin-1**: el MCP de TestRail los guarda como `\uXXXX` literal. Usa marcadores de texto (OK / FALLA / NO EJECUTADO / AVISO); las tildes, la ñ y «» sí salen bien. Si falló, incluye el detalle del fallo (qué no se encontró/verificó) y menciona la ruta del screenshot de evidencia — TestRail no permite adjuntar el archivo local directamente vía este MCP, así que basta con la ruta en texto. Si se ejecutó la matriz, desglosa el resultado por combinación en el comentario (ej. "Chrome @ 1440×900 - OK / Firefox @ 1440×900 - FALLA (ver detalle) / Safari (WebKit) @ 1440×900 - OK"), no subas solo el agregado.
- Si el escenario tuvo señales técnicas, añádelas al final del `comment` en un bloque `AVISO - Señales técnicas:` con una línea por señal (step, tipo, severidad, detalle). El `statusId` no cambia por ellas, salvo en modo estricto.
- `elapsed`: duración del escenario en formato `Xm Ys` o `Ns`.
- `version`: usa el `BASE_URL` contra el que se ejecutó, para dejar constancia del entorno.

Casos sin escenario BDD ejecutable: no generan entrada de resultado (quedan como estaban en TestRail). Menciónalos en el reporte de chat como "no actualizados en TestRail — sin escenario BDD".

Tras la llamada, confirma en el chat cuántos resultados se subieron a TestRail y enlaza el run: `<perfil.tools.testcases.url>/index.php?/runs/view/<runId>`.

Si `addResultsForCases` falla (p. ej. run cerrado), informa el error tal cual lo devuelve TestRail — no reintentes automáticamente ni cambies de run.

---

## FASE 5 — Informe REPORT-QA-AUTO (siempre)

Toda ejecución termina con un artefacto llamado **`REPORT-QA-AUTO <nombre de la feature>`**, además de los resultados en TestRail. Sirve para que la usuaria revise qué se ha probado y vea las capturas de lo que ha salido bien y de lo que ha salido mal, y así pueda confirmar que los resultados son correctos. Se genera siempre, sin preguntar: también si todo pasa, si el origen no es TestRail, o si la ejecución se cortó a medias (en ese caso, con lo que haya y diciéndolo en `notes`). Va **después** de subir a TestRail, para que el informe recoja si cada resultado se subió.

El diseño es el mismo que el de los informes de qa-exploratorio (sistema `qa-artefact`: IBM Plex, tokens con dark-mode, capturas incrustadas con lightbox). No lo maquetes a mano: lo genera un script.

1. **Completa `report.json`** con los campos de cabecera (`feature`, `ticket`, `scope`, `verdict`, `user`, `engine`, `duration`, `notTested`, `notes`, `cleanup`, `notRunnable`) y, por escenario, `scenario`, `detail`, `observed` en los `Then` y las capturas asociadas (ver FASE 3). `feature` es el nombre de la feature que se ha probado (el `Feature:` del Gherkin, o el nombre del run/ticket si hay varias). Nada inventado: lo que no sepas, déjalo fuera.
2. **Genera el HTML**:
   ```bash
   python3 ~/.claude/skills/qa-auto/scripts/build_report.py <carpeta-del-log> [--feature "Nombre"]
   ```
   Escribe `<carpeta-del-log>/REPORT-QA-AUTO-<feature-slug>.html` con las capturas comprimidas (`sips`) e incrustadas, y devuelve un JSON con el tamaño, los recuentos, las capturas que no encontró (`missingScreenshots`) y los escenarios sin captura (`scenariosWithoutScreenshots`). Si alguna lista no está vacía, corrige las rutas en `report.json` y vuelve a generarlo; si de verdad no hay captura, dilo en el resumen del chat.
3. **Publica** con la herramienta `Artifact` (`file_path` = el HTML generado, `icon: "checklist"`, `description` con feature, entorno y recuento Pass/Fail). El título de la página ya es `REPORT-QA-AUTO <feature>`. Si en esta misma conversación se repite la ejecución de la misma feature, vuelve a publicar el mismo fichero para mantener la URL; una ejecución nueva en otra conversación crea un artefacto nuevo.
   - Si el JSON devuelve `externalShots: true` (no cabía en 16 MB), las capturas están en `report-qa-auto-shots/` y el mapa en `files-map.json`: publica pasando ese mapa en `files` (máx. 255 ficheros por publicación; si hay más, publica en varias tandas a la misma `url`).
4. **Apunta el informe en la tarea QA, siempre y sin preguntar.** La tarea QA es la de la lista `perfil.qa.qaTask.list` enlazada a la tarea de desarrollo (ver FASE 1, paso 3). Léela con `clickup_get_task` (`include: ["description"]`) y reescribe la descripción con `clickup_update_task` (`markdown_description`), conservando todo lo que ya tiene. Añade estas líneas justo debajo de «🗄️ TestRail»:
   - `🧪 Run: [R<runId> — qa-auto <dd/mm> (N Pass · M Fail · K Retest)](<url del run>)`, solo si hay run de TestRail.
   - `📊 Informe qa-auto: [REPORT-QA-AUTO <feature>](<url del artefacto>)`.
   Si el campo 💽 ED está vacío, rellénalo con la `BASE_URL`. Si ya hay una línea 📊 de una ejecución anterior, añade la nueva debajo, sin borrar la anterior. Si no encuentras tarea QA, dilo en el resumen del chat.
5. **En el chat**, cierra con el enlace al artefacto y una línea: «Revisa el informe y marca cada caso como Correcto o Incorrecto. Con "Copiar incorrectos" puedes pegarme la lista y corrijo TestRail».

Qué contiene el artefacto (lo hace el script, no hace falta tocarlo):
- Cabecera con entorno, usuario, motor, navegador, run de TestRail y duración; resumen (`verdict`) y tarjetas Pass / Pass con avisos / Fail / Retest / Saltados / Total.
- «Qué se ha probado»: tabla por bloque funcional, «Sin probar» y notas de la ejecución.
- Escenarios agrupados (Fallidos → Retest → Pass con avisos → Pass → Saltados), cada uno con enlace al caso de TestRail, pasos con lo observado, señales técnicas y capturas (OK / Fallo / Inicio). Cada grupo es plegable (clic en su cabecera): Fallidos sale abierto y el resto plegado; los filtros, el buscador y «Desplegar todo» abren los grupos con resultados. Dentro, los fallidos salen desplegados.
- Barra de revisión fija: botones **Correcto / Incorrecto** por escenario (con nota si es incorrecto), progreso de la revisión, filtros (Fail, Pass, Sin revisar, Incorrectos…), buscador y «Copiar incorrectos». La revisión se guarda en el `localStorage` del navegador de quien revisa.

**Cuando la usuaria pegue la lista de incorrectos**: corrige el resultado de esos casos en TestRail (`addResultsForCases`, con un comentario que diga que lo corrige la revisión de QA), regenera y republica el informe con el estado corregido, y ofrece añadir los falsos OK al registro «Lo que Claude no vio».

---

## Casos especiales

| Situación | Cómo actuar |
|---|---|
| `Scenario Outline:` con `Examples:` | Expande cada fila como escenario independiente; sustituye `<variable>` con los valores de la fila |
| Step con datos de prueba genéricos ("un email válido") | Usa datos sensatos (`test+qa@example.com`) y menciona cuáles usas en el log |
| Step verifica recepción de email | Marca como `manual-check` en el log: "Verificación de email no automatizable — comprobar manualmente" |
| Step accede a API o backend directamente | Usa `mcp__playwright__browser_network_requests` para verificar que la request se realizó |
| Escenario `@manual` | Sáltalo, márcalo como `skipped` con el motivo "marcado como @manual" |
| La app tiene datos sucios de una ejecución anterior | Advierte al usuario si detectas estado que puede interferir (ej. ya existe el recurso que el test intenta crear) |
| Usuario pide probar en "Safari" | Recuerda que se usa el motor WebKit (servidor `mcp__playwright-webkit__*`) como aproximación — Playwright no automatiza Safari real. Refleja esto en el reporte como "Safari (WebKit)" |
| Un servidor MCP de la matriz (`playwright-firefox` / `playwright-webkit`) no responde o falla al arrancar | Avisa al usuario, marca esa combinación como no ejecutada en el resumen ("🚫 Firefox @ 1440×900 — servidor MCP no disponible") y continúa con el resto de combinaciones |
| Múltiples features | Ejecuta feature a feature en orden, mostrando resultado parcial entre features sin esperar confirmación |
| Timeout / página no responde | Tras 10s de espera sin cambios en el snapshot, marca el step como FAILED con "Timeout esperando respuesta de la app" |
| Run de TestRail cerrado (`is_completed: true`) | Avisa antes de ejecutar; si el usuario confirma, ejecuta igual pero avisa de que la subida de resultados puede ser rechazada por TestRail |
| Caso del run sin el campo de escenario BDD | No se ejecuta ni se reporta a TestRail; se lista en el reporte como "no ejecutable — sin escenario BDD" |
| Caso del run con el campo de escenario BDD mal formado (no es el `[{"content":"..."}]` esperado) | Trátalo igual que "sin escenario BDD ejecutable" y anótalo en el reporte con el motivo |
