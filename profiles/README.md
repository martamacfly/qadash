# Perfiles de equipo

Un perfil describe **cómo trabaja un equipo de QA**: qué herramientas usa, con qué etiquetas y estados
marca lo que está listo para QA, qué equipos hay y dónde van sus cosas, qué entornos prueba y cómo se
llaman sus sprints. Así ni QAdash ni las skills llevan nada de ninguna empresa: todo eso está aquí.

| Fichero | Qué lleva | ¿Al repo? |
|---|---|---|
| `profiles/plantilla/profile.yaml` | La plantilla vacía de la que nace tu perfil | Sí (es la única) |
| `profiles/<nombre>/profile.yaml` | Tu perfil: cómo trabaja tu equipo (este README) | No (git lo ignora) |
| `dashboard/config/qadash.config.local.yaml` | Lo tuyo: rutas, puerto, modelo y qué perfil usas | No |
| `~/.claude/CLAUDE.md` | La línea `[perfil_qa] = <ruta>/profile.yaml`, para que las skills encuentren el perfil | No |

**Cómo lo leen las skills.** Cada skill tiene un bloque «Perfil de equipo»: al empezar lee el fichero de
`[perfil_qa]` y usa sus valores donde pone `perfil.<clave>` (p. ej. `perfil.qa.qaTask.list.id`). Si falta
una clave que necesita, lo dice y pregunta; nunca la inventa. `npm run setup` te ofrece añadir la línea.

En este README, lo que va entre corchetes (`[empresa]`, `[tu_nombre]`, `[dominio]`…) es un marcador: cámbialo
por tu valor.

## Elegir un perfil

En tu config personal:

```yaml
profile: mi-equipo                    # una carpeta de profiles/ (si no existe, se crea vacía)
profile: ~/qa/perfil-[equipo]         # o la ruta a la carpeta de un perfil tuyo
profile: ../../../perfiles/[equipo]   # (las rutas relativas parten de dashboard/config/)
```

`npm run setup` te lo pregunta (por defecto, `mi-equipo`). Al arrancar, QAdash dice qué perfil ha cargado y avisa de lo que no cuadra
(claves desconocidas, listas mal escritas, una regex rota, una carpeta en dos equipos…).

**Tu perfil no se sube a este repo**: git ignora todo `profiles/` salvo la plantilla y este README. Si lo
quieres compartir con tu equipo (lleva IDs de listas, dominios, nombres), guárdalo en un repo privado
vuestro y apúntalo con una ruta.

## Crear el tuyo

1. `npm run setup` (o el primer arranque de QAdash) crea `profiles/mi-equipo/profile.yaml` a partir de
   `profiles/plantilla/`, con todo vacío.
2. Rellénalo en QAdash › **Ajustes**: herramientas, reglas de QA, equipos, entornos, producto y personas.
3. Comprueba que `~/.claude/CLAUDE.md` tiene `[perfil_qa] = <ruta>/profile.yaml` (el setup te lo ofrece), para
   que las skills lo lean.

**Desde QAdash.** La sección **Ajustes** edita el perfil que estés usando: formularios para lo más
habitual y «Avanzado» para el YAML entero. Guarda solo lo que cambias y conserva los comentarios.

## Formato

Todas las secciones son opcionales. Lo que falte toma un valor por defecto o deja esa parte sin usar.

### `company`, `language`

Nombre que sale en el dashboard e idioma en que trabaja el equipo (`es`, `en`…).

### `product`: el producto que se prueba

```yaml
product:
  name: "[producto]"
  noun: "[proyecto]"                    # lo que crea un usuario («crear un [proyecto]»)
  repo: { github: "[organizacion]/[repo]", defaultBranch: main, apps: { web: Web, admin: Admin } }
  primaryDevice: desktop                # desktop o mobile: qué emular por defecto
  playbooks:                            # notas del producto para skills concretas
    qaAuto: playbook-qa-auto.md         #   (rutas relativas a la carpeta del perfil)
    fixBug: playbook-fix-bug.md
```

Los **playbooks** guardan lo que es muy propio de tu producto o de tu repo (flujos con varios usuarios,
reglas de ramas y PR, comandos de CI…). Las skills que tienen playbook lo leen antes de empezar.

### `people`: quién es quién

```yaml
people:
  me: { name: "[tu_nombre]", github: "[tu_usuario_github]", slack: "[tu_id_slack]", team: "[tu_equipo]" }   # quien usa las skills
  team:
    - { name: "[compañero]", alias: "[alias]", github: "[usuario_github]", slack: "[id_slack]" }
```

`me` firma los informes, se asigna las tareas y nunca es revisora de sus PR; `team` sirve para elegir
revisores y a quién avisar.

### `tools`: qué herramienta cubre cada función

```yaml
tools:
  tracker:                              # gestor de tareas
    adapter: clickup
    mcp: clickup
    workspaceId: "[workspace_id]"
    spaceId: "[space_id]"                  # el Space donde están las carpetas de los equipos
    devProject: "[proyecto_desarrollo]" # cómo se llaman las tareas de desarrollo
    taskUrl: "https://app.clickup.com/t/[workspace_id]/{id}"
  testcases:                            # gestor de casos
    adapter: testrail
    mcp: testrail
    url: "https://[empresa].testrail.io"
    defaultProject: { id: 1, name: "[proyecto_qa]" }
    bddTemplateId: 5
    priorities: { critical: 4, high: 3, medium: 2, low: 1 }
    fields:                             # system_name de tus campos custom
      scenario: custom_testrail_bdd_scenario
      team: custom_team                 # su opción por equipo va en teams[].testcases.lt
      taskUrl: custom_task_url
      role: { field: custom_role, default: ALL, options: { "1": { ALL: 1, EDU: 2 } } }
      labels: { field: custom_labels, projects: [2, 3] }
  design:    { adapter: figma, mcp: figma }
  chat:      { adapter: slack, mcp: slack, workspaceDomain: "[empresa].slack.com" }
  table:     { adapter: airtable, tokenEnv: AIRTABLE_PAT }
  browser:   { mcp: playwright }
  performance: { mcp: chrome-devtools }
```

- `adapter`: qué herramienta es. `mcp`: el nombre del servidor MCP en tu Claude Code (`claude mcp list`).
- `testcases.url` llega a los formularios como `{{config.testrailUrl}}`.
- Los tokens nunca van en el perfil: solo el nombre de la variable de entorno (`tokenEnv`).

De momento Tareas y Estadísticas solo saben leer de **ClickUp**. Los adaptadores para Jira, Linear y
GitHub Issues llegarán en la siguiente fase.

### `qa`: tus reglas

```yaml
qa:
  readyForQa: { tags: [qa-needed], statuses: [ready for qa] }   # cuándo una tarea está lista para QA
  finished:   { tags: [qa-done], statuses: [done, closed] }     # cuándo deja de estar pendiente
  taskId: "[PREFIJO]-\\d+"                                       # cómo reconocer un ID de tarea
  taskIdExample: "[PREFIJO]-123"
  qaTask:                                                        # la tarea de QA de cada desarrollo
    list: { id: "901…", name: QA Backlog }
    title: "QA: {equipo} - {resumen}"
    tags: [qa]
    status: to do
  bugs:
    qa:         { title: "Bug - {resumen}", tags: [qa], asSubtaskOf: devTask, status: to do }
    production: { title: "Bug - {resumen}", tags: [bug, production], status: to do }
    priorities:
      - { name: urgent, when: "pierde datos o bloquea a todos los usuarios" }
      - { name: low, when: "textos, maquetación" }
```

QAdash usa `readyForQa` y `finished` en la sección Tareas, y `taskId` para nombrar los enlaces. Las skills
usan `taskId` y `taskIdExample`, `qaTask` (`create-task-qa`, `ready-for-qa`), `bugs` y `bugTestData`
(`report-bug`, `bug-clickup-finder`).

### `teams`: equipos

```yaml
teams:
  - name: "[equipo]"
    folders: ["[carpeta del equipo]"]          # carpetas del gestor de tareas que son de este equipo
    areas: ["[zona de la app]"]              # zonas de la app, para deducir el equipo sin tarea
    tracker: { list: { id: "901…", name: "[lista del equipo]" } }   # dónde van sus bugs sueltos
    tags: ["[etiqueta del equipo]"]                    # etiquetas extra de sus bugs
    testcases: { lt: 12 }               # su opción en el campo de equipo del gestor de casos
    aliases: ["[otro nombre]"]                    # otros nombres del mismo equipo
    newTask:                            # /new-task, para el equipo de people.me.team
      ownerField: { id: "…", value: "…", label: "[equipo]" }   # campo custom «Owner», si lo hay
      featureFlag: { prefix: "FEAT_[EQUIPO]_", doc: "Doc de feature flags", examples: ["FEAT_[EQUIPO]_[QUE_HACE]"] }
```

Tareas y Estadísticas sacan el equipo de cada tarea de la carpeta de su lista (`folders`). Si una carpeta
no está en ningún equipo, se usa su nombre sin «Equipo». Las skills usan `folders` y `areas` para
deducir el equipo, `tracker.list` para dónde crear y `testcases.lt` al importar casos.

### `environments`

```yaml
environments:
  production: ["app.[dominio]"]
  productionUrl: "https://app.[dominio]"   # «producción», «en prod» en un mensaje
  staging: "staging.[dominio]"
  preview: "pr-*.preview.[dominio]"      # entornos por PR
  previewUrl: "https://pr-<n>.preview.[dominio]"
  previewIndex:                         # opcional: dónde se listan y despliegan los entornos por PR
    name: Previews
    url: "https://previews.[dominio]"
    deployUrl: "https://previews.[dominio]/deploy?branch=<rama>&pr=<n>"
  credentialsEnv: { email: QA_EMAIL, password: QA_PASSWORD }   # variables con la cuenta de prueba
```

`productionUrl` llega a los formularios como `{{config.productionUrl}}`.

### `sprints` y `stats`: la sección Estadísticas

```yaml
sprints:
  folder: "901…"                        # carpeta con una lista por sprint
  folderName: Sprints
  name: "Sprint {n}"
  lengthDays: 14
  startsOn: monday
  label: { scheme: none }               # none, number (sprint-N) o { scheme: pokemon, offset: 105 }
  board: { viewId: "…", name: QA board, url: "https://…" }   # vista de QA del sprint
stats:
  sprints: 6                            # cuántos sprints atrás, incluido el actual
  bugTags: [qa, production]             # etiquetas que cuentan como bug de QA
  qaTasksList: "901…"                   # lista de tareas de QA
```

Estadísticas necesita `sprints.folder` y `tools.tracker.spaceId`; sin ellos la sección dice que falta
configurarla.

### `release` y `support`: rutinas del equipo (opcionales)

```yaml
release:                                # /clickup-release-doc-qa y /clickup-report-qa
  doc: { id: "…", name: QA Releases, yearPage: { "2026": "…" }, template: "…" }
  pageUrl: "https://app.clickup.com/<ws>/v/dc/<doc>/<page_id>"
  notify: { channel: "#qa", channelId: "C…", people: [me, "[compañero]"] }
  dashboardUrl: "https://…"
  reportDir: qa-release-reports
support:                                # /dev-support: del canal de soporte a una tabla
  channel: { name: "#soporte", id: "C…" }
  table:
    base: app…
    records: tbl…
    types: tbl…
    origins: tbl…
    fields: { date: Fecha, link: Enlace, origin: Origen, type: Tipo, title: Título }
```

Si tu equipo no tiene esas rutinas, quita las secciones y oculta las skills en `dashboard.hiddenSkills`.

### `dashboard`: el menú y los informes

```yaml
dashboard:
  readModel: haiku                      # modelo de las lecturas cortas (Tareas, Estadísticas)
  hiddenSkills: [d2t]                   # skills que no salen
  categories:                           # grupos del menú, en orden; el resto va a «Otras»
    - { name: Diseño de tests, skills: [qa, qa-code] }
    - { name: Bugs, skills: [report-bug], collapsed: true }
  reports:                              # carpetas de informes hechos fuera de QAdash
    - { label: exploratorio, skill: qa-exploratorio, dir: "{{config.reportsRoot}}/dogfood-reports" }
    - { label: features, skill: qa, dir: "{{config.featuresDir}}", features: true }
```

En `reports`, `dir` usa las rutas de tu config personal (`featuresDir`, `reportsRoot`); `match` es una
regex sobre la ruta (por defecto `report.md` y `.html`); `features: true` cuenta cada carpeta con
`.feature` como un informe.

### `vars`

Variables extra para los formularios de las skills, que las usan como `{{config.<nombre>}}`.

## Qué falta

- **Adaptadores**: que Tareas, Estadísticas y «Creado en…» funcionen con Jira, Linear o GitHub Issues,
  y con gestores de casos distintos de TestRail.
- **Skills con otras herramientas**: las skills ya leen sus datos del perfil, pero sus pasos siguen
  usando las herramientas de ClickUp y TestRail.
