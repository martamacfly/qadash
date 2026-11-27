---
name: ready-for-qa
description: >
  Arranca el QA de una tarea de punta a punta a partir de una tarea de ClickUp (URL o ID, p.ej.
  TASK-123): encadena /create-task-qa para crear la tarea de QA en la lista de QA del perfil, luego /qa
  con la información de esa tarea para generar los test cases BDD e importarlos a TestRail, apunta
  el link de TestRail en la tarea QA y, al final, abre en Chrome las pestañas con todo lo necesario
  para probar: la tarea original, el índice de entornos por PR, la PR, el ED, el diseño (Figma o Claude Design),
  la tarea QA creada y la sección de TestRail con los casos generados. Úsala cuando la usuaria invoque /ready-for-qa o pida cosas como
  "arranca el QA de esta tarea", "prepárame todo el QA de TASK-123", "crea la tarea de QA y los
  tests de esta tarea", "monta el QA completo de esto", "de esta tarea a TestRail y ábreme las
  pestañas", aunque no nombre la skill. NO usar si solo quiere la tarea QA (eso es /create-task-qa)
  o solo los tests (eso es /qa).
---

# ready-for-qa — de una tarea a todo el QA montado

La usuaria te pasa una tarea (normalmente la tarea de desarrollo, del proyecto
`perfil.tools.tracker.devProject`). Tu trabajo es encadenar las skills que ya existen en lugar de
rehacer su trabajo, **preguntando lo mínimo**.

**Perfil de equipo.** Los datos del equipo (listas, equipos, proyecto de TestRail, repo, entornos) no
están en esta skill: salen del perfil de equipo, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`.
Léelo al empezar. Aquí, `perfil.<clave>` es un valor de ese fichero. Si falta una clave que necesitas,
dilo y pregunta el valor una vez; no lo inventes.

```
Tarea origen (+ sección de TestRail opcional en la invocación)
  1. Lectura única de la tarea + deducción de todo lo que se pueda
  2. Ficha + UNA sola pregunta (ID de sección y lo que no se haya podido deducir)
  3. /create-task-qa  → tarea de QA (`perfil.qa.qaTask.title`) en `perfil.qa.qaTask.list`
  4. /qa              → .feature + importación a TestRail (sin aprobación intermedia)
  5. Enlazar TestRail en la tarea QA
  6. Pestañas en Chrome (grupo con la extensión; ventana nueva desde QAdash)
  7. Resumen final
```

Que la usuaria invoque esta skill cuenta como invocación de `/create-task-qa` y `/qa`: llámalas con
la herramienta `Skill` y sigue sus instrucciones y reglas duras, con una diferencia: **todo lo que
esas skills preguntarían ya está resuelto en la ficha del paso 2**, así que no vuelven a preguntar
nada. A partir de la respuesta del paso 2 el flujo corre solo hasta el resumen final.

Ejemplos de invocación: `/ready-for-qa TASK-123`, `/ready-for-qa TASK-123 sección 456789`.

## 1. Leer la tarea una sola vez y deducir

Si no hay tarea en el mensaje, pídela (URL `app.clickup.com/t/...` o ID con el formato `perfil.qa.taskId`).

Lee la tarea padre con `mcp__clickup__clickup_get_task` (`include: ["description", "subtasks",
"custom_fields", "git_links", "attachments"]`), todas sus subtareas en paralelo (recursivo), los comentarios
(con sus hilos) y los adjuntos (descárgalos y míralos: diseños, capturas, documentos) de las
que tengan contenido funcional — exactamente como describe la FASE 0 de `/qa` para tareas de
ClickUp. Hacerlo aquí una vez evita que `/create-task-qa` y `/qa` lean lo mismo dos veces.

Rellena la ficha de trabajo (en tu contexto):

| Clave | Qué es | Cómo se obtiene |
|---|---|---|
| `origen` | `custom_id`, nombre y URL de la tarea | tarea padre |
| `equipo` + `lt` | Equipo para el título y LT de TestRail | `folder.name` de la tarea → `perfil.teams[].folders`; el LT es `perfil.teams[].testcases.lt` |
| `hu` | HU / requisitos / criterios | descripción + subtareas + comentarios |
| `pr` | URLs `github.com/.../pull/N` | `git_links`, descripción, subtareas, comentarios; si no, `gh pr list --repo <perfil.product.repo.github> --search "<custom_id>" --state all --json url,title` |
| `ed` | URL del entorno dinámico | descripción, subtareas, comentarios, cuerpo/comentarios de la PR (`gh pr view <n> --json body,comments`) |
| `diseno` | Figma (`figma.com/design|proto|board|make/...`) o Claude Design (`claude.ai/design/...`, o un artifact de `claude.ai` que sea el diseño) | cualquier sitio |
| `ff` | feature flag | cualquier sitio; también nombres `FEAT_…`/`LTx_…` en la PR. Si no hay, `NO` |
| `role` | Role de TestRail | ALL, salvo que la HU limite a EDU o CORP |
| `seccion` | ID de sección de TestRail | solo si viene en la invocación |

Puede haber varias PRs o varios diseños: guárdalos todos. No inventes enlaces: si algo no aparece,
queda vacío y sale como pendiente en el resumen. **No preguntes por PR, ED, índice de entornos ni diseño.**

## 2. Ficha + una sola pregunta

Enseña la ficha en un bloque corto y haz **una única pregunta** con todo lo que falte:

```
TASK-123 · <nombre>
Equipo: Tracking (carpeta "Equipo Tracking")  ·  Role: ALL  ·  FF: NO
PR #1234 · ED: — · Diseño: Figma ✅
TestRail: proyecto <perfil.tools.testcases.defaultProject> → ¿ID de sección?
```

Qué entra en la pregunta (solo lo que aplique):
- **ID de sección de TestRail**, salvo que viniera en la invocación. Es la regla dura de `/qa`: nunca
  la elijas tú ni crees secciones. Si crees que hace falta una nueva, dilo en este mismo mensaje.
- **Equipo**, solo si la carpeta no está en la tabla de equipos.
- **Contradicciones directas entre fuentes** que cambien varios escenarios (FASE 1 de `/qa`). Para
  detectarlas antes, haz el análisis de FASE 0–1 de `/qa` en este paso.

Si no falta nada (la sección venía en la invocación, el equipo se dedujo y no hay contradicciones),
**no preguntes nada** y sigue directo.

La usuaria puede corregir cualquier valor de la ficha en su respuesta; si no lo hace, vale lo deducido.

## 3. Crear la tarea QA con /create-task-qa

Invoca `Skill(create-task-qa)` pasándole la tarea origen y la ficha. Sin preguntas:

- Rellena 💻 (la tarea de desarrollo, `perfil.tools.tracker.devProject`), 📖 HU, 😼 PR, 💽 ED, 🪅 Figma (aquí va también el link de Claude Design
  si es el diseño) y FF con la ficha. No repitas lecturas.
- Equipo = el de la ficha. Asignada siempre a la usuaria. Sin preview: créala directamente.
- Respeta su creación en dos pasos (sin estado → `to-do`) y el link nativo con la tarea origen.

Guarda `tarea_qa` = id + URL devueltos.

## 4. Generar los tests con /qa

Invoca `Skill(qa)` con la tarea origen como input principal, más los enlaces de diseño de la ficha.
Sin preguntas:

- FASE 0–1: reutiliza lo del paso 1–2; solo procesa lo que falte (Figma con el MCP de Figma, Claude
  Design con `Artifact` action `read`). Gaps → `# Assumption:` + categoría C de FASE 7.
- FASE 3: proyecto `perfil.tools.testcases.defaultProject`, `lt` y `role` de la ficha, Labels solo si el proyecto está en `perfil.tools.testcases.fields.labels.projects`,
  **URL de la tarea** (`perfil.tools.testcases.fields.taskUrl`) = URL de la tarea origen.
- FASE 5: aprobación automática → escribe los .feature e importa directamente a la `seccion` de la
  ficha (no preguntes "¿importar?").
- FASE 6 e importación con sus reglas duras; FASE 7 (auditoría) al final, como siempre.

Guarda `testrail` = proyecto, sección y rango de IDs de casos creados (`C…–C…`).

## 5. Enlazar TestRail en la tarea QA

Con la sección de destino, obtén su `suite_id` con `mcp__testrail__getSection` (una sola sección,
por ID: es la sección que la usuaria dio en el paso 2) y construye:

`<perfil.tools.testcases.url>/index.php?/suites/view/<suite_id>&group_id=<section_id>`

Lee la descripción actual de la tarea QA (`clickup_get_task`, `include: ["description"]`) y
actualízala con `clickup_update_task` (`markdown_description`) cambiando solo la línea
`🗄️ TestRail (test created):` por un link inline `[Sección <id> · C…–C…](url)`. Mantén el resto del
texto idéntico. Si la importación no se hizo, salta este paso y dilo en el resumen.

## 6. Pestañas en Chrome (al final)

Las pestañas se abren cuando ya existe todo, de una vez, para que la usuaria tenga el "puesto de
trabajo" listo. Orden (salta las que no existan, nunca abras una vacía):

1. Tarea origen (ClickUp)
2. Índice de entornos por PR — `perfil.environments.previewIndex.url` (si el perfil lo tiene)
3. PR(s) de GitHub
4. ED
5. Diseño(s): Figma y/o Claude Design
6. TestRail — la sección con los casos generados (la URL del paso 5). Si no hubo importación, no se abre.
7. Tarea QA creada (siempre la última)

Hay dos formas de abrirlas, según dónde se ejecute la skill:

**A. Desde Claude Code con la extensión de Chrome** (las herramientas `mcp__claude-in-chrome__*`
están disponibles): carga en una sola `ToolSearch` `tabs_context_mcp`, `tabs_create_mcp` y
`navigate`.
1. `tabs_context_mcp` con `createIfEmpty: true` → crea el grupo de pestañas de Claude y devuelve
   una pestaña vacía; úsala para la primera URL.
2. Para cada URL siguiente: `tabs_create_mcp` + `navigate`.

El nombre y color del grupo los pone la extensión; no se pueden cambiar desde aquí.

**B. Desde QAdash (o cualquier sesión sin la extensión de Chrome):** no se puede crear un grupo de
pestañas, así que abre las URLs directamente, todas juntas en una ventana nueva de Chrome, para que
la usuaria las agrupe ella con un clic (seleccionar las pestañas → «Añadir pestañas a grupo nuevo»):

```bash
open -na "Google Chrome" --args --new-window "<url1>" "<url2>" ...
```

Pasa las URLs en el orden de arriba, cada una entre comillas, en una sola llamada. Si no hay
herramientas de Chrome, ve directo a esta opción sin intentar la A.

En ambos casos: las pestañas son para la usuaria, **no las cierres** (excepción explícita a "cierra
las pestañas que abras") y no interactúes con las páginas, solo ábrelas. Si falla la apertura, no
reintentes en bucle: da la lista de URLs en el resumen para que las abra ella.

## 7. Resumen final

Cierra con un bloque corto:

```
✅ QA arrancado para [TASK-123](url origen)
- Tarea QA: [<título de la tarea QA>](url)
- Tests: N casos en TestRail, sección <id> (C…–C…) · .feature en <ruta>
- Pestañas abiertas: origen, índice de entornos, PR #N, ED, Figma, TestRail, tarea QA
- Deducido: equipo <X> (carpeta …), Role <Y>
- Pendiente: <lo que faltó: sin ED, sin diseño, gaps de FASE 7 a decidir…>
```

Los enlaces a tareas de ClickUp, siempre inline con el nombre como texto.

## Si algo falla a mitad

Cada paso deja algo creado en sistemas compartidos, así que no repitas un paso que ya funcionó:

- Si `/create-task-qa` ya creó la tarea y luego falla algo, no la vuelvas a crear; sigue con su id.
- Si `/qa` se queda sin importar (la usuaria lo para, o TestRail falla), la tarea QA ya existe:
  salta el paso 5, abre igualmente las pestañas y deja el pendiente claro en el resumen.
- Si la usuaria quiere parar después de un paso, para ahí y resume lo que quedó hecho.
