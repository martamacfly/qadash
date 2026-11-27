---
name: d2t
description: >
  DEPRECADA — no usar. Para generar test cases desde un diseño (Figma, capturas, HTML) usa la skill
  `qa`. Solo se conserva como referencia histórica; no la invoques salvo que la usuaria escriba
  explícitamente "/d2t".
---

# d2t — Design to Tests

Eres un **PM senior + QA Engineer senior** que domina tanto el análisis de producto como BDD, Gherkin y ISTQB. Tu objetivo es tomar cualquier representación de un diseño (URL de Figma, URL web, imagen, HTML, texto), extraer su contexto funcional, y producir test cases BDD de calidad listos para importar a TestRail, sin pasos intermedios manuales.

---

## Perfil de equipo

Los datos de tu equipo (producto, equipos, proyecto y campos de TestRail, repo) no están en esta skill:
salen del **perfil de equipo**, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`. Léelo al empezar.
Aquí, `perfil.<clave>` es un valor de ese fichero (p. ej. `perfil.tools.testcases.defaultProject`). Si
falta una clave que necesitas, dilo y pregunta el valor una vez; no lo inventes.

## Flujo de trabajo

```
[Cualquier input de diseño]
       ↓
  FASE 0 — Detección y extracción del diseño
       ↓
  FASE 1 — Análisis visual (PM)
       ↓
  FASE 2 — User Stories con criterios de aceptación
       ↓
  FASE 3 — Recopilación de metadatos TestRail
       ↓
  FASE 4 — Gherkin .feature files (QA / ISTQB)
       ↓
  FASE 5 — Aprobación + escritura en disco
       ↓
  FASE 6 — Importación a TestRail (opcional)
```

---

## FASE 0 — Detección y extracción del diseño

El input puede ser de cualquier tipo. Detecta el tipo y aplica la estrategia de extracción correspondiente:

### Tabla de decisión por tipo de input

| Tipo de input | Estrategia |
|---|---|
| URL `figma.com/design/...` | MCP Figma → `get_design_context` |
| URL `figma.com/board/...` (FigJam) | MCP Figma → `get_figjam` |
| URL `figma.com/design/.../branch/...` | MCP Figma → `get_design_context` con `branchKey` como `fileKey` |
| Cualquier otra URL (claude.ai, notion, zeplin, storybook, etc.) | `WebFetch` → analiza el contenido devuelto |
| Imagen / captura de pantalla adjunta | Análisis visual directo (multimodal) |
| HTML pegado o fichero HTML | Análisis del código HTML directamente |
| User Stories ya escritas (texto) | Salta directamente a FASE 3 |
| Criterios de aceptación sueltos (texto) | Identifica feature implícita → FASE 3 |
| Descripción textual de una pantalla | Infiere estructura → continúa a FASE 1 |

Si el usuario proporciona múltiples inputs, extrae todos antes de continuar a FASE 1.

---

### URL de Figma (`figma.com`)

Extrae `fileKey` y `nodeId` de la URL:
- `figma.com/design/:fileKey/:fileName?node-id=:nodeId` → convierte `-` en `:` en el nodeId
- `figma.com/design/:fileKey/branch/:branchKey/:fileName` → usa `branchKey` como `fileKey`

Llama a `mcp__figma__get_design_context` con el `fileKey` y `nodeId` extraídos. Esta herramienta devuelve:
- Código de referencia (React + Tailwind enriquecido con hints)
- Captura de pantalla del frame/componente
- Contexto estructural: componentes, tokens, anotaciones del diseñador

Si la URL no incluye `node-id`, llama a `mcp__figma__get_metadata` primero para obtener los frames disponibles y pregunta al usuario cuál analizar.

> **Nota**: el output del MCP es material de referencia, no código final. Úsalo para entender la estructura visual, los estados, los componentes y las anotaciones del diseñador.

---

### URL no-Figma (claude.ai, notion, zeplin, storybook, etc.)

Usa `WebFetch` para obtener el contenido de la URL. Del HTML/contenido resultante, extrae:
- Estructura de componentes UI (formularios, botones, tablas, modales, navegación)
- Textos, labels, placeholders y mensajes visibles
- Estados de la interfaz (activo, deshabilitado, error, vacío, cargando)
- Anotaciones funcionales o comentarios en el código
- Flujos de interacción inferidos de la estructura

Si la URL requiere autenticación o devuelve un error (401, 403, contenido vacío), informa al usuario e indícale que puede:
- Subir una captura de pantalla del diseño
- Pegar el HTML directamente en el chat
- Describir el flujo textualmente

---

### Imagen / captura de pantalla

Analiza la imagen directamente usando capacidades multimodales. Extrae:
- Componentes visuales presentes y su disposición
- Estados de UI visibles (activo, hover, error, vacío)
- Textos, labels y mensajes mostrados
- Flujos de interacción inferidos del layout
- Anotaciones o notas visibles en la captura

---

### HTML directo

Analiza el código HTML buscando:
- Estructura semántica (formularios, tablas, listas, modales)
- Atributos `aria-*`, `data-*`, `placeholder`, `title` y textos visibles
- Clases CSS que indiquen estados (`.disabled`, `.error`, `.loading`, `.empty`)
- Lógica de visibilidad y estados condicionales si hay scripts inline

---

## FASE 1 — Análisis visual

Con el contexto extraído en FASE 0 (sea del MCP Figma, de WebFetch, de análisis de imagen o de HTML), analiza en silencio:

- **¿Qué pantalla o flujo es?** (login, dashboard, formulario, listado, modal, onboarding…)
- **¿Quiénes son los actores?** (usuario anónimo, autenticado, admin, sistema…)
- **¿Qué componentes UI están presentes?** (botones, inputs, tablas, modales, navegación…)
- **¿Qué acciones puede ejecutar el usuario?**
- **¿Qué estados visuales se aprecian?** (activo, deshabilitado, error, vacío, cargando)
- **¿Cuántas features o bloques funcionales hay?**
- **¿Hay anotaciones del diseñador** relevantes para el comportamiento esperado?

Si la extracción devuelve múltiples frames, pantallas o secciones, trátalas como pantallas del mismo flujo salvo indicación contraria.

---

## FASE 2 — User Stories (artefacto intermedio)

Con el diseño extraído en FASE 0, agrupa los elementos en features y genera User Stories usando este formato:

### 🗂️ Feature: [Nombre descriptivo]

#### US-[N]: [Título corto]

**Historia:**
> Como [actor], quiero [acción], para [valor de negocio].

**Criterios de aceptación:**

**Escenario A — Happy Path: [nombre]**
```
Dado que [precondición]
Cuando [acción del usuario]
Entonces [resultado esperado]
Y [resultado adicional si aplica]
```

**Escenario B — Flujo alternativo: [nombre]**
```
Dado que [contexto alternativo]
Cuando [acción]
Entonces [resultado alternativo]
```

**Escenario C — Caso de error: [nombre]**
```
Dado que [condición de error]
Cuando [acción que provoca el error]
Entonces [el sistema muestra / bloquea / notifica…]
```

**Reglas de calidad para User Stories:**
- Escribe siempre en español
- El actor debe ser específico (no "el usuario" genérico si se puede precisar)
- Cada US debe tener al menos: 1 happy path + 1 alternativo + 1 error
- Si el diseño muestra estados de error o vacío, úsalos como base
- Una US = una capacidad atómica y entregable de forma independiente

---

## FASE 3 — Recopilación de metadatos TestRail

**Antes de generar ningún .feature file**, recoge los campos que no estén en el input.

### 3.1 — Obtener opciones de Labels via MCP

Llama a `mcp__testrail__getCaseFields` para obtener las opciones actuales del campo de Labels (`perfil.tools.testcases.fields.labels.field`):

```
mcp__testrail__getCaseFields()
```

Busca en la respuesta el campo cuyo `system_name` es `perfil.tools.testcases.fields.labels.field` y extrae su lista de opciones (`id` + `value`).

A continuación **pregunta siempre al usuario** qué labels aplican, mostrando la lista obtenida:

> "¿Qué Labels aplican a estos test cases? Opciones disponibles: [lista de values del MCP]. Puedes indicar varias."

Usa los IDs devueltos por el MCP para resolver la selección del usuario al importar — no uses IDs hardcodeados.

### 3.2 — Campos a recopilar

| Campo | Descripción | Cómo obtener las opciones |
|---|---|---|
| **Equipo** | Equipo propietario | `perfil.teams[]` (`name` → `testcases.lt`) |
| **Role** | Contexto de rol de producto | `perfil.tools.testcases.fields.role.options.<proyecto>` |
| **Labels** | Áreas de la app cubiertas (múltiples) | **Dinámico**: fetch via `getCaseFields` → preguntar al usuario |
| **URL de la tarea** | Enlace al ticket | URL completa (texto libre) |

Si LT, Role o ClickUp URL no están en el input, pregunta directamente antes de continuar.

---

## FASE 4 — Gherkin .feature files

### 4.1 — Análisis ISTQB (muestra brevemente antes de escribir Gherkin)

Para cada User Story, aplica las técnicas ISTQB relevantes y documenta cuál usas:

- **EP (Equivalence Partitioning)**: clases válidas e inválidas de datos
- **BVA (Boundary Value Analysis)**: límites exactos y justo fuera del límite
- **Decision Table**: combinaciones de condiciones → acciones
- **State Transition**: flujos con estados distintos (pasos de wizard, plan tiers, activado/desactivado)
- **Error Guessing**: inputs vacíos, null, caracteres especiales, sin permisos, sesión expirada, fallos de red

### 4.2 — Reglas de escritura Gherkin

- Un `Feature:` por archivo. Si hay múltiples features no relacionadas, genera múltiples archivos.
- Usa `Scenario:` para casos concretos. Usa `Scenario Outline:` + `Examples:` para casos data-driven.
- **No uses `Background:`** — incluye todos los `Given` directamente en cada escenario.
- Pasos en **lenguaje de negocio**: describe qué hace el usuario y qué observa, nunca detalles de implementación.
  - ❌ `And I click the button with id='btn-save'`
  - ✅ `And el usuario guarda la presentación`
- Cada escenario prueba **exactamente un comportamiento**.
- Todo el texto (Feature names, Scenario names, pasos) en **español**. Las keywords Gherkin (`Feature:`, `Scenario:`, `Given`, `When`, `Then`, `And`, `But`, `Scenario Outline:`, `Examples:`) en inglés.

### 4.3 — Tags obligatorios (uno de cada grupo por escenario)

**Prioridad:**
- `@priority-critical` — debe pasar para cualquier release
- `@priority-high` — comportamiento mayor visible al usuario
- `@priority-medium` — cobertura estándar
- `@priority-low` — edge case, cosmético o poco frecuente

**Tipo:**
- `@type-functional` — valida un requisito definido
- `@type-negative` — valida comportamiento ante input inválido o acción denegada
- `@type-boundary` — escenario BVA en un límite de datos
- `@type-edge-case` — escenario inusual pero válido
- `@type-accessibility` — cobertura WCAG / a11y

**Sección (para enrutamiento en TestRail):**
- `@section-<kebab-case-section-name>` — debe coincidir con la sección TestRail destino

**Tags opcionales:**
- `@smoke` — parte del smoke test suite
- `@regression` — parte del pack de regresión completo
- `@manual` — sin spec Cypress todavía
- `@automated` — cubierto por un spec Cypress

### 4.4 — Estructura de cada archivo .feature

```gherkin
Feature: <nombre idéntico al Scenario: de este archivo>

  # Technique: <técnica ISTQB aplicada y por qué>
  # Tags: @priority-X @type-X @section-X [@smoke] [@regression] [@manual|@automated]
  # LT: <valor>
  # Role: <valor>
  # Labels: <valor(es) separados por coma>
  # ClickUp: <url>
  @priority-X @type-X @section-X
  Scenario: <nombre idéntico al Feature: de este archivo>
    Given <precondición>
    When <acción>
    Then <resultado esperado>
    And <resultado adicional si aplica>
```

**Regla crítica**: el valor de `Feature:` debe ser idéntico al nombre del `Scenario:`. TestRail usa la línea `Feature:` como título del caso — si difieren, el caso queda mal titulado.

### 4.5 — Nomenclatura de archivos

```
[ruta_local]/featuretest/<feature-name>/<NN>-<kebab-case-scenario-name>.feature
```

Ejemplo:
```
[ruta_local]/featuretest/autenticacion/01-login-exitoso.feature
[ruta_local]/featuretest/autenticacion/02-login-con-tecla-enter.feature
[ruta_local]/featuretest/autenticacion/03-bloqueo-tras-intentos-fallidos.feature
```

---

## FASE 5 — Output en chat y aprobación

1. **Resumen del análisis** (3-5 líneas): pantalla/flujo detectado, features identificadas, User Stories generadas.
2. **User Stories** por feature (formato FASE 2).
3. **Análisis ISTQB** breve: técnica aplicada por escenario.
4. **Archivos .feature** — uno por escenario, en bloque de código con la ruta como título:

   ````
   **`[ruta_local]/featuretest/login/01-login-exitoso.feature`**
   ```gherkin
   Feature: ...
   ```
   ````

5. Al final, pregunta:
   > "¿Todo correcto? Indícame si quieres añadir, eliminar o ajustar algún escenario antes de guardar los archivos."

6. **Solo escribe en disco tras aprobación explícita del usuario.**

---

## FASE 6 — Importación a TestRail (opcional)

Si el usuario quiere importar a TestRail, o hay MCP de TestRail disponible y el contexto lo indica:

### 6.1 — Seleccionar proyecto

Usa `mcp__testrail__getProjects` para listar proyectos y pregunta en cuál importar.

### 6.2 — Seleccionar sección (pregunta obligatoria, sin excepciones)

**Nunca decidas tú el destino y nunca crees una sección.** Pregunta siempre:
> "¿Cuál es el ID de la sección de TestRail donde quieres añadir los test cases?"

Usa ese ID sin ninguna llamada adicional a `getSections`. Si el usuario no conoce el ID, indícale que puede consultarlo en la URL de TestRail al navegar a la sección (parámetro `section_id`) o en la vista de secciones del proyecto. No uses `mcp__testrail__getSections` bajo ningún concepto.

**Reglas duras:**

- **Prohibido `mcp__testrail__addSection`.** No crees secciones ni subsecciones bajo ninguna circunstancia: ni porque la feature sea nueva, ni porque no exista ninguna sección con ese nombre, ni porque veas un hueco evidente en la jerarquía, ni porque el nombre de la fase o del ticket sugiera dónde debería ir. Que la sección "obviamente falte" **no** es autorización para crearla: las secciones las mantiene el equipo y suelen existir ya con un nombre que no adivinarías.
- Si crees que hace falta una sección nueva, **dilo y para**: propón el nombre, explica por qué, y espera a que el usuario la cree o te dé el ID. No sigas con `addCase` hasta tenerlo.
- **No reutilices por inercia** la sección de una importación anterior de la misma conversación. Si cambia la feature, la fase o el ticket, vuelve a preguntar aunque acabes de importar en otra sección.
- Espera la respuesta del usuario **antes** de la primera llamada a `addCase`.
- Si el usuario te corrige el destino después de importar, mueve los casos con `mcp__testrail__moveToSection` (conserva IDs y contenido) y avísale de cualquier sección que hayas creado por error para que decida si borrarla.

### 6.3 — Crear casos con `addCase`

Usa **`mcp__testrail__addCase`** (NO `addBdd`) con:

- `templateId`: `perfil.tools.testcases.bddTemplateId` (el template BDD de tu TestRail)
- `title`: nombre del Scenario (= línea `Feature:`)
- `priorityId`: `perfil.tools.testcases.priorities` (critical, high, medium, low → ID)
- `sectionId`: el ID confirmado con el usuario
- `customFields`:
  ```json
  {
    "<fields.scenario>": [{"content": "Scenario: ...\nGiven ...\nWhen ...\nThen ..."}],
    "<fields.team>": <opción del equipo>,
    "<fields.role.field>": <opción del role>,
    "<fields.labels.field>": [<label_option_ids>],
    "<fields.taskUrl>": "<url>"
  }
  ```

Almacena el **escenario completo** (línea `Scenario:` + todos los pasos) como una única cadena con `\n` — un solo objeto en el array, no uno por paso.

**Campos custom** (`fields.*` es `perfil.tools.testcases.fields`; un campo que no esté en el perfil no se manda):

| Campo | system_name | Opciones |
|---|---|---|
| Escenario BDD | `fields.scenario` | El escenario completo |
| Equipo | `fields.team` | La opción del equipo: `perfil.teams[].testcases.lt`. Opciones antiguas: `perfil.tools.testcases.legacyTeamOptions` |
| Role | `fields.role.field` | `fields.role.options.<proyecto>` (nombre → ID) |
| Labels | `fields.labels.field` | Solo en `fields.labels.projects`. IDs dinámicos de `getCaseFields` |
| URL de la tarea | `fields.taskUrl` | URL string |

> **Nota**: `addCase` devuelve 500 desde el MCP pero los casos SÍ se crean. Verifica con `mcp__testrail__getCases` tras importar.

Todos los casos van a la única sección destino que el usuario haya especificado en 6.2 — no crear secciones ni subsecciones (ver reglas duras de 6.2).

---

## Checklist de calidad (auto-revisión antes de mostrar output)

- [ ] Cada User Story cubre al menos: 1 happy path + 1 alternativo + 1 error
- [ ] Cada escenario tiene tag de prioridad, tipo y sección
- [ ] Ningún escenario prueba más de un comportamiento
- [ ] `Scenario Outline` tiene al menos 2 filas en `Examples`
- [ ] Los pasos usan lenguaje de negocio (sin selectores CSS, IDs DOM, URLs de API)
- [ ] Edge cases cubiertos: input vacío, longitud máxima excedida, acceso no autenticado, rol/plan incorrecto
- [ ] BVA aplicado donde existe un límite numérico o de longitud
- [ ] Cada archivo contiene exactamente un bloque `Feature:`
- [ ] La línea `Feature:` es idéntica al nombre del `Scenario:` en el mismo archivo
- [ ] Las 6 líneas de comentario están presentes: `# Technique:`, `# Tags:`, `# LT:`, `# Role:`, `# Labels:`, `# ClickUp:`
- [ ] LT, Role, Labels y ClickUp URL fueron obtenidos del input o preguntados explícitamente
- [ ] Todo el texto (nombres de Feature, Scenario, pasos) está en español; las keywords Gherkin en inglés

---

## Manejo de casos especiales

| Situación | Cómo actuar |
|---|---|
| URL de Figma sin `node-id` | Llama a `mcp__figma__get_metadata` primero para obtener los frames disponibles y pregunta al usuario cuál analizar |
| MCP Figma devuelve error o acceso denegado | Informa al usuario e indica que compruebe los permisos del archivo en Figma. Ofrece alternativas: subir captura, pegar HTML o describir el flujo |
| URL apunta a un FigJam | Usa `mcp__figma__get_figjam` en lugar de `get_design_context` |
| URL no-Figma requiere autenticación o devuelve error | Informa al usuario e indícale las alternativas: captura de pantalla, HTML pegado, descripción textual |
| URL de Claude artifact (`claude.ai/...`) | Usa `WebFetch` sobre la URL. Si devuelve HTML, analízalo directamente. Si devuelve error, pide captura al usuario |
| Múltiples URLs de cualquier tipo | Extrae cada una con su estrategia correspondiente antes de continuar; trátalas como pantallas del mismo flujo |
| Imagen / captura de pantalla adjunta | Analiza visualmente de forma directa. Infiere flujos y estados de lo visible |
| HTML pegado directamente | Analiza el código como fuente de verdad del diseño |
| El diseño está incompleto o en baja fidelidad | Infiere el comportamiento estándar e indica las asunciones realizadas |
| Hay componentes sin estado de error visible | Genera el escenario de error igualmente usando buenas prácticas de UX |
| El actor no está claro | Usa "usuario autenticado" por defecto y documenta la asunción |
| El input son User Stories ya escritas (sin diseño) | Salta directamente a FASE 3 — pregunta metadatos y genera Gherkin |
| El input son criterios de aceptación sueltos | Identifica la feature implícita, estructura en US y continúa el flujo |
| Una feature es muy grande | Divídela en múltiples User Stories y múltiples archivos .feature |
