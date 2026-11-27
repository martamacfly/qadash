# QAdash

Dashboard local para lanzar skills de Claude Code desde el navegador, rellenar sus
datos con un formulario e ir contestando sus pasos (preguntas y permisos) sin usar la terminal.

## Antes de arrancar

- **Dos ficheros de configuración.** Tu config personal (`config/qadash.config.local.yaml`, no se sube
  al repo) lleva tus rutas, el puerto y el modelo, y elige con `profile:` el **perfil de equipo**, que
  describe cómo trabaja tu QA: herramientas, etiquetas y estados, equipos, entornos, sprints y el menú
  de skills. Los perfiles se explican en [`../profiles/README.md`](../profiles/README.md).
- **Cambia las rutas.** `config/qadash.config.yaml` trae marcadores `[ruta_local]` en lugar de rutas
  reales. Si quedan sin cambiar, el servidor no arranca y te lo dice. `npm run setup` las rellena.
- **Los ejemplos no son reales.** Los textos de ejemplo de los formularios (IDs de tareas, PRs, feature
  flags, secciones de TestRail, proyectos, cuentas o nombres) son inventados, solo para enseñar el
  formato. No apuntan a nada que exista.

## Cómo arrancarlo

**La primera vez**, desde la carpeta `qadash`:

```bash
npm install
npm run setup
```

`npm run setup` te pregunta las rutas (con valores propuestos; Enter para aceptarlos) y:

1. Crea `config/qadash.config.local.yaml` con tus rutas y el perfil de equipo que elijas.
2. Enlaza en `~/.claude/skills` las skills de la carpeta `skills/` del repo que usa QAdash y te falten
   (enlaces, no copias: con `git pull` se actualizan solas). En Windows usa *junctions*, que no
   piden permisos de administrador. También enlaza el agente `qa-revisor`, la evaluación de
   activación y los perfiles de dispositivo.
3. Te ofrece añadir `[ruta_local] = <tu carpeta>` a `~/.claude/CLAUDE.md`, que es como las skills
   del repo saben cuál es tu carpeta.

No sobrescribe nada sin preguntarte. Si prefieres hacerlo a mano: copia
`config/qadash.config.yaml` a `config/qadash.config.local.yaml` y cambia cada `[ruta_local]`.

**Cada vez que lo quieras usar:**

```bash
npm start          # → abre http://localhost:4000 en el navegador
```

Para pararlo, `Ctrl+C` en esa terminal.

Usa tu propio `claude` (mismo login, MCP, memoria y CLAUDE.md) a través del Claude Agent SDK.
Solo escucha en `127.0.0.1`.

## Qué hay en cada sección

La barra de iconos de la izquierda lleva a las siete partes:

- **Inicio**: cuántas skills, ejecuciones realizadas (y las de esta semana) e informes tienes; lo que te
  toca contestar, tus skills favoritas y los últimos informes.
- **Tareas**: lo pendiente de QA en el gestor de tareas (de momento ClickUp), por equipo (★ para fijar tus equipos arriba): tareas con las
  etiquetas o en los estados de `qa.readyForQa` del perfil (el equipo sale de la carpeta de la lista con `teams[].folders`).
  El panel lista los equipos (en QA/total) y filtra por «En QA» o por texto; primero van las que ya están
  en la columna de QA y «Arrancar QA» abre /ready-for-qa con la tarea. El número del icono son las que
  están en la columna de QA. Se lee una vez al abrir QAdash y luego
  solo con «↻ Actualizar»: QAdash no tiene token de ClickUp, así que lanza un Claude corto (haiku, solo dos
  herramientas de lectura de ClickUp, unos 12 s y ~0,02 $) y guarda lo leído en `data/qa-pending.json`.
  Las exclusiones salen de `qa.finished` del perfil; el Space, de `tools.tracker.spaceId`.
- **Estadísticas**: por sprint (las listas de la carpeta `sprints.folder` del perfil, con su etiqueta de
  sprint si `sprints.label` la define), los bugs creados con las etiquetas de `stats.bugTags` (y cuántos siguen abiertos)
  y las tareas de QA cerradas en `stats.qaTasksList` (sin subtareas ni bugs). Debajo, el reparto por equipo; al
  elegir un sprint en el panel salen también sus bugs y tareas. El MCP de ClickUp no filtra por fecha de
  creación, así que se busca la primera tarea de cada inicio de sprint y los bugs se reparten por su número.
  Se lee al abrir QAdash y con «↻ Actualizar» (unos 50 s y ~0,15 $). Configuración en `stats` y `sprints` del perfil.
- **Ajustes** (Configuración): edita el perfil de equipo sin tocar el YAML, por pestañas: Herramientas (qué
  herramienta y qué MCP cubre cada función, con su estado según `claude mcp list` y «↻ Comprobar»), Reglas de
  QA, Equipos (tabla editable), Entornos, Producto y personas, Sprints y estadísticas, y Avanzado (el YAML
  entero). Al guardar, cambia solo las claves tocadas y conserva los comentarios del fichero; deja una copia
  en `profile.yaml.bak` y QAdash vuelve a leer el perfil sin reiniciar. Las tablas (equipos, personas) se
  guardan enteras, así que pierden los comentarios que tuvieran dentro.
- **Skills**: la lista de skills por categoría (★ para marcar favoritas, que salen primero). Cada skill
  tiene su formulario y, al lado, cómo avanza, tus plantillas (guardar el formulario para lanzarlo
  otra vez con un clic), sus últimas ejecuciones y el prompt que se enviará. Si un campo admite
  ficheros, puedes arrastrarlos o pegarlos.
- **Ejecuciones**: un tablero con *Te toca*, *En marcha* y *Terminadas*, agrupadas por fecha (Hoy, Ayer,
  Esta semana, Semana pasada y por mes), y el coste por skill (con la parte estimada que se va en revisiones de `qa-revisor`). Cada ejecución tiene el chat a la izquierda
  y, a la derecha, las fases, el resultado, lo creado en TestRail/ClickUp y los enlaces que Claude da en su
  respuesta (no los de lo que solo lee), los ficheros generados, los datos del formulario (con el texto de
  cada opción, enlaces cortos y textos largos plegados) y «Repetir» (vuelve al formulario con los mismos datos).
  Cuando Claude acaba sin preguntarte nada, la ejecución pasa sola a *Terminadas*; si pregunta, queda en *Te toca*.
- **Informes**: ver la sección [Informes](#informes).

Avisa con una notificación del sistema cuando una ejecución necesita respuesta o termina (pide
permiso la primera vez). La página se recarga sola cuando cambia el código de `public/`.

**ready-for-qa** tiene formulario propio: basta con la tarea de ClickUp y, si quieres que corra sola
de principio a fin, el ID de la sección de TestRail. El resto (equipo, PR, entorno, diseño, Role) lo
deduce la skill; el formulario solo sirve para corregirlo. Encadena `/create-task-qa` y `/qa` sin
vistas previas ni aprobaciones intermedias.

**qa-auto** y **qa-exploratorio** (antes *dogfood*) tienen el campo **«En móviles»**: repiten la prueba con
perfiles de dispositivo de `featuretest/personas.json` (iPhone SE, Android con letra al 200 %, iPad, red con
cortes y modo oscuro, alemán, tablet en horizontal, reducir movimiento). Las fases de las ejecuciones enseñan
también las revisiones que hace otro agente sin contexto (`qa-revisor`): la «Lectura en frío» de la fuente en
`qa`, la «Revisión de Pass» en `qa-auto` y la «Verificación» de cada hallazgo en `qa-exploratorio`.
**qa-drift** comprueba si los casos de una sección de TestRail siguen valiendo frente a ClickUp, el código y los
diseños. Las favoritas, plantillas y el filtro guardados con el nombre antiguo de una skill renombrada se pasan
solos al nuevo (`RENAMED_SKILLS` en `public/app.js`).

## Cómo está organizado

| Pieza | Qué es |
|---|---|
| `server.mjs`, `public/` | Motor: lista skills, lanza sesiones, transmite eventos, recoge respuestas |
| `config/qadash.config.yaml` | Config personal de ejemplo (rutas con `[ruta_local]`), carpeta de arranque de Claude, perfil elegido |
| `../profiles/<perfil>/profile.yaml` | Perfil de equipo: herramientas, reglas de QA, equipos, entornos, sprints, skills ocultas, categorías e informes |
| `manifests/<skill>.yaml` | Formulario, prompt y fases de cada skill |
| `data/runs/` | Historial de ejecuciones (local, en `.gitignore`) |

Config personal que se usa: `QA_DASH_CONFIG` si la defines (`QA_DASH_CONFIG=/ruta/otra.yaml npm start`), si no
`config/qadash.config.local.yaml`, después `config/company.config.local.yaml` (nombre antiguo) y por último
`config/qadash.config.yaml`. Cualquier clave de la config personal pisa la del perfil.

## Añadir una skill al dashboard

Toda skill de `~/.claude/skills` aparece sola con un formulario genérico (un campo libre).
Para darle uno propio, crea `manifests/<skill>.yaml` (o `dashboard.yaml` dentro de la carpeta
de la skill, que tiene prioridad). Mira `manifests/qa-auto.yaml` como ejemplo:

- `inputs`: campos (`text`, `url`, `textarea`, `select`, `radio`, `checkboxes`), con
  `required`, `default`, `showIf: { campo: valor }`, `remember: true` (recuerda el último
  valor) y `optionsFrom: { dir: … }` (opciones a partir de las carpetas de un directorio).
- `prompt`: plantilla con `{{campo}}` y `{{config.<var>}}`. Las líneas con un campo vacío se descartan.
- Descripción corta («Qué hace»): en `manifests/_about.yaml`, una entrada por skill. Si falta, se usa la `description` del SKILL.md. Un manifiesto puede sobrescribirla con `about`.
- `optionsFrom: { json: <fichero>, list: <clave>, value: <campo>, label: <campo> }`: opciones sacadas de un JSON (así salen los perfiles de «En móviles» de `featuretest/personas.json`).
- `requireOneOf: [campoA, campoB]`: exige que al menos uno tenga valor.
- `derived`: valores extra según lo elegido, p. ej. `noComment: { when: { comment: "" }, value: "ninguno" }`
  (en `when`, `""` = campo vacío). Sirve para líneas del prompt que solo aplican en un caso.
- `finishOnTurnEnd`: cuando Claude acaba su turno, la ejecución queda *terminada* si su último mensaje no
  pregunta nada (ni una pregunta ni un «dime…», «confirma…»), y en *Te toca* si espera respuesta. `true`
  la termina siempre (informes) y `false` la deja siempre en *Te toca*. Una terminada se retoma escribiendo.
- `phases`: fases del indicador de progreso; `match` son regex contra el texto de Claude
  y contra cada herramienta que usa.

Al arrancar, QAdash revisa los manifiestos y avisa en la terminal (y en el formulario de la skill)
de lo que no cuadra: un `showIf` o un `{{campo}}` que no existe, un `default` fuera de sus opciones,
una regex de fase rota… Las skills con manifiesto que no tienes instaladas salen atenuadas, con el
comando para enlazarlas.

## Informes

La sección Informes junta lo que generan las ejecuciones de QAdash (HTML, `.md`, `.feature`) y lo
que hay en tus carpetas de informes, aunque lo hicieras desde la terminal. Las carpetas se definen en
`dashboard.reports` del perfil:

```yaml
dashboard:
  reports:
    - { label: exploratorio, skill: qa-exploratorio, dir: "{{config.reportsRoot}}/dogfood-reports" }
    - { label: features, skill: qa, dir: "{{config.featuresDir}}", features: true }
```

- `dir` admite `{{config.<var>}}` (`reportsRoot` la rellena `npm run setup`).
- `match`: regex sobre la ruta; por defecto `report.md` y cualquier `.html`.
- `features: true`: cada subcarpeta con `.feature` cuenta como un informe y se abre con todos sus escenarios.

Las carpetas se vuelven a leer cada minuto (o con «↻ Volver a leer carpetas»).

Las pestañas de Informes son:

- **Ficheros**: todos los informes agrupados por fecha, con buscador y filtro por tipo. Los HTML se pueden publicar desde ahí.
- **Resultados qa-auto**: lee los `REPORT-QA-AUTO-*.html` y los `report.md` de `execution-logs` y
  muestra, por feature, la última ejecución (Pass / Fail / Retest / Sin ejecutar), el enlace al run de
  TestRail, la diferencia con la anterior y el historial. Si un informe no tiene un formato
  reconocible, no sale aquí, pero sigue en *Ficheros*.
- **Por revisar**: lo que las skills dejan para ti. Los Retest de qa-auto que la revisión de Pass no pudo confirmar (o que piden un dispositivo real), con enlace al test de TestRail; los hallazgos *pendientes* de qa-exploratorio con el dato que falta; y los casos obsoletos y posibles bugs de qa-drift.
- **Cobertura**: los registros de qa-exploratorio (`dogfood-reports/_cobertura/`), una tarjeta por feature con lo cubierto, a medias y sin probar. «Explorar lo que falta» abre qa-exploratorio con la feature y los huecos ya rellenos.
- **Evaluaciones**: las pruebas de las propias skills (revisor de Pass, activación de skills, `check_run.py`) con su última pasada, la tendencia frente a la anterior y el historial. `check_run` se ejecuta con «Ejecutar ahora»; las otras dos se lanzan con la skill `/qa-evals` (categoría *Mantenimiento*).
- **Creado en TestRail / ClickUp**: los casos, secciones, runs y tareas que han creado las ejecuciones.

## Cómo se contesta a Claude

- **Preguntas con opciones** (`AskUserQuestion`): salen como tarjeta con botones.
- **Permisos** que el modo `auto` no resuelve solo: tarjeta Permitir / Denegar.
- **Preguntas abiertas**: Claude termina su turno (estado «te toca») y respondes en el chat.
- **Retomar**: si el servidor se reinicia o terminas la sesión, escribe un mensaje y se
  reanuda la misma sesión de Claude.

## Atajos y mantenimiento

- **Si no puede guardar** una ejecución (permisos de macOS, disco lleno), QAdash no se cae: lo avisa en la ejecución y en la terminal y lo reintenta en el siguiente guardado.
- **Login caducado**: si Claude responde que la sesión ha caducado, la ejecución enseña un aviso con `claude auth login` y un botón «Reintentar» que la retoma donde estaba.
- `npm run setup` enlaza también los **agentes** que usan las skills (`qa-revisor`) y los **perfiles de dispositivo** si te faltan.

- `⌘K` / `Ctrl+K` (o «Buscar» en la barra de iconos): salta a cualquier skill, plantilla, ejecución o informe.
- `⌘Enter` en el formulario de una skill: lanzarla. `Esc`: volver a Skills.
- **Sesiones cortadas**: si reinicias QAdash con ejecuciones en marcha, quedan como «cortada» en *Te toca*
  y su página ofrece «Continuar donde lo dejó» (retoma la misma sesión de Claude).
- **Archivar**: las ejecuciones terminadas se pueden archivar (salen del tablero) o borrar desde *Ver archivadas*.
- **Adjuntos**: lo que arrastras o pegas se guarda en `data/uploads/` y se borra al arrancar pasados
  `uploads.keepDays` días (30 por defecto; `0` = nunca).
