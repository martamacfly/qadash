---
name: qa-artefact
description: >
  Publica cualquier entregable de QA (auditoría, matriz de acceso/gating, smoke sheet,
  guía/wiki interna, matriz de test cases ejecutable, resumen de hallazgos, ficha de cómo
  funciona una skill) como un Artifact de claude.ai usando un sistema de diseño propio
  para QA: tokens CSS con patrón triple de dark-mode, tipografía IBM Plex (mono para
  datos/badges/código, sans para cuerpo, serif/display para títulos), badges de
  severidad/estado, finding-cards con barra lateral de color, tablas con cabecera sticky,
  checklists interactivas con localStorage + barra de progreso, y (para fichas de skill)
  flow de pasos numerados, invoke-box, code-block con syntax highlighting y criteria-list.
  Evita reinventar el diseño cada vez — parte siempre de templates/base.html de esta skill.
  Úsala cuando el usuario pida: "pásalo a artifact", "haz un artifact de esto", "publícalo
  con mi estilo de siempre", "quiero verlo bonito/visual", "como los otros artifacts que
  tengo", "artefacto QA", "documenta esta skill visualmente", o cuando tras generar un
  informe/matriz/checklist (con accessibility-check, qa-exploratorio, qa-regresion, un análisis de
  código, etc.) el usuario quiera una versión visual y compartible en vez de markdown plano.
  NO usar para: generar .feature files para TestRail (eso es qa/qa-code),
  guardar un informe solo en markdown en disco (eso ya lo hacen accessibility-check/qa-exploratorio
  por su cuenta), ni para artifacts que no sean de QA (decks, documentos genéricos — para
  eso usa el flujo normal de Artifact con la skill artifact-design).
---

# qa-artefact — sistema de diseño personal para Artifacts de QA

Los artefactos de QA se piden siempre con el mismo tipo de diseño: un sistema
tipográfico y de tokens ya validado en 6+ artifacts publicados (auditorías de accesibilidad,
matrices de acceso/gating, smoke sheets, guías internas, matrices de test cases). Esta skill
fija ese sistema para que no haya que reinventarlo ni pedirlo de nuevo cada vez.

**Antes de escribir el archivo**, sigue cargando `artifact-design` (y `artifact-capabilities`
si el artefacto necesita algo con estado — ver más abajo) como exige el flujo normal de
Artifact: esta skill no sustituye esas reglas base (tamaño, scripts permitidos, contrato de
la página), las complementa con la capa de estilo y componentes específicos de QA.

## Flujo

1. **Identifica el arquetipo** según el contenido (tabla abajo).
2. **Copia `templates/base.html`** como punto de partida — no generes el CSS desde cero.
3. **Elige un color `--accent`** para ese artefacto (ver "Color de acento") y **reparte los destacados `.hl-*`** por secciones, stat-cards, chips y tags (ver "Colores destacados"). Un artefacto no debe quedar monocromo.
4. **Quita los bloques de componentes que no apliquen** al arquetipo elegido y rellena con el contenido real.
5. Carga `artifact-design` (obligatorio) y, si hay checklists/progreso que deban persistir, ya están resueltos con `localStorage` en la plantilla — no hace falta la capability `db` salvo que el usuario pida que el estado se comparta entre viewers.
6. Publica con la herramienta `Artifact`. Si es una actualización de un artefacto ya existente, usa su `url` (busca con `Artifact action:"list"` si no la tienes).
7. Cierra con una frase, no la reproduzcas entera en el chat — el valor está en el link.

## Arquetipos — cuál usar según el contenido

| Contenido | Arquetipo | Componentes clave | Ejemplo real |
|---|---|---|---|
| Auditoría (accesibilidad, código, seguridad) con hallazgos priorizados | **Informe/Auditoría** | eyebrow→h1→subhead→meta→veredicto, scorecard (grid de stats por severidad), finding-cards con barra lateral, tabla de checklist final | Auditoría Accesibilidad en PIs |
| Referencia técnica larga y navegable (matriz de permisos, inventario de features, arquitectura) | **Documento de referencia** | sidebar TOC sticky, layer-cards, tablas con pills allow/deny, finding-cards para gaps, sección de checklist colapsable | Matriz de Acceso a IA |
| Checklist de verificación manual por app/módulo | **Checklist/Smoke sheet** | barra de progreso sticky, app-cards colapsables (`<details>`), items con checkbox + localStorage | Smoke Sheet |
| Guía/wiki interna con howtos, comandos, prompts | **Docs/Wiki** | sidebar con buscador, secciones coloreadas por categoría (dot de color por sección), code-blocks con botón copiar | QA Help |
| Suite de test cases ejecutable (rol × plan × contexto, con resultado esperado) | **Matriz de test ejecutable** | stat-cards de resumen, toolbar de filtros (búsqueda + selects), tabla sticky con pills de resultado esperado y botones pass/fail por fila, todo persistido en localStorage | Casos de Prueba de Acceso IA |
| Documentación de una skill/proceso propio: cómo funciona, cómo se invoca, qué inputs acepta, cuándo usarla | **Ficha de skill** | skill-badge + invoke-box, flow de pasos numerados, code-block con syntax highlighting, callouts (nota/atención/no-hacer), input-grid de tipos de input aceptados, criteria-list de cuándo usar/no usar, tags | 15 fichas en `Documents/qa-skills-info/` |

Si el contenido no encaja limpio en uno solo, combina componentes (p. ej. informe + checklist final es habitual) — la plantilla los tiene todos disponibles.

## El sistema de diseño (fijo)

### Tokens y dark-mode — patrón triple, siempre igual

Todo artefacto define sus tokens tres veces con la misma estructura (esto es exacto en los
6 artifacts de referencia, no varía):

```css
:root{
  --bg: ...; --surface: ...; --surface-2: ...;
  --text: ...; --text-muted: ...;
  --border: ...; --border-strong: ...;
  --accent: ...; --accent-soft: ...; --accent-ink: ...;
  --shadow: 0 1px 2px rgba(x,x,x,.05), 0 8px 24px -12px rgba(x,x,x,.15);
}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){ /* mismas variables, valores oscuros */ }
}
:root[data-theme="dark"]{ /* idénticas al bloque anterior, para forzado manual */ }
```

No te saltes el tercer bloque (`[data-theme="dark"]`) aunque parezca redundante con el
`@media` — es lo que permite forzar el tema manualmente y es parte fija del sistema.

**Modo oscuro por defecto.** Los artefactos se publican siempre en oscuro: `templates/base.html`
lleva `<html lang="es" data-theme="dark">`, así que se ven oscuros aunque el sistema de quien
los abre esté en claro. Conserva ese atributo. Solo si la usuaria pide expresamente un
artefacto claro, cámbialo a `data-theme="light"` (los tres bloques de tokens no se tocan).
El informe REPORT-QA-AUTO de `qa-auto` (`templates/report-qa-auto.html`) sigue la misma regla.

### Tipografía — siempre IBM Plex

- **IBM Plex Mono**: badges, pills, meta-info, kickers/eyebrows, código, cifras de stats (`font-variant-numeric: tabular-nums`), referencias archivo:línea. Es la fuente de "esto es un dato", no de prosa.
- **IBM Plex Sans**: cuerpo de texto, párrafos, listas.
- **IBM Plex Serif** (o **Fraunces** para un tono más editorial en guías/wikis): `h1`/`h2`/`h3` en documentos largos de referencia. En informes de auditoría cortos, los headings pueden ir en Sans con `font-weight:800` en vez de serif — ambas variantes existen en los artifacts de referencia, elige según si el documento es "informe" (sans, más denso) o "referencia/guía" (serif, más editorial).

Carga siempre con `<link rel="preconnect">` + `<link rel="stylesheet" href="fonts.googleapis.com/css2?family=...">` (o `@import` dentro del `<style>`), nunca fuentes del sistema como protagonistas.

### Componentes

- **Cabecera**: `eyebrow` (mono, uppercase, con punto/línea decorativa) → `h1` (clamp, negrita, `letter-spacing` negativo, `text-wrap:balance`) → `subhead`/`hero-desc` (`--text-muted`, max 60-68ch) → `meta-row` (mono, fecha/entorno/auditor) → caja `verdict` opcional (borde izquierdo de color acento, resume el veredicto en una frase).
- **Badges/pills**: fondo "soft" (mezcla del color al ~10-15% sobre la superficie) + texto en el color saturado. Rectangulares `border-radius:4-6px` para severidad/tags técnicos (mono); pill `border-radius:999px` para estado (pass/fail/allow/deny).
- **Finding-card**: tarjeta con `::before` de 3-4px de color por severidad a la izquierda, cabecera con badge + wcag/ref badge, cuerpo con `dl`/`kv-grid` y opcionalmente `fix-box` (recomendación) y `evidence` (captura).
- **Tablas**: siempre envueltas en `.tbl-wrap`/`.table-scroll` con `overflow-x:auto`, cabecera `sticky` en `--surface-2` uppercase mono, zebra o hover en `--surface-2`, `border-radius:10px` en el contenedor.
- **Stat/scorecard**: grid de 2-5 columnas, cada celda con cifra grande en mono (`tabular-nums`) coloreada por categoría + label pequeño debajo.
- **Checklist interactiva**: `<details class="app-card">` colapsable + `<ul class="checklist">` con checkboxes custom, progreso agregado en una barra sticky, todo persistido en `localStorage` (clave única por artefacto, namespaced tipo `<slug>-state-v1`). Este patrón es el que convierte un documento estático en "ejecutable" —úsalo siempre que haya casos/pasos que alguien vaya a marcar mientras prueba.
- **Sidebar TOC**: solo en documentos largos (>4-5 secciones). Sticky, con buscador si el contenido es tipo wiki. En móvil colapsa a topbar + drawer (ver `templates/base.html`).
- **Footer**: mono, `border-top`, con el alcance/fuente del análisis y fecha. Es donde va la atribución ("Autor <perfil.people.me.name>", del perfil de equipo que indica `[perfil_qa]` en tu `CLAUDE.md`; sin perfil, sin nombre) cuando no está ya en el `meta-row` de cabecera. En `templates/base.html`, cambia `NOMBRE_AUTOR` por ese nombre (o quita la línea).
- **Ficha de skill** (arquetipo, ver `templates/base.html` sección "cómo funciona"): `skill-badge` (pill mono uppercase) + `invoke-box` (mono, muestra el comando/trigger); `flow`/`flow-step`/`step-num`/`step-body` para el proceso paso a paso, con línea conectora vertical en gradiente `accent→border`; `code-block` de fondo oscuro fijo (`#1c2128`, no depende del tema claro/oscuro de la página — es convención tipográfica de bloque de código) con tokens `.kw`/`.str`/`.cmt`/`.key` para syntax highlighting; `callout`/`.warn`/`.success`/`.danger` para notas con barra lateral; `input-grid`/`input-card`/`input-icon` para los tipos de input que acepta; `criteria-list` (`.yes`/`.no` con ✓/✕) para "cuándo usar / cuándo no"; `tags` para triggers y palabras clave. Extraído de 15 documentos en `Documents/qa-skills-info/`: la estructura de estos componentes se repite en 8-11 de los 15 (60-75%), pero **el color no** — ahí usaban tres paletas oscuras distintas (morado/teal/rosa, rojo/teal/ámbar, teal solo) con fuente de sistema en vez de Google Fonts. Se reescribieron con los tokens `--accent`/`--warn`/`--ok`/`--fail` ya existentes para mantenerlos dentro del sistema de tokens; el único componente que mantiene un fondo oscuro fijo e independiente del tema es `.code-block`, porque esa convención (bloque de código oscuro) sí es constante incluso en los artifacts claros de referencia.

### Layout y reglas de espaciado

- `max-width` del contenido: 820-980px centrado para informes/checklists sin sidebar; hasta 1240px si hay sidebar o tablas anchas.
- `border-radius`: 8-12px en toda tarjeta/contenedor, consistente en todo el documento.
- `--shadow`: siempre dos capas (una de contacto sutil + una de elevación difusa), nunca un `box-shadow` plano de una sola capa.
- Breakpoint responsive único entre 560-900px: colapsa grids de N columnas a 1-2, oculta la sidebar/nav secundaria o la convierte en drawer.

### Reglas fijas de tono

- Español, técnico, sin emojis (ni en el HTML ni en el chat cuando resumas el resultado).
- Referencias exactas `archivo:línea` en mono cuando el contenido venga de análisis de código.
- El artefacto se firma (auditor, fecha, alcance/fuentes) — nunca queda anónimo.
- Nada de contenido inventado en los datos: si un dato no está confirmado, se marca explícitamente (patrón `[GAP]` / pill `gap` ya usado en varios artifacts) en vez de omitirlo o suponerlo.

## Color de acento

`--accent` (y sus derivados `--accent-soft`/`--accent-ink`) es el color principal del
artefacto; los destacados `.hl-*` lo complementan. Punto de partida según arquetipo (ajustable, no obligatorio):

| Arquetipo | Acento de referencia | Motivo |
|---|---|---|
| Informe/Auditoría (accesibilidad, seguridad) | Violeta `#6e42cc` | Distingue "hallazgo/revisión" de contenido neutro |
| Documento de referencia / matriz de gating | Verde oliva `#2f6a63` | Tono "técnico, de código", no alarmante |
| Checklist / Smoke sheet | Teal `#1f6f63` | Asociado a "verificación", cercano a verde de OK |
| Docs / Wiki interna | Azul índigo `#2F6FED` (+ paleta de colores por categoría si hay secciones muy distintas) | Tono neutro de documentación, permite multi-color por sección |
| Matriz de test ejecutable | Verde oliva `#2f6a63` (coherente con su documento de referencia asociado) | — |

Para derivar `--accent-soft` y `--accent-ink` a mano: `--accent-soft` es el accent mezclado
~10-15% con la superficie (`color-mix(in srgb, var(--accent) 12%, var(--surface))` o un hex
premezclado si prefieres no usar `color-mix`); `--accent-ink` es una versión ~25-30% más oscura
del accent para texto sobre fondo claro. En dark mode el accent sube de luminosidad (versión
más clara/saturada del mismo hue) y las superficies se invierten — sigue la relación que ya
usan los 6 artifacts de referencia en lugar de recalcular desde cero.

## Colores destacados — paleta categórica `.hl-*`

Además del accent, la plantilla trae una paleta fija de 6 destacados (`--hl-blue`,
`--hl-violet`, `--hl-pink`, `--hl-orange`, `--hl-teal`, `--hl-yellow`, cada uno con `-bg` y
`-ink`, con versiones para claro y oscuro). **No expresan severidad ni estado**: eso sigue
siendo `--sev-*` / `--ok` / `--fail` / etc. Sirven para dar variedad visual y distinguir
categorías (apps, equipos, fases, tipos de input).

Se aplican con una clase en el elemento o en un contenedor, que fija `--c`/`--c-bg`/`--c-ink`
y la heredan todos sus componentes:

- `section.hl-violet`: el kicker toma un cuadrado de color, `h2.hl` lleva subrayado de
  rotulador y la cabecera de la tabla una línea de color.
- `.stat-card.hl-*`: borde superior y cifra en color. Usa un color distinto en cada tarjeta.
- `.chip.hl-*`: etiqueta mono con punto de color, para categorías dentro del texto.
- `.pill.hl-*`, `.tags span.hl-*` y `.callout.hl-*`: variantes de color libre.
- `<mark>`: resaltado de rotulador amarillo para la frase clave de un párrafo.
- `.hl-text`: texto en el color destacado.
- Automáticos, sin clase: `.flow-step` e `.input-card` rotan por los 6 colores, la página abre
  con una `.color-band` degradada, el `eyebrow` y la barra de progreso llevan degradado.

Regla: un color por categoría y siempre el mismo dentro del artefacto (si "editor" es azul, lo
es en chips, en secciones y en stats). No mezcles destacados en badges de severidad.

## Plantilla

`templates/base.html` contiene el esqueleto completo y funcional: los tres bloques de tokens,
la tipografía, y una implementación de referencia de cada componente (cabecera con veredicto,
scorecard, finding-cards, tabla, checklist con localStorage, sidebar opcional, footer). Está
comentado para indicar qué bloques quitar según el arquetipo. Cópialo, no reescribas el CSS
desde cero cada vez — eso es precisamente lo que esta skill existe para evitar.
