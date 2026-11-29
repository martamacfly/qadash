<p align="center">
  <img src="docs/banner.jpg" alt="QAdash: tus skills de QA, sin terminal" width="100%">
</p>

<p align="center"><sub>Un proyecto de <strong>Piconera Tech</strong></sub></p>

# QAdash

Dashboard local para lanzar skills de QA de [Claude Code](https://claude.com/claude-code) desde el
navegador. Eliges una skill, rellenas su formulario y Claude hace el trabajo con tu propio login, tus
MCP y tu `CLAUDE.md`. Tú solo contestas cuando pregunta algo o pide permiso. Lo que genera (informes,
`.feature`, casos, bugs y tareas) queda recogido en un solo sitio.

QAdash empieza **sin ninguna configuración**: ni empresa, ni herramientas, ni equipos. Lo propio de tu
equipo lo rellenas tú en **Ajustes** y se guarda en un [perfil de equipo](profiles/README.md) que no se
sube al repo.

**Índice**

1. [Antes de empezar](#1-antes-de-empezar)
2. [Instalación](#2-instalación)
3. [Primera configuración](#3-primera-configuración)
4. [Arrancar y parar](#4-arrancar-y-parar)
5. [Uso del día a día](#5-uso-del-día-a-día)
6. [Actualizar](#6-actualizar)
7. [Problemas frecuentes](#7-problemas-frecuentes)
8. [Qué hay en el repo](#8-qué-hay-en-el-repo)

---

## 1. Antes de empezar

Necesitas:

- **Node.js 20 o superior**. Compruébalo con `node -v`.
- **Claude Code** instalado y con la sesión iniciada: `claude` tiene que funcionar en tu terminal. Si
  no, `claude auth login`.
- **Los MCP de tus herramientas** en tu Claude Code (`claude mcp list` para verlos, `claude mcp add`
  para añadirlos). Cada skill solo necesita los suyos:

  | Función | MCP que usan las skills hoy | Lo usan |
  |---|---|---|
  | Gestor de casos | TestRail | `qa`, `qa-code`, `qa-regresion`, `qa-drift`, `qa-auto`, `ready-for-qa`… |
  | Gestor de tareas | ClickUp | `report-bug`, `create-task-qa`, `bug-clickup-finder`, `ready-for-qa`, Tareas, Estadísticas… |
  | Navegador | Playwright (opcional: `playwright-firefox`, `playwright-webkit`) | `qa-auto`, `qa-exploratorio`, `accessibility-check`, `fix-bug` |
  | Rendimiento | Chrome DevTools | `performance-check` |
  | Diseño | Figma | `qa`, `pm-user-stories`, `qa-analitico` |
  | Chat y tablas | Slack, Airtable | `dev-support`, `clickup-release-doc-qa`, `new-task` |

  Puedes instalar QAdash sin tenerlos todos: en Ajustes verás cuáles faltan.

## 2. Instalación

**1. Descarga el repo** y entra en la carpeta del dashboard:

```bash
git clone <url-de-este-repo> qadash
cd qadash/dashboard
```

**2. Instala las dependencias:**

```bash
npm install
```

**3. Ejecuta el asistente de configuración:**

```bash
npm run setup
```

Te hace unas preguntas, con un valor propuesto entre corchetes (Enter para aceptarlo):

| Te pregunta | Qué poner |
|---|---|
| Carpeta donde arranca Claude | El repo de tu producto: de ahí salen su `CLAUDE.md`, su memoria y sus MCP de proyecto. |
| Carpeta de features | Donde guardas los `.feature` y donde `qa-auto` deja sus `execution-logs`. Si no existe, acéptala igual. |
| Carpeta de informes | Donde las skills dejan sus informes (`dogfood-reports`, `accessibility-reports`…). |
| Perfil de equipo | Déjalo en `mi-equipo`: se crea vacío para rellenarlo en Ajustes. |

Y después:

- Crea tu config personal, `dashboard/config/qadash.config.local.yaml`, y tu perfil vacío,
  `profiles/mi-equipo/profile.yaml`. Ninguno de los dos se sube al repo.
- Enlaza en `~/.claude/skills` las skills del repo, y también el agente `qa-revisor`, la evaluación de
  activación y los perfiles de dispositivo. Son enlaces, no copias: se actualizan con `git pull`.
- Te ofrece añadir dos líneas a `~/.claude/CLAUDE.md`, que es como las skills encuentran tus datos:

  ```text
  [ruta_local] = [tu carpeta de trabajo]
  [perfil_qa] = [ruta_al_repo]/profiles/mi-equipo/profile.yaml
  ```

No sobrescribe nada sin preguntarte.

> **En Windows** funciona igual, con tres diferencias: las carpetas se enlazan con *junctions* (no
> piden permisos de administrador); el agente y los perfiles de dispositivo, si no tienes el modo
> desarrollador, con *hard links* (vuelve a ejecutar `npm run setup` si un `git pull` los cambia); y el
> botón **Publicar** de Informes solo funciona en macOS.

## 3. Primera configuración

Arranca QAdash (siguiente apartado), abre <http://localhost:4000> y entra en **Ajustes**, la rueda
dentada de la barra de iconos. Rellena, pestaña a pestaña, lo de tu equipo:

| Pestaña | Qué pones |
|---|---|
| **Herramientas** | Qué gestor de tareas, gestor de casos, diseño y chat usáis, y el nombre de su MCP. Arriba ves los MCP de tu Claude Code y si responden («↻ Comprobar»). |
| **Reglas de QA** | Con qué etiquetas y estados marcáis lo que está listo para QA y lo que ya no, el formato de vuestros IDs de tarea, y cómo son vuestras tareas de QA y vuestros bugs. |
| **Equipos** | Cada equipo con sus carpetas en el gestor de tareas, las zonas de la app de las que se ocupa, su lista y su opción en el gestor de casos. |
| **Entornos** | La URL de producción, staging, el patrón de los entornos por PR y las variables de entorno con la cuenta de prueba. |
| **Producto y personas** | El repo del producto, tus datos (firma de los informes) y tu equipo (revisores, a quién avisar). |
| **Sprints y estadísticas** | Dónde están los sprints, si lleváis etiqueta de sprint y qué cuenta Estadísticas. |
| **Avanzado (YAML)** | El perfil entero, para lo que no tiene formulario: release, soporte, prioridades, menú de skills, carpetas de informes. |

Pulsa **Guardar** en cada pestaña. QAdash lo aplica al momento y las skills lo leen en su siguiente
ejecución. Lo que dejes vacío no se inventa: la skill que lo necesite te lo preguntará.

Para compartir el perfil con tu equipo, guárdalo en un repo privado vuestro y apúntalo desde tu config
personal con `profile: [ruta_al_perfil]`. El formato completo está en [`profiles/README.md`](profiles/README.md).

## 4. Arrancar y parar

Desde `qadash/dashboard`:

```bash
npm start
```

Abre <http://localhost:4000>. Para pararlo, `Ctrl+C` en esa terminal. Solo escucha en `127.0.0.1`:
cada persona lo arranca en su ordenador con su propio Claude.

Para usar otro puerto: `PORT=4100 npm start` (en PowerShell, `$env:PORT=4100; npm start`).

**Atajo opcional.** Para arrancarlo con `qadash` desde cualquier carpeta, añade esto a tu perfil de
PowerShell (`notepad $PROFILE`) cambiando la ruta:

```powershell
function qadash { npm --prefix "[ruta_al_repo]\dashboard" start }
```

En bash o zsh, a tu `~/.bashrc` o `~/.zshrc`:

```bash
alias qadash='npm --prefix "[ruta_al_repo]/dashboard" start'
```

## 5. Uso del día a día

La barra de iconos de la izquierda lleva a cada sección:

- **Inicio**: lo que te toca contestar, tus skills favoritas y los últimos informes.
- **Skills**: elige una skill, rellena su formulario y pulsa **Lanzar** (o `Ctrl+Enter` / `⌘Enter`).
  Puedes arrastrar o pegar ficheros en los campos que los admiten, marcar favoritas con ★ y guardar el
  formulario como plantilla para relanzarlo con un clic.
- **Ejecuciones**: cada ejecución con su chat, sus fases, lo que ha creado y los ficheros que ha
  generado. Están agrupadas en *Te toca*, *En marcha* y *Terminadas*.
- **Informes**: todo lo que generan las skills, incluidos los resultados de `qa-auto` por feature, lo
  pendiente de revisar y la cobertura exploratoria.
- **Tareas**: lo pendiente de QA en vuestro gestor de tareas, por equipo. «Arrancar QA» abre
  `/ready-for-qa` con la tarea.
- **Estadísticas**: bugs y tareas de QA por sprint y por equipo.
- **Ajustes**: tu perfil de equipo.

**Cómo se contesta a Claude:**

- Las preguntas con opciones salen como tarjetas con botones.
- Los permisos que el modo automático no resuelve solo salen como tarjeta **Permitir / Denegar**.
- Las preguntas abiertas: Claude termina su turno y la ejecución pasa a *Te toca*. Contestas en el chat.
- Una ejecución cortada o terminada se retoma escribiendo en su chat.

Te avisa con una notificación del sistema cuando una ejecución necesita respuesta o termina. `Ctrl+K`
(`⌘K` en Mac) busca cualquier skill, plantilla, ejecución o informe.

El detalle de cada sección y cómo añadir skills al dashboard está en
[`dashboard/README.md`](dashboard/README.md). La ficha de cada skill, en [`skills/README.md`](skills/README.md).

## 6. Actualizar

```bash
git pull
cd dashboard && npm install
```

Las skills, el agente y la evaluación están enlazados, así que se actualizan con el `git pull`. Si llega
una skill nueva, `npm run setup` la enlaza. Tu config personal y tu perfil no se tocan.

## 7. Problemas frecuentes

| Qué ves | Qué hacer |
|---|---|
| Al arrancar: «Falta configurar las rutas: cambia [ruta_local]…» | Ejecuta `npm run setup`, o cambia los `[ruta_local]` de `dashboard/config/qadash.config.local.yaml`. |
| «Failed to authenticate» o «login reached its time limit» | Tu sesión de Claude Code ha caducado: `claude auth login` y pulsa «Reintentar» o «↻ Actualizar». |
| Tareas o Estadísticas no leen nada | Rellena Herramientas, Reglas de QA y Sprints en Ajustes, y comprueba que el MCP del gestor de tareas sale «conectado». |
| En Ajustes, un MCP sale «no configurado» | No está en `claude mcp list`: añádelo con `claude mcp add` y pulsa «↻ Comprobar». |
| Una skill sale atenuada, «sin instalar» | Ejecuta `npm run setup` para enlazarla. |
| `EADDRINUSE` al arrancar | El puerto 4000 está ocupado: para el otro QAdash o usa `PORT=4100`. |
| Una skill te pregunta datos de tu equipo | Falta esa clave en tu perfil: rellénala en Ajustes para que no vuelva a preguntar. |

## 8. Qué hay en el repo

| Carpeta | Qué es |
|---|---|
| [`dashboard/`](dashboard/) | El dashboard: servidor Node (`server.mjs`), interfaz (`public/`), config personal de ejemplo y un formulario por skill (`manifests/`). |
| [`profiles/`](profiles/) | Solo la plantilla de perfil, vacía. Tu perfil nace de ella y git lo ignora. |
| [`skills/`](skills/) | Las skills de QA. |
| [`agents/`](agents/) | `qa-revisor`, el agente sin contexto con el que varias skills revisan su trabajo. |
| [`evals/`](evals/) | La evaluación de activación de skills (la usa `/qa-evals`). |
| [`device-profiles/`](device-profiles/) | Perfiles de dispositivo para «En móviles» de `qa-auto` y `qa-exploratorio`. |

**No se sube nunca:** tu config personal (`dashboard/config/*.local.yaml`), tu perfil (`profiles/*`
salvo la plantilla), el historial de ejecuciones (`dashboard/data/`), los usuarios de prueba
(`qa-users.json`), las sesiones de Playwright (`.auth/`) y los `.env`.

**Siguiente paso del proyecto:** adaptadores por herramienta. Hoy Tareas, Estadísticas y los pasos de
las skills usan ClickUp y TestRail; la idea es poder elegir Jira, Linear, GitHub Issues, Xray o Qase en
el perfil.

## Licencia

[MIT](LICENSE) · © 2026 Piconera Tech

<p align="center"><sub>Hecho con cariño por <strong>Piconera Tech</strong></sub></p>
