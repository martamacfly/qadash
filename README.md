<p align="center">
  <img src="docs/banner.jpg" alt="QAdash: tus skills de QA, sin terminal" width="100%">
</p>

# QAdash

Dashboard local para lanzar skills de QA de [Claude Code](https://claude.com/claude-code) desde el
navegador. Eliges una skill, rellenas su formulario y Claude hace el trabajo con tu propio login, tus
MCP y tu `CLAUDE.md`. Tú solo contestas cuando pregunta algo o pide permiso. Lo que genera (informes,
`.feature`, casos, bugs y tareas) queda recogido en *Ejecuciones* e *Informes*.

Ni el dashboard ni las skills llevan datos de ninguna empresa. Lo que es propio de cada equipo
(herramientas, etiquetas, estados, equipos, entornos, sprints, personas, IDs) va en un
[**perfil de equipo**](profiles/README.md): un YAML que lees y cambias tú.

## Qué hace

- **Skills con formulario**: cada skill tiene su formulario, plantillas para relanzarla con un clic y el
  prompt que se enviará.
- **Ejecuciones en vivo**: el chat con Claude, las fases, lo creado y los ficheros generados. Las preguntas
  y los permisos salen como tarjetas; te avisa con una notificación cuando te toca.
- **Informes**: junta lo que generan las ejecuciones y lo que hay en tus carpetas de informes, con los
  resultados de `qa-auto` por feature, lo pendiente de revisar y la cobertura exploratoria.
- **Pendiente de QA por equipo** (Tareas) y **Estadísticas por sprint**, leídos del gestor de tareas.
- **Ajustes**: edita tu perfil de equipo desde el navegador (herramientas, reglas de QA, equipos,
  entornos…) y comprueba si los MCP de tu Claude Code responden.
- **Revisión con ojos nuevos**: un agente sin contexto (`qa-revisor`) revisa los Pass, la spec y los
  hallazgos antes de darlos por buenos.

Solo escucha en `127.0.0.1`: cada persona lo arranca en su ordenador con su propio Claude.

## Qué hay en el repo

| Carpeta | Qué es |
|---|---|
| [`dashboard/`](dashboard/) | El dashboard: servidor Node (`server.mjs`), interfaz (`public/`), config personal de ejemplo y un formulario por skill (`manifests/`). Su [README](dashboard/README.md) explica cada sección. |
| [`profiles/`](profiles/) | Perfiles de equipo. Trae solo `plantilla/`, vacía: tu perfil nace de ella y no se sube al repo. Su [README](profiles/README.md) explica el formato. |
| [`skills/`](skills/) | Las skills de QA. Su [README](skills/README.md) tiene la ficha de cada una. |
| [`agents/`](agents/) | `qa-revisor`, el agente sin contexto que usan varias skills para revisar. |
| [`evals/`](evals/) | La evaluación de activación de skills (la usa `/qa-evals`). |
| [`device-profiles/`](device-profiles/) | Perfiles de dispositivo para «En móviles» de `qa-auto` y `qa-exploratorio`. |

## Requisitos

- **Node.js 20 o superior** (probado con Node 24).
- **Claude Code** instalado y con sesión iniciada: `claude` funciona en tu terminal.
- **Los MCP de tus herramientas**, configurados en tu Claude Code (`claude mcp list` para verlos). Cada
  skill solo necesita los suyos:

  | Función | MCP que usan las skills hoy | Lo usan |
  |---|---|---|
  | Gestor de casos | TestRail | `qa`, `qa-code`, `qa-regresion`, `qa-drift`, `qa-auto`, `ready-for-qa`… |
  | Gestor de tareas | ClickUp | `report-bug`, `create-task-qa`, `bug-clickup-finder`, `ready-for-qa`, Tareas, Estadísticas… |
  | Navegador | Playwright (opcional: `playwright-firefox`, `playwright-webkit`) | `qa-auto`, `qa-exploratorio`, `accessibility-check`, `fix-bug` |
  | Rendimiento | Chrome DevTools | `performance-check` |
  | Diseño | Figma | `qa`, `pm-user-stories`, `qa-analitico` |
  | Chat y tablas | Slack, Airtable | `dev-support`, `clickup-release-doc-qa`, `new-task` |

## Instalación

```bash
git clone https://github.com/martamacfly/qadash.git
cd qadash/dashboard
npm install
npm run setup
```

`npm run setup` te pregunta (con valores propuestos; Enter para aceptarlos) y:

1. Crea tu config personal, `dashboard/config/qadash.config.local.yaml`, con tus rutas, y tu **perfil de
   equipo** vacío en `profiles/mi-equipo/` (a partir de `profiles/plantilla/`). Ninguno de los dos se sube
   al repo.
2. Enlaza en `~/.claude/skills` las skills del repo que te falten, y también el agente `qa-revisor`
   (`~/.claude/agents`), la evaluación de activación (`~/.claude/evals`) y los perfiles de dispositivo (en
   tu carpeta de features). Son enlaces, no copias: con `git pull` se actualizan solos.
3. Te ofrece añadir a `~/.claude/CLAUDE.md` dos líneas que usan las skills:
   - `[ruta_local] = <tu carpeta>`: tu carpeta de trabajo (la que contiene `featuretest`).
   - `[perfil_qa] = <ruta>/profile.yaml`: tu perfil de equipo, de donde las skills sacan listas, equipos,
     etiquetas, entornos e IDs.

No sobrescribe nada sin preguntarte.

### Rutas que te pide

| Ruta | Para qué |
|---|---|
| Carpeta donde arranca Claude | El repo de tu producto: de ahí salen su `CLAUDE.md`, memoria y MCP del proyecto. |
| Carpeta de features (`featuretest`) | Donde viven los `.feature`, los `execution-logs` de `qa-auto` y los perfiles de dispositivo. |
| Carpeta de informes | La que contiene `dogfood-reports`, `accessibility-reports`, `performancetest`… |
| Perfil de equipo | Un nombre (`mi-equipo` por defecto: se crea vacío) o la ruta a la carpeta de un perfil que ya tengas. |

Si alguna carpeta todavía no existe, puedes aceptarla igualmente: las skills la crean al guardar.

## Configurar tu equipo

QAdash empieza **sin ninguna configuración**: ni empresa, ni herramientas, ni equipos. Tras instalarlo:

1. Arranca QAdash y entra en **Ajustes** (la rueda dentada de la barra de iconos).
2. Rellena, pestaña a pestaña, lo de tu equipo:
   - **Herramientas**: qué gestor de tareas, gestor de casos, diseño y chat usáis, con el nombre de su MCP.
     Arriba ves qué MCP tiene tu Claude Code y si responden.
   - **Reglas de QA**: con qué etiquetas y estados marcáis lo que está listo para QA, y cómo son vuestras
     tareas de QA y vuestros bugs.
   - **Equipos**: cada equipo con sus carpetas, su lista y su opción en el gestor de casos.
   - **Entornos**, **Producto y personas** y **Sprints y estadísticas**.
   - **Avanzado**: el YAML entero, para lo que no tiene formulario (release, soporte, menú de skills…).
3. Pulsa **Guardar**. QAdash lo usa al momento, y las skills en su siguiente ejecución.

Todo se guarda en `profiles/mi-equipo/profile.yaml`, que git ignora. Las skills lo encuentran con esta
línea de `~/.claude/CLAUDE.md` (el setup te la ofrece):

```text
[perfil_qa] = [ruta_local]/qadash/profiles/mi-equipo/profile.yaml
```

Si quieres compartir el perfil con tu equipo, guárdalo en un repo privado vuestro y apúntalo con
`profile: [ruta_al_perfil]` en tu config personal. El formato completo, con ejemplos, está en
[`profiles/README.md`](profiles/README.md).

## Uso

```bash
cd qadash/dashboard
npm start
```

Abre <http://localhost:4000>. Para pararlo, `Ctrl+C` en esa terminal. Para cambiar el puerto:
`PORT=4100 npm start` (en PowerShell, `$env:PORT=4100; npm start`).

## Windows

Funciona en Windows con estas diferencias:

- El setup enlaza las carpetas con *junctions*, que no piden permisos de administrador.
- El agente y los perfiles de dispositivo son ficheros: sin el modo desarrollador de Windows se enlazan
  con *hard links*. Si un `git pull` cambia esos ficheros, vuelve a ejecutar `npm run setup`.
- El ejecutable de Claude se deja vacío y se usa el que trae el Agent SDK, con tu mismo login.
- El botón **Publicar** de Informes solo funciona en macOS (abre Terminal o Warp). En Windows, publica
  desde Claude Code con `publica <fichero> con qa-artefact`.

## Actualizar

```bash
git pull
cd dashboard && npm install
```

Las skills, el agente y la evaluación están enlazados, así que se actualizan con el `git pull`. Si se
añade una skill nueva, `npm run setup` la enlaza.

## Qué no se sube al repo

- `dashboard/config/*.local.yaml`: tu config personal.
- `dashboard/data/`: el historial de ejecuciones y los adjuntos.
- `node_modules/`.
- Credenciales: los usuarios de prueba (`qa-users.json`), las sesiones de Playwright (`.auth/`) y los
  `.env` están en el `.gitignore`. Nunca los añadas aquí.

## Estado y siguientes pasos

El dashboard y las skills ya leen del perfil todo lo que es de cada equipo. Falta:

1. **Adaptadores por herramienta**: hoy Tareas, Estadísticas, «Creado en…» y los pasos de las skills
   usan ClickUp y TestRail. El plan es describir cada herramienta (Jira, Linear, GitHub Issues, Xray,
   Qase…) en un adaptador y elegirlo en el perfil.

## Licencia

[MIT](LICENSE).
