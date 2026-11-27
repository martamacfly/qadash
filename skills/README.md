<!-- Índice de skills. Si añades, renombras o cambias una skill, actualiza este fichero (ver "Añadir o actualizar una skill"). -->

# 🧪 QA Skills

Las skills de Claude Code para el día a día de QA: de requisitos, diseño o código a **`.feature`** en Gherkin, ejecución en vivo contra entornos reales, testing exploratorio, auditorías de accesibilidad y rendimiento, gestión de tareas y del sprint en ClickUp, el informe del release y el registro de dev-support.

¿Usas una skill que no está aquí? Añádela: el proceso está en [Añadir o actualizar una skill](#-añadir-o-actualizar-una-skill).

**Índice**

| Categoría | Skills |
|---|---|
| [01 · Generación de test cases](#01--generación-de-test-cases) | [ready-for-qa](#ready-for-qa) · [qa](#qa) · [d2t](#d2t) · [qa-code](#qa-code) · [qa-regresion](#qa-regresion) · [qa-drift](#qa-drift) |
| [02 · Estrategia & diseño](#02--estrategia--diseño-de-qa) | [qa-analitico](#qa-analitico) · [pm-user-stories](#pm-user-stories) |
| [03 · Ejecución en vivo](#03--ejecución-en-vivo) | [qa-auto](#qa-auto) · [accessibility-check](#accessibility-check) · [performance-check](#performance-check) · [qa-exploratorio](#qa-exploratorio) (antes dogfood) |
| [04 · Tareas & sprint](#04--tareas--sprint) | [create-task-qa](#create-task-qa) · [report-bug](#report-bug) · [bug-clickup-finder](#bug-clickup-finder) · [clickup-sprint-qa](#clickup-sprint-qa) · [clickup-release-doc-qa](#clickup-release-doc-qa) · [clickup-task-creator](#clickup-task-creator) · [new-task](#new-task) |
| [05 · Soporte & reporting](#05--soporte--reporting) | [dev-support](#dev-support) · [clickup-report-qa](#clickup-report-qa) · [qa-artefact](#qa-artefact) |
| [06 · Desarrollo](#06--desarrollo) | [fix-bug](#fix-bug) |
| [07 · Mantenimiento](#07--mantenimiento) | [qa-evals](#qa-evals) |

[📦 Instalación](#-instalación) · [➕ Añadir o actualizar una skill](#-añadir-o-actualizar-una-skill)


---

## 01 · ✦ Generación de test cases

De requisitos, diseño, código o del estado ya existente en TestRail, a escenarios BDD en Gherkin listos para importar. Los `.feature` se guardan en `[ruta_local]/featuretest/`.

### ready-for-qa

`CLICKUP → TESTRAIL`

Arranca el QA de una tarea de punta a punta: de una tarea de ClickUp (URL o ID) a la tarea de QA en la lista de QA del perfil, los test cases BDD importados a TestRail, el enlace de TestRail apuntado en la tarea QA y las pestañas de Chrome con todo lo necesario para probar. Encadena `create-task-qa` y `qa` sin rehacer su trabajo.

**Pasos**
1. Lee una sola vez la tarea, sus subtareas y comentarios, y deduce equipo (por la carpeta de ClickUp), HU, PR, ED, diseño, FF y Role.
2. Enseña una ficha con lo deducido y hace **una sola pregunta**: el ID de sección de TestRail (ninguna si va en la invocación, p. ej. `/ready-for-qa TASK-123 sección 456789`).
3. Crea la tarea QA con `create-task-qa` (asignada a quien la lanza, sin vista previa).
4. Genera e importa los tests con `qa` (proyecto 8, aprobación automática), con la auditoría de gaps al final.
5. Apunta el enlace de la sección de TestRail en la tarea QA.
6. Abre en Chrome: tarea origen, índice de entornos por PR, PR, ED, diseño, la sección de TestRail y, la última, la tarea QA. Con la extensión de Chrome las agrupa; desde QAdash las abre en una ventana nueva.

**Cuándo:** `/ready-for-qa`, "arranca el QA de esta tarea", "prepárame todo el QA de TASK-123"
> ⚠️ **No usar si:** solo quieres la tarea QA → `create-task-qa`; solo los tests → `qa`

### qa

`INPUT MIXTO`

Combina requisitos (fuente de verdad funcional) y diseño (estados visuales y edge cases). Detecta gaps, genera User Stories si faltan y produce `.feature` con Gherkin + ISTQB. Si le das una **tarea de ClickUp**, recorre todo su árbol de subtareas y comentarios buscando requisitos. Antes de enseñarte nada hace dos revisiones: su propio segundo pase de cobertura y una **revisión adversaria** a cargo de un subagente que no ha visto su análisis. Al final audita qué le falta al PRD.

**Pasos**
1. Detecta y extrae cada input (requisito, US, Figma, URL, captura, HTML…). Con ClickUp: lee la tarea padre, todas sus subtareas (en profundidad) y los comentarios, y procesa también los enlaces que encuentre.
2. Cruza requisitos y diseño: requisitos manda en lo funcional, diseño en estados visuales y edge cases.
3. Resuelve los gaps con asunciones documentadas (`# Assumption:`) que pasan a la auditoría final; solo pregunta si dos fuentes se contradicen.
4. Genera User Stories si no existían y deduce los metadatos de TestRail (proyecto 8, LT por el equipo de la tarea, Role ALL, sin Labels en el proyecto 8).
5. Produce los `.feature` en Gherkin con criterio ISTQB y tags obligatorios (incluye `@type-responsive` + dispositivo cuando aplica).
6. Segundo pase de analista, silencioso: revisa la cobertura y añade los escenarios que falten.
7. Revisión adversaria con contexto limpio: un subagente recibe solo la fuente, las asunciones y los escenarios, y busca lo que falta, lo que contradice la fuente, los Then ambiguos y los duplicados. Cada hallazgo se contrasta con la fuente antes de aplicarlo.
8. Escritura en disco sin pedir aprobación.
9. Importación a TestRail en la sección que des; si no la diste, es la única pregunta (o `no` para no importar). Nunca crea secciones.
10. Auditoría final de gaps del PRD, solo lectura: corner cases no cubiertos, tests recomendados y requisitos ausentes o ambiguos.

**Acepta:** brief, US, criterios de aceptación, URLs, Figma/FigJam, capturas, HTML, tareas de ClickUp

### d2t

`DISEÑO`

*Design to tests*: transforma cualquier diseño en test cases BDD listos para TestRail. Usa el MCP de Figma si el input es una URL de Figma, WebFetch para otras URLs y análisis visual directo para imágenes.

**Pasos**
1. Detecta el tipo de input (Figma, otra URL, captura, HTML, wireframe, US o criterios) y extrae el diseño.
2. Análisis visual: pantallas, componentes, estados y flujos.
3. Genera las User Stories como artefacto intermedio.
4. Recoge los metadatos de TestRail (labels vía MCP).
5. Análisis ISTQB y escritura de los `.feature` con los tags obligatorios.
6. Aprobación en el chat y escritura en disco.
7. Opcional: importación a TestRail (la sección se pregunta siempre).

**Acepta:** URL de Figma, URL de artifact u otra web, capturas, HTML, wireframes, US, criterios de aceptación
> ⚠️ **No usar si:** hay requisitos funcionales además del diseño → usa `qa`

### qa-code

`CÓDIGO`

Lee el código directamente (componentes, hooks, endpoints, lógica de negocio) e identifica ramas condicionales, errores y efectos secundarios, que traduce a escenarios en lenguaje de negocio. Antes de enseñártelos, un subagente con contexto limpio los revisa contra el código.

**Pasos**
1. Lee el archivo, carpeta o función indicada.
2. Mapea ramas condicionales, manejo de errores, llamadas a dependencias externas y efectos secundarios.
3. Traduce cada rama a un escenario en lenguaje de negocio, sin exponer detalles de implementación.
4. Produce los `.feature` en Gherkin listos para TestRail. Metadatos deducidos: tarea de ClickUp por el ID de la rama/PR/commits, el equipo por su carpeta, el role y el proyecto por defecto del perfil.
5. Revisión adversaria: un subagente recibe solo el código y los escenarios y busca qué ramas quedan sin cubrir o qué se afirma mal; cada hallazgo se contrasta con el código antes de aplicarlo.
6. Escribe los `.feature` sin pedir aprobación e importa a la sección que des (si no, es la única pregunta).

**Acepta:** ruta a archivo, carpeta, componente o función del repo
> ⚠️ **No usar si:** el input es un requisito, US o diseño sin código de por medio → usa `qa`

### qa-regresion

`TESTRAIL EXISTENTE`

Construye o actualiza el pack de regresión de una app o sección **ya conocida en TestRail**, a diferencia de qa/qa-code, que parten de cero. Recupera los casos existentes, analiza el código actual (o solo lo tocado por una PR si la regresión es focalizada), detecta huecos de cobertura, genera solo los escenarios que faltan, los importa y ensambla un Test Run/Plan listo para ejecutar, con opción de lanzarlo ahí mismo vía `qa-auto`.

**Pasos**
1. Pide el ID de sección (la única pregunta, si no va en la invocación) y deduce el tipo: focalizada si hay PR o rama con cambios frente a master, general si no.
2. Recupera de TestRail los casos ya existentes para esa sección (de ahí saca también LT, Role y Labels).
3. Analiza el código actual, o solo el diff reciente si el alcance es focalizado.
4. Detecta huecos de cobertura frente a ese código.
5. Genera únicamente los escenarios BDD que faltan y los importa a TestRail; actualiza los casos desactualizados y los lista (antes → ahora).
6. Crea siempre el Test Run con todos los casos de la sección.
7. Cierra con una línea para lanzarlo con `qa-auto` si quieres.

**Pregunta solo:** el ID de sección, si no se lo das
> ⚠️ **No usar si:** quieres test cases nuevos desde cero sin pack previo → usa `qa-code`; o solo ejecutar escenarios ya escritos → usa `qa-auto`

### qa-drift

`TESTRAIL EXISTENTE`

Comprueba si los casos de una sección de TestRail **siguen valiendo**: lo contrario de qa-regresion, que busca lo que falta; esta busca lo que sobra o se quedó viejo. Compara cada caso con, por orden, las decisiones posteriores con fecha (comentarios y subtareas de ClickUp), el código de `origin/master`, los diseños y la spec original. La revisión la hacen agentes `qa-revisor` sin contexto, en lotes de unos 20 casos, sobre copias del código de `origin/master`.

**Pasos**
1. Pide el ID de sección si no va en la invocación; deduce el resto (proyecto, tarea de ClickUp, carpetas de código).
2. Prepara las fuentes en disco: decisiones con fecha, código de `origin/master` (`git show`), textos y diseños.
3. Reparte los casos en lotes y lanza un `qa-revisor` por lote (modo DRIFT); comprueba tú la fuente de cada veredicto.
4. **Desfasados:** los actualiza en TestRail sin preguntar (antes → ahora). **Obsoletos:** los lista, no borra nada. **El código no cumple lo decidido:** lo lista como posible bug, no copia el código al caso.
5. Deja `DRIFT.md` y un resumen corto en el chat.

**Guarda en:** `[ruta_local]/featuretest/<feature>/drift-<fecha>/`
**Cuándo:** "¿siguen valiendo los casos de X?", "casos desactualizados", "qué casos sobran", "comprueba los casos contra el código"
> ⚠️ **No usar para:** crear casos nuevos → `qa` / `qa-code` / `qa-regresion`; ejecutarlos → `qa-auto`

---

## 02 · 🧭 Estrategia & diseño de QA

Un paso antes de los test cases: definir qué probar y por qué, o partir de un diseño sin historias todavía.

### qa-analitico

`ESTRATEGIA`

QA Lead senior con certificación ISTQB. Diseña estrategias de prueba, matrices de trazabilidad, risk-based testing y métricas de calidad a partir de requisitos.

**Pasos**
1. Analiza los requisitos y el alcance de la feature.
2. Aplica risk-based testing para priorizar qué probar primero.
3. Diseña la estrategia: niveles de prueba, smoke vs regresión, criterios de entrada/salida.
4. Genera escenarios BDD en Gherkin donde aplica.
5. Construye la matriz de trazabilidad requisito ↔ caso de prueba.
6. Define métricas de calidad y exit criteria.

**Cuándo:** plan de QA, test charter, sesión exploratoria, reporte de bugs, exit criteria

### pm-user-stories

`DISEÑO`

Actúa como PM senior: analiza visualmente una pantalla de Figma o un wireframe e identifica actores, flujos y componentes para generar User Stories con Given/When/Then.

**Pasos**
1. Analiza visualmente cada pantalla: actores, componentes, estados.
2. Reconstruye el flujo entre pantallas.
3. Redacta las User Stories con criterios de aceptación Given/When/Then.
4. Cubre happy path, flujos alternativos y casos de error.

**Acepta:** imagen de Figma, wireframe, captura de diseño

---

## 03 · ▶️ Ejecución en vivo

Contra el navegador real: Playwright MCP en modo headless (qa-auto, qa-exploratorio, accessibility-check) o chrome-devtools MCP (performance-check). La URL del entorno nunca se inventa: sale del mensaje, del campo ED de la tarea QA o de la PR (en `qa-exploratorio`, `accessibility-check` y `performance-check`, «producción» = la URL de producción del perfil) y solo se pregunta si no aparece. Hacen login con los usuarios de `qa-users.json`.

> [!IMPORTANT]
> `qa-users.json` guarda credenciales: es un fichero **local** en `[ruta_local]/featuretest/`, está en `.gitignore` y nunca se sube al repo. El formato está en [`qa-auto/SKILL.md`](qa-auto/SKILL.md).

### qa-auto

`URL VIVA`

Ejecuta escenarios Gherkin paso a paso en el navegador, sin generar código ni runners. Navega, interactúa, verifica resultados, captura screenshots de evidencia y reporta pass/fail por step. Corre siempre en **headless**, así se puede seguir trabajando en otra cosa mientras ejecuta. Después de cada `When` revisa la **consola y la red**, porque un escenario puede pasar en pantalla y esconder un fallo. Bajo petición, repite la ejecución en varios navegadores (Chrome, Firefox, Safari/WebKit) y/o varios tamaños de viewport (14" 1440×900, 10" 1024×768). También puede tomar como input un **Run de TestRail**: ejecuta el BDD guardado en cada caso y sube el resultado por caso al terminar.

**Pasos**
1. Toma el input: `.feature` de featuretest/, Gherkin pegado, o un Run de TestRail (ID/URL); si no se especifica, lista las carpetas disponibles y pregunta.
2. Si es un Run, trae tests y casos vía MCP y extrae el BDD de `custom_testrail_bdd_scenario` por caso. Los casos sin ese campo quedan fuera, sin tocar en TestRail.
3. Ejecuta en Chrome con el viewport por defecto; otros navegadores o tamaños solo si se piden al invocar.
4. Toma la URL del mensaje, del campo ED de la tarea QA o de la PR (y dice de dónde la sacó); solo pregunta si no aparece. Detecta si es ED, staging o producción.
5. Selecciona el usuario de prueba por rol/segmento/plan mencionado en el escenario (vía `qa-users.json`, variables de entorno, o pregunta) y hace login, una vez por navegador si hay varios.
6. Enseña el plan en una línea y arranca sin pedir confirmación (tampoco en producción).
7. Ejecuta cada step con snapshot antes/después; si falla, espera 2 s y reintenta una vez.
8. Tras cada `When`, revisa consola y red y anota como señal técnica las excepciones JS, los 5xx, los 4xx inesperados y los guardados duplicados. No cuenta el ruido de terceros (analítica, Intercom, Sentry…). En **modo estricto**, una señal de severidad alta marca el step como fallido.
9. Captura screenshots al inicio, en cada verificación superada y en cada fallo.
10. Reporta pass/fail por step en el chat (desglosado por navegador/viewport si aplica, con las señales técnicas al final) y guarda log en disco; si venía de un Run, sube todos los resultados a TestRail en una sola llamada batch.
11. Apunta en la tarea QA, sin preguntar, el 📊 enlace al informe y el 🧪 enlace al run de TestRail (si lo hay). Si el campo ED está vacío, lo rellena con la URL del entorno.

12. **Antes de subir nada (FASE 3.5):** `check_run.py` compara el plan cerrado (`plan.json`) con los resultados y bloquea si falta un escenario, un motivo, una captura o lo observado; después el agente `qa-revisor`, sin contexto, revisa cada Pass mirando sus capturas: si lo contradice puede pasar a Fail, si es dudoso queda **Retest** «Pendiente de revisión QA».
13. **En móviles** (si se pide): repite cada escenario con los perfiles de dispositivo de `featuretest/personas.json` (iPhone SE, Android con letra al 200 %, iPad, red con cortes…); Pass solo si pasa en todos.

**Evaluaciones:** `qa-auto/evals/revisor` (OK falsos reales de «Lo que Claude no vio» + controles) y `qa-auto/evals/check_run` (informes rotos a propósito).
**Lee de:** `[ruta_local]/featuretest/` · Gherkin pegado · Run de TestRail (ID/URL)
> ⚠️ **No usar para:** generar `.spec.ts` para CI/CD, crear BDD desde requisitos, o crear casos nuevos en TestRail (eso es `qa`)

### accessibility-check

`URL VIVA`

Audita WCAG 2.2 nivel AA en vivo: inyecta axe-core para el escaneo automático y ejecuta comprobaciones asistidas (teclado, foco visible, tamaño de targets, reflow). Informe priorizado P0–P3 con evidencia, fix recomendado y criterio WCAG en cada hallazgo.

**Pasos**
1. Fija el alcance sin preguntar (busca sola la feature y audita todos sus estados: modales, menús, errores, vacío), saca la URL y gestiona el login automático.
2. Inyecta axe-core en la página y ejecuta el escaneo automático.
3. Hace comprobaciones asistidas: navegación por teclado, foco visible, tamaño de targets, reflow.
4. Consolida y prioriza cada hallazgo P0–P3, con el criterio WCAG afectado y el fix recomendado (ambos obligatorios).
5. Captura screenshots de evidencia por hallazgo.
6. Da el veredicto en el chat, guarda el informe en markdown en disco y lo publica siempre como artefacto con `qa-artefact`.
7. Cierra con una línea para pasar los P0/P1 a `report-bug` si quieres.

**Guarda en:** `[ruta_local]/accessibility-reports/`
**Cuándo:** "accesibilidad", "WCAG", "contraste", "lector de pantalla", "EAA"

### performance-check

`URL VIVA`

Audita el rendimiento en vivo con el MCP de chrome-devtools: Core Web Vitals reales (LCP, CLS, INP) con trazas y sus Insights de causa raíz, más Lighthouse para Best Practices y SEO. Cada medición se repite 3 veces y se usa la mediana. Puede comparar dos entornos (p. ej. rama del PR frente a master) para detectar regresiones.

**Pasos**
1. Fija el alcance: solo carga de página (por defecto), un flujo con interacciones (y qué instante se mide) o una comparación entre dos URLs.
2. Saca la(s) URL(s) del mensaje, de la tarea QA o de la PR, y etiqueta ella cada entorno en las comparaciones.
3. Prepara navegador y dispositivo, y hace login con `qa-users.json` si el flujo lo necesita.
4. Mide Core Web Vitals con trazas (3 runs, mediana) y extrae los Insights de causa raíz.
5. Lanza Lighthouse para Best Practices y SEO.
6. Revisa red y consola en busca de causas.
7. Si hay dos entornos, compara y señala regresiones o mejoras.
8. Informe con los CWV clasificados según los umbrales de Google (bueno / mejorable / pobre) y oportunidades priorizadas por impacto, publicado siempre como artefacto.

**Guarda en:** `[ruta_local]/performancetest/`
**Cuándo:** "rendimiento", "Lighthouse", "Core Web Vitals", "LCP/CLS/INP", "cuánto tarda en cargar", "regresión de performance"
> ⚠️ **No usar para:** accesibilidad → usa `accessibility-check`; buscar bugs en general → usa `qa-exploratorio`

### qa-exploratorio

`URL VIVA` · antes `dogfood`

Testing exploratorio sin escenarios previos. Navega la app **en rondas por persona**, cada una con su propio charter: `novata`, `rompedora`, `persistencia`, `errores`, `copy`, `permisos` y `teclado` (catálogo en [`qa-exploratorio/references/personas.md`](qa-exploratorio/references/personas.md)), y si se pide **en móviles**, con los perfiles de dispositivo de `featuretest/personas.json`. Prueba controles, formularios y casos límite, y revisa la consola. Adaptada de `vercel-labs/agent-browser` al MCP de Playwright y a las convenciones del equipo.

**Pasos**
1. Acuerda el alcance y lee el **registro de cobertura** de la feature (`dogfood-reports/_cobertura/<feature>.json`): lo que no se probó, los perfiles no usados y los pendientes van primero (~2/3 del esfuerzo; el resto, exploración libre).
2. Saca la URL (mensaje, «producción», tarea QA o PR), busca sola cómo llegar a la feature y gestiona el login (mismo criterio de usuario que `qa-auto`).
3. Explora persona a persona. Un paso bloqueado es un hallazgo: se reintenta cambiando una cosa cada vez (máx. 4). Antes de decir que un ajuste no hace nada, sale y vuelve a entrar.
4. Documenta cada hallazgo al momento con tres veredictos: **confirmado** (con severidad = probabilidad × impacto), **pendiente** (con el dato exacto que falta, sin severidad) o **descartado** (con motivo).
5. **Verificación:** el agente `qa-revisor`, sin contexto, intenta tumbar cada hallazgo antes de darlo por bueno; `check_findings.py` valida hallazgos y registro.
6. Actualiza el registro de cobertura, publica siempre el informe como artefacto y lista lo creado con prefijo `[dogfood]` (no lo borra). Solo los confirmados se ofrecen para `report-bug`.

**Guarda en:** `[ruta_local]/dogfood-reports/` (se mantiene el nombre de la carpeta)
**Cuándo:** "/qa-exploratorio", "dogfood", "test exploratorio", "bug hunt", "qué está roto en X", "haz de QA sobre esta pantalla"
> ⚠️ **No usar para:** ejecutar escenarios ya escritos → usa `qa-auto`; auditoría WCAG exhaustiva → usa `accessibility-check`; generar test cases nuevos → usa `qa`

---

## 04 · 📋 Tareas & sprint

De notas sueltas o una tarea existente a tareas con la plantilla y los tags correctos en ClickUp, y el mantenimiento del board al cambiar de sprint.

### create-task-qa

`NOTAS · CLICKUP`

Crea una tarea QA en la lista de QA del perfil desde notas pegadas **o desde un link/ID de una tarea de ClickUp** (p. ej. la tarea de desarrollo). Deduce el equipo por la carpeta de ClickUp y busca ella la PR y el ED; la asigna a quien la lanza y la crea sin vista previa. Crea sin estado y luego mueve a to-do para disparar la automatización.

**Pasos**
1. Toma el origen: notas pegadas o tarea de ClickUp (lee su descripción y la usa como tarea de desarrollo).
2. Mapea el contenido a la plantilla estándar sin inventar nada.
3. Comprueba los obligatorios (tarea de desarrollo, HU); si viene de ClickUp y falta algo, lo busca en las subtareas antes de preguntar.
4. Busca ella la PR (enlazadas en ClickUp, descripción, `gh pr list` por el ID de la tarea) y el ED; lo que no aparezca queda vacío. FF es `NO` por defecto.
5. Deduce el equipo por la carpeta de ClickUp (tabla en `qa/references/equipos.md`; solo pregunta si no está) y redacta el título "QA Manual: Equipo - resumen".
6. La asigna siempre a quien la lanza, sin vista previa.
7. Crea la tarea sin estado y la mueve a "to-do" (eso dispara la automatización de la lista) con tags execute tests y testrail.
8. Enlaza la tarea de desarrollo como "linked task" nativa de ClickUp.

**Tags:** las de la tarea de QA del perfil · **Media:** se adjunta a mano después

### report-bug

`NOTAS`

Crea un bug en ClickUp desde notas o desde los fallos de una ejecución de `qa-auto`. Distingue dos tipos por el contexto: **bug de QA** de un desarrollo (subtarea de la tarea de desarrollo, con la línea de casos de TestRail) y **bug de producción** (tarea suelta en la lista del equipo). Lo deduce todo y solo para ante un posible duplicado.

**Pasos**
1. Deduce el tipo, la ubicación (tarea padre o lista del equipo) y las etiquetas; si no puede, pregunta una vez al principio.
2. Redacta el título y deriva del contexto descripción, media, pasos, resultado esperado y OS/navegadores.
3. Deduce la prioridad por impacto (urgent: cobra mal, pierde datos o bloquea a todos · high: rompe el flujo principal · normal: hay alternativa · low: cosmético).
4. Comprueba duplicados (casos de TestRail, subtareas, lista, búsqueda por síntoma); si hay candidato, decides tú.
5. Crea la tarea en "to-do" sin vista previa y adjunta las capturas.

**Tags:** las del perfil (`qa.bugs.qa` y `qa.bugs.production`)

### bug-clickup-finder

`BUSCAR · CLICKUP`

Antes de reportar, comprueba si el bug **ya existe** en ClickUp. No crea ni toca nada. Acepta un síntoma, el texto de un error, casos de TestRail, un run de `qa-auto` (busca cada caso en Fail) o una tarea `PD-…`. Usa la comprobación de duplicados de la plantilla de QA de [`qa-bug-clickup`](../playwright/.claude/skills/qa-bug-clickup/SKILL.md).

**Pasos**
1. Saca del mensaje los casos de TestRail, el síntoma, la tarea padre o la de la HU y la lista del equipo (por la padre o por el área de la app; si el equipo no está claro, busca en dos o tres listas).
2. Hace todas las búsquedas, también en los cerrados: ID del caso, subtareas y enlaces de la padre y de la HU, bugs `qa`/`bug`/`qa-production` de la lista, palabras del síntoma con filtro de lista y la memoria.
3. Lee la descripción de cada candidato antes de opinar.
4. Da un veredicto por bug: 🟥 ya reportado · 🟧 posible regresión (era el mismo y está cerrado) · 🟨 parecido · 🟩 nuevo, con los candidatos enlazados, su estado y de qué tarea cuelgan.
5. Si hay bugs nuevos, ofrece crearlos con `report-bug`.

**Cuándo:** `/bug-clickup-finder`, "¿esto ya está reportado?", "busca duplicados", "qué bugs hay abiertos de TASK-123"
**Requiere:** MCP de ClickUp (y el de TestRail si le pasas un run)

### clickup-sprint-qa

`SPRINT · CLICKUP`

Al empezar un sprint, pasa el board de QA al **siguiente Pokémon**. Pone la etiqueta nueva a todas las tareas activas de la lista de QA del perfil, les quita la del sprint anterior y cambia el filtro de la vista "Manual Sprint Board". Las tareas en done/Closed conservan su etiqueta, porque es con la que `clickup-report-qa` cuenta las New Features de cada release. Las subtareas no se tocan.

**Pasos**
1. Busca el sprint en curso en la carpeta de sprints y calcula la etiqueta con `sprints.label` del perfil (con `pokemon`: nº de Pokédex = nº de sprint + `offset`; el nombre lo saca de PokeAPI).
2. Lee las tareas activas del board (todo menos done/Closed, sin subtareas) y reconoce sus etiquetas Pokémon comparándolas con la Pokédex. Si algo no cuadra con el sprint esperado, para y pregunta.
3. Si todo cuadra, sigue sin vista previa ni OK (una línea con el resumen de lo que va a cambiar).
4. Añade la etiqueta nueva y quita las antiguas, siempre en ese orden para que ninguna tarea se quede sin etiqueta. Si la etiqueta todavía no existe en el Space, la crea con el color que toca a ese sprint (Chrome solo si falla el MCP).
5. Cambia el filtro de la vista a `Etiquetas Es <anterior>, <nueva>` por el MCP (`view.get` + `view.update`, reenviando agrupación, columnas y ajustes para que no se reseteen) y lo comprueba. Si el MCP falla, lo hace con Chrome.
6. Vuelve a leer el board, enseña la tabla de lo cambiado y te deja los tres cambios que tienes que hacer a mano en la automatización "Actualizar pokemon sprint": la lista del sprint, la etiqueta que agrega y la que quita.

**Cuándo:** `/clickup-sprint-qa`, "cambia la etiqueta del sprint", "pon el Pokémon nuevo a las tareas"
**Requiere:** MCP de ClickUp (Claude in Chrome como plan B)
> ⚠️ **Límite:** el MCP de ClickUp no puede editar automatizaciones: la automatización se cambia, de momento, a mano.

### clickup-release-doc-qa

`SPRINT · CLICKUP → SLACK`

Al final de cada sprint, deja en el Doc de releases del perfil la página de la release: las tareas DONE del board de QA van a "Manual" y las IN PROGRESS van a "WIP". Después pasa a Closed las DONE y publica la URL en `#qa-team`, mencionando a quien elijas de `release.notify.people`.

**Pasos**
1. Calcula el título: la versión anterior + 0.0.1, el siguiente Pokémon y las fechas de la lista del sprint. Lee el board y enseña una vista previa con el título, las tareas y el mensaje de Slack. Si no hay ninguna DONE, para y pregunta.
2. Tras tu OK, duplica la plantilla con el navegador y le pone el título con el MCP.
3. Desde el navegador, pega las tareas como menciones de tarea en Manual y en WIP. Nunca reescribe la página con el MCP, porque se perderían las vistas incrustadas.
4. Vuelve a leer la página y comprueba que están todas.
5. Pasa a Closed solo las DONE que ya están en la release, en una sola llamada.
6. Publica en Slack `@<persona> Release: <URL>`, después de preguntarte a quién de `release.notify.people` mencionar.

**Cuándo:** `/clickup-release-doc-qa`, "haz la release del sprint", "pasa las DONE a la release", "rellena la release"
**Requiere:** MCP de ClickUp, MCP de Slack y un navegador con sesión en ClickUp (el integrado o Claude in Chrome)
> ⚠️ **Límite:** si la release es la primera de un año y la carpeta de ese año no existe en el Doc, para y pregunta.

### clickup-task-creator

`NOTAS`

Crea tareas genéricas en ClickUp con navegación guiada paso a paso, para lo que no encaja en las plantillas de QA o bug.

**Pasos**
1. Pregunta la lista o espacio de destino en ClickUp.
2. Va guiando campo a campo: título, descripción, asignado, tags, fecha.
3. Crea la tarea vía MCP de ClickUp.

> ⚠️ **No usar para:** tareas de QA manual → usa `create-task-qa`; bugs → usa `report-bug`

### new-task

`NOTAS · SLACK`

Crea una tarea de producto o desarrollo en la lista de tu equipo, como subtarea de una iniciativa, con la plantilla del equipo (`plantilla.md`). Sale de notas pegadas, un hilo de Slack o lo hablado en la conversación. Lo deduce todo, solo hace una pregunta al principio si le falta algo y la crea sin vista previa.

**Pasos**
1. Toma el origen: notas, enlace de Slack (lee el hilo) o la conversación actual.
2. Rellena la plantilla sin inventar nada técnico y redacta el título (verbo + qué).
3. Deduce la iniciativa padre (del ID de la rama, de la fuente o buscando en la lista), el destino (sprint actual, siguiente o backlog; backlog si no se dice), los asignados (quien la lanza si va al sprint actual) y el feature flag (propone el nombre con la convención de tu equipo).
4. Si falta una sección obligatoria, si no está claro el feature flag o hay varias iniciativas posibles, lo pregunta todo junto en una sola pregunta.
5. Crea la tarea con el campo Owner de tu equipo (si el perfil lo tiene) y, si va a un sprint, la añade a su lista.
6. Te dice lo que ha deducido y de dónde; si algo no cuadra, corrige la misma tarea.

**Cuándo:** `/new-task`
> ⚠️ **No usar para:** tareas de QA manual → usa `create-task-qa`; bugs → usa `report-bug`

---

## 05 · 💬 Soporte & reporting

Registrar lo que llega de soporte y compartir los resultados de QA con el equipo.

### dev-support

`SLACK → AIRTABLE`

Sustituye el formulario manual: recoge los reportes nuevos de `#dev-support` y los registra en la base de Airtable "dev-support 2025" (tabla Dev support issues) con **Fecha, Link a Slack, Origen y Tipo**, los dos últimos alimentan las gráficas del dashboard. Escribe directamente las filas claras y solo te pregunta por las dudosas.

**Pasos**
1. Carga de Airtable los catálogos de Tipo y Origen, y la fecha del último registro (punto de partida, salvo que le digas otra).
2. Lee los mensajes de primer nivel de `#dev-support` desde ese punto, con su hilo completo; descarta bots, no-reportes y links ya registrados.
3. Propone el Origen (solo áreas existentes; si no encaja ninguna, lo marca con ⚠) y el Tipo según la conclusión del hilo.
4. Para decidir reciente / no reciente mira el `git log` de las últimas 4 semanas del área; para QA pass / sin QA busca la tarea de QA o casos en TestRail. Si no puede confirmarlo, marca `?`.
5. Crea en Airtable (lotes de 10) las filas claras; solo enseña las dudosas (`?` o ⚠) y corriges con `2 → Limitación`, `quita 3`… o respondes OK.
6. Cierra con la tabla de lo escrito, el recuento y el link al dashboard.

**Requiere:** la variable del token de Airtable (`tools.table.tokenEnv`) en el shell y el MCP de Slack autenticado
**Cuándo:** `/dev-support`, "procesa dev-support", "mete los reportes de soporte en Airtable", "actualiza el dashboard de dev-support"
> ⛔ **Nunca:** modifica ni borra registros existentes, crea Origen/Tipo sin permiso ni publica nada en Slack

### clickup-report-qa

`CLICKUP + AIRTABLE → HTML`

Genera el informe visual de QA del release, el que luego se pasa a mano al panel del release. Incluye el Pokémon del release, los reportes de dev-support, las barras de tickets cerrados frente a abiertos (Bugs Prod., Bugs new features y New Features), el total de bugs en backlog y un análisis corto. Es **solo lectura**, y cada cifra se puede trazar hasta la lista de tareas o registros que tiene debajo.

**Pasos**
1. Toma como fecha de inicio la del sprint en curso (o la que des al invocar), sin preguntar.
2. Busca el sprint en curso y su Pokémon en el Doc de releases del perfil. Si la página todavía no existe, toma el siguiente en la Pokédex. Además descarga la ilustración oficial.
3. Lee con Chrome el QA Demo Dashboard para sacar Bugs Prod., Bugs new features y Bugs in Backlog, porque la API no reproduce sus widgets con exactitud.
4. Cuenta las New Features: tareas de la lista de QA con la etiqueta del Pokémon, cerradas y abiertas.
5. Saca de Airtable los reportes de dev-support de la ventana: total, BUG / NOT BUG y desglose por área y tipo.
6. Escribe un análisis de 3 a 6 frases con cifras concretas y genera el HTML con el layout del panel del release (`scripts/build_report.py`).

**Guarda en:** `[ruta_local]/<release.reportDir>/sprint-<N>-<pokemon>.html`
**Requiere:** la variable del token de Airtable, MCP de ClickUp y Claude in Chrome
**Cuándo:** `/clickup-report-qa`, "el informe del release", "los números del release para el panel", "cómo ha ido el sprint en bugs y dev-support"
> ⚠️ **No usar para:** registrar dev-support en Airtable → usa `dev-support`; crear tareas → usa `create-task-qa` o `report-bug`

### qa-artefact

`INFORME → ARTIFACT`

Publica cualquier entregable de QA como Artifact de claude.ai con el sistema de diseño de siempre (tokens con dark-mode, IBM Plex, badges de severidad, finding-cards, tablas sticky, checklists con progreso guardado). Parte siempre de su plantilla base, así no hay que reinventar el diseño.

**Pasos**
1. Identifica el arquetipo: auditoría, documento de referencia, checklist/smoke sheet, wiki, matriz de test ejecutable o ficha de skill.
2. Copia la plantilla base y elige un único color de acento.
3. Quita los componentes que no aplican y rellena con el contenido real.
4. Publica (o actualiza el artifact existente por su URL) y cierra con el link.

**Cuándo:** "pásalo a artifact", "con mi estilo de siempre", "quiero verlo visual", tras un informe de qa-exploratorio / accessibility-check / qa-regresion
> ⚠️ **No usar para:** `.feature` para TestRail (`qa`) ni artifacts que no sean de QA

---

## 06 · 🛠️ Desarrollo

Cuando QA también arregla: del bug a la PR con todo el contexto.

### fix-bug

`CLICKUP · PR`

Arregla un bug en el repo del producto de punta a punta a partir de una tarea de ClickUp (`TASK-123`), un caso o run de TestRail o un fallo de `qa-auto`. Busca que el fix sea certero a la primera: entiende la causa antes de tocar código. Si el perfil tiene un playbook del repo (`product.playbooks.fixBug`), sigue sus reglas.

**Pasos**
1. Contexto: la tarea con sus comentarios, la tarea padre o HU, las subtareas y los bugs enlazados; el caso de TestRail; reproduce el bug en el navegador con Playwright (login con `qa-login.js`); `git log`/`blame` del código afectado y la PR que lo introdujo.
2. Diagnóstico: causa raíz con archivo y línea, y si el fallo se repite en otros sitios.
3. **Parada 1:** propone la solución (causa, cambio, test de regresión, fuera de alcance, riesgos, rama y título) y espera el OK.
4. Rama desde `origin/master` (sin `/`), primero el test que falla y luego el fix; pasa `ci:lint`, `ci:build` y `ci:test` leyendo el lint entero.
5. **Parada 2:** enseña el diff, los tests y el mensaje del commit antes del push.
6. Commit `fix(<app>): … (TASK-123)`, push y PR con la plantilla entera, labels del playbook del repo, assignee y reviewer deducido (dev de la tarea o autor reciente del código, mapeado en `references/github-logins.md`).
7. Comenta en la tarea de ClickUp con la PR y deja el enlace para desplegar el entorno de la PR (si el perfil lo tiene). No espera al CI y nunca hace merge.

**Cuándo:** `/fix-bug`, "arregla este bug", "haz el fix de TASK-123", "corrige esto y abre la PR"
**Requiere:** MCP de ClickUp, MCP de TestRail, MCP de Playwright y `gh` autenticado con acceso al repo del producto
> ⚠️ **No usar para:** reportar el bug → usa `report-bug`; buscar duplicados → usa `bug-clickup-finder`; probar un fix ya hecho → usa `qa-auto`

---

## 07 · 🧪 Mantenimiento

Para saber si un cambio en una skill la ha empeorado.

### qa-evals

`EVALUACIONES`

Pasa las evaluaciones de las propias skills y compara con la pasada anterior: la del **revisor de Pass** (el agente `qa-revisor` contra OK falsos reales de «Lo que Claude no vio» y Pass de control), la de **activación** (40 frases: ¿se activa la skill correcta?) y la del validador **`check_run.py`** (informes rotos a propósito). Cada pasada queda en el `history.jsonl` de su evaluación; QAdash la enseña en Informes › Evaluaciones.

**Pasos**
1. Elige qué evaluar (por defecto, las tres) y usa lo que ha cambiado como etiqueta de la pasada.
2. Revisor: un `qa-revisor` por caso, a ciegas (sin saber cuáles son OK falsos), y `grade.py`.
3. Activación: `build.py`, un agente por lote de frases y `grade.py`.
4. check_run: `run.sh`.
5. Tabla frente a la pasada anterior: dice qué empeora y qué cambio puede explicarlo. No toca ninguna skill.

**Lee de:** `qa-auto/evals/revisor`, `qa-auto/evals/check_run`, `evals/activacion` del repo (en local, `~/.claude/evals/activacion`)
**Cuándo:** "/qa-evals", "evalúa las skills", "¿ha empeorado el revisor?", tras cambiar `qa-revisor`, la FASE 3.5 de qa-auto, `check_run.py` o la description de una skill
> ⚠️ **Ojo:** las capturas de la evaluación del revisor no se suben al repo; sin ellas esa evaluación no se puede ejecutar

---

## 📦 Instalación

1. Copia (o enlaza) la carpeta de cada skill que quieras usar en `~/.claude/skills/`:
   ```bash
   ln -s "$(pwd)/skills/qa" ~/.claude/skills/qa
   ```
2. Sustituye los placeholders por los tuyos:
   - `[ruta_local]`: carpeta local donde guardas `.feature` e informes (p. ej. `~/Documents`). Si enlazas la skill en vez de copiarla, no edites el fichero del repo. Define el placeholder en tu `~/.claude/CLAUDE.md`, con una línea como `[ruta_local] = /Users/<tu-usuario>/Documents`.
   - `[email_...]`: emails de tus cuentas de test.
   - `[perfil_qa]`: el perfil de tu equipo (listas, equipos, etiquetas, entornos, IDs). Las skills no llevan
     datos de ninguna empresa: los leen de ese YAML. Define el placeholder en `~/.claude/CLAUDE.md`, con una
     línea como `[perfil_qa] = /ruta/a/tu-perfil/profile.yaml`. Formato en [`../profiles/README.md`](../profiles/README.md).
3. Si usas skills de ejecución en vivo, crea tu `[ruta_local]/featuretest/qa-users.json` (formato en [`qa-auto/SKILL.md`](qa-auto/SKILL.md)). **Nunca lo subas al repo.**
4. Reinicia Claude Code: la skill aparece en la lista y se invoca con `/<nombre>` o describiendo la tarea.

---

## ➕ Añadir o actualizar una skill

Este README es la puerta de entrada al repo: **toda skill que se suba tiene que tener su ficha aquí en la misma PR.** Revisa en la PR que cada carpeta de `skills/` tenga su `### <nombre>` en este fichero.

### Checklist de la PR

1. **Carpeta** `skills/<nombre-kebab-case>/` con su `SKILL.md` (frontmatter con `name` y `description`) y, si los tiene, `references/`, `templates/` y `evals/`.
2. **Sin datos personales ni secretos:**
   - Rutas locales → `[ruta_local]` (nada de `/Users/<tu-usuario>/…`).
   - Emails de cuentas de test → `[email_...]`.
   - Datos de tu empresa (IDs, listas, equipos, dominios, personas) → al perfil de equipo, y en la skill `perfil.<clave>`.
   - Tokens y API keys solo por variable de entorno (`$AIRTABLE_PAT`, `$QA_PASSWORD`…), nunca escritos en el fichero.
   - Fuera: `qa-users.json`, `.DS_Store`, `.zip`/`.skill` empaquetados, carpetas de evals con resultados (`*-workspace/`).
3. **Ficha en este README**, en la categoría que encaje (o crea una nueva si no encaja ninguna):
   - `### <nombre>`: tiene que coincidir con el nombre de la carpeta.
   - Una badge corta en mayúsculas con el tipo de input que espera (`` `URL VIVA` ``, `` `CÓDIGO` ``…).
   - Descripción en 1–2 frases: qué hace y qué la diferencia de las demás.
   - **Pasos**: qué hace por dentro, en orden.
   - **Cuándo** / **Acepta** / **Guarda en**, según aplique, y opcionalmente **No usar si** para distinguirla de una skill parecida.
Si **modificas** una skill existente y cambia lo que hace (pasos, inputs, dónde guarda), actualiza su ficha. Si la **eliminas**, borra su ficha.

> [!TIP]
> Si dudas de dónde encaja o si ya existe algo parecido, ábrelo como issue antes de añadirla: así evitamos duplicar cobertura.

---

<sub>QAdash · skills de QA para Claude Code</sub>
