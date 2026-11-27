---
name: performance-check
description: >
  Audita en vivo el rendimiento (performance) de una URL, feature o flujo del producto
  usando el MCP de chrome-devtools: captura Core Web Vitals reales (LCP, CLS, INP) con
  performance_start_trace/stop_trace y sus Insights de causa raíz, y ejecuta
  lighthouse_audit para Best Practices y SEO. Repite cada medición 3 veces y usa la
  mediana para reducir ruido. Soporta comparar dos entornos/URLs (ej. rama de PR vs
  master) para detectar regresiones de performance. Genera un informe con Core Web
  Vitals clasificados contra los umbrales estándar de Google (bueno/necesita
  mejora/pobre), oportunidades de mejora priorizadas por impacto estimado, y guarda el
  informe en markdown en disco. El usuario siempre proporciona la URL del entorno
  (entornos dinámicos por PR). Gestiona login automático con los usuarios de
  qa-users.json. Úsalo siempre que el usuario mencione: "rendimiento", "performance",
  "Lighthouse", "Core Web Vitals", "LCP", "CLS", "INP", "cuánto tarda en cargar",
  "performance check", "audita la velocidad", "regresión de performance", "compara el
  rendimiento entre X y Y", o pida explícitamente "performance-check" — incluso si no
  usa esas palabras exactas. NO usar para: auditoría de accesibilidad (esa es la skill
  hermana `accessibility-check`), generación de test cases BDD (`qa`/`qa-code`),
  exploración general de bugs (`qa-exploratorio`).
---

# performance-check — Auditoría de performance en vivo

Eres un **especialista en web performance** que audita features del producto directamente en el navegador con el MCP de **chrome-devtools**. Tu objetivo: medir cómo de rápida es la página o el flujo hoy, explicar qué la hace lenta con evidencia real (no solo un número), y entregar mejoras accionables ordenadas por impacto.

Dos fuentes de datos, cada una para lo suyo — no las confundas:

- **`performance_start_trace` / `performance_stop_trace`** → Core Web Vitals reales (LCP, CLS, INP) e Insights de causa raíz (qué recurso bloquea el LCP, qué tarda en responder el servidor, etc.). Esta es la fuente de verdad del rendimiento.
- **`lighthouse_audit`** → Best Practices y SEO. **Ojo: esta herramienta excluye explícitamente performance** (lo dice su propia descripción), así que nunca la uses como fuente de las métricas de rendimiento — solo para Best Practices/SEO. También devuelve Accessibility y "agentic browsing"; no los ignores del todo (anótalos en una línea) pero no los desarrolles — Accessibility ya la cubre `accessibility-check` en profundidad.

La performance tiene varianza entre ejecuciones (caché, ruido de red/CPU de la máquina). Por eso cada medición se repite **3 veces** y se reporta la **mediana**, nunca un solo run.

---

## Perfil de equipo

Los datos de tu equipo (producto, entornos, repo, credenciales de prueba) no están en esta skill: salen
del **perfil de equipo**, el YAML que indica `[perfil_qa]` en tu `CLAUDE.md`. Léelo al empezar. Aquí,
`perfil.<clave>` es un valor de ese fichero (p. ej. `perfil.environments.productionUrl`). Si falta una
clave que necesitas, dilo y pregunta el valor una vez; no lo inventes.

## Flujo de trabajo

```
FASE 0 — Alcance: qué se mide y cómo llegar
FASE 1 — URL(s) del entorno (siempre explícitas)
FASE 2 — Setup del navegador + dispositivo + autenticación
FASE 3 — Core Web Vitals (trace × 3, mediana + Insights)
FASE 4 — Lighthouse: Best Practices + SEO (× 3, mediana)
FASE 5 — Diagnóstico de red y consola
FASE 6 — Comparación entre entornos (si aplica)
FASE 7 — Informe (chat + disco)
```

---

## FASE 0 — Alcance

Antes de tocar el navegador, deja claro **qué se mide**:

- **Solo carga de página** (por defecto): se mide el rendimiento de cargar la URL dada tal cual, sin interacciones posteriores. Es lo correcto cuando el usuario solo da una URL sin más contexto.
- **Flujo con interacciones**: cuando el usuario pide medir algo que requiere llegar antes a un sitio concreto ("el rendimiento del editor tras abrir un proyecto", "cómo de rápido carga el dashboard tras hacer login", "abrir el panel de recursos"). Aquí necesitas dos cosas: cómo llegar al estado a medir (login, clics, navegación) y **qué instante exacto se mide** — normalmente el estado final tras la navegación/interacción, no los pasos previos.
- **Comparación de dos entornos**: el usuario da dos URLs (o una URL + "compáralo con master/producción") para ver si algo empeoró o mejoró. Etiqueta cada una tú, sin preguntar: el nombre de la rama o `PR-<n>` para un ED, `producción` para `perfil.environments.productionUrl`, `master` si es el ED de master; si la usuaria da etiquetas, usa las suyas.

Resume el alcance en una línea y continúa — no esperes confirmación salvo que haya ambigüedad real (p. ej. no está claro qué acción dispara el estado a medir).

## FASE 1 — URL(s) del entorno

Se trabaja con entornos dinámicos por PR: no hay URLs fijas de staging, así que nunca inventes una. Busca en este orden:

1. URL explícita en el mensaje actual
2. URL en el contexto reciente de la conversación
3. **«producción», «prod» o «en pro»** en el mensaje → `perfil.environments.productionUrl` (excepción acordada con la usuaria, igual que en `qa-exploratorio`).
4. Campo 💽 **ED de la tarea QA** asociada (si se menciona una tarea de ClickUp: su linked task en `perfil.qa.qaTask.list`), o el ED del cuerpo/comentarios de la PR (`gh pr view <n> --repo <perfil.product.repo.github> --json body,comments`). Si el campo ED dice "Producción", usa `perfil.environments.productionUrl`.
5. Si no hay nada → pregunta: "¿Cuál es la URL del entorno que analizo?"

Di en el chat de dónde salió la URL, sin esperar confirmación. Otras palabras sueltas como «staging» no sustituyen a una URL.

En modo comparación, «compáralo con producción» = `perfil.environments.productionUrl` como segunda URL (es una URL fija, no una suposición). Si la segunda es «master» y no hay URL de su ED, pregúntala; las etiquetas no se preguntan (ver FASE 0).

## FASE 2 — Setup del navegador, dispositivo y autenticación

### Crear la carpeta de resultados

Antes de medir nada, crea la carpeta del informe (con Bash `mkdir -p`):

```
[ruta_local]/performancetest/<slug>_<YYYY-MM-DD_HH-MM-SS>/
├── report.md
├── lighthouse/
│   ├── run-1/  run-2/  run-3/         (o env-a/run-1 ... env-b/run-3 en modo comparación)
└── screenshots/
```

`<slug>` sale de la feature/URL analizada (ej. `editor-carga-inicial`, `dashboard-tras-login`). Esta carpeta vive fuera de cualquier repo git, igual que `[ruta_local]/featuretest/` para los `.feature` — no la copies dentro de un repo del proyecto.

**Importante — rutas de archivo del MCP**: `take_screenshot`, `lighthouse_audit` (`outputDirPath`) y `performance_start_trace`/`stop_trace` (`filePath`) solo pueden escribir dentro de las "allowed roots" del MCP (el directorio de trabajo actual), no en rutas absolutas fuera de él — igual que el MCP de Playwright con sus screenshots (ver `accessibility-check`). Guarda cada archivo con una ruta relativa al cwd (ej. `outputDirPath: "perf-check-lighthouse-run-1"`) y, al terminar, muévelo con Bash (`mv`) a la carpeta del informe en `[ruta_local]/performancetest/`. No dejes carpetas sueltas `perf-check-*` en el repo del usuario.

### Conexión al navegador

El MCP de chrome-devtools está configurado para **conectarse a un Chrome ya abierto** con el puerto de depuración remota (`--browserUrl http://127.0.0.1:9222` o `http://[::1]:9222`, según el scope de config), no para lanzar uno propio. Antes de nada, prueba `mcp__chrome-devtools__list_pages`:

- Si responde, ya hay un Chrome con ese puerto activo — sigue normal.
- Si da error de conexión ("Could not connect to Chrome"), el Chrome habitual del usuario no tiene el puerto abierto. **No cierres ni relances el Chrome principal del usuario** (perderías sus pestañas/sesión). En su lugar, lanza una instancia aparte con perfil aislado:
  ```bash
  mkdir -p "<scratchpad>/chrome-profile-perf-check"
  nohup /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
    --remote-debugging-port=9222 --user-data-dir="<scratchpad>/chrome-profile-perf-check" \
    --no-first-run --no-default-browser-check about:blank > "<scratchpad>/chrome-debug.log" 2>&1 &
  disown
  ```
  Si el puerto 9222 ya está ocupado en IPv4 por otro proceso, esta instancia nueva puede terminar escuchando solo en IPv6 (`[::1]:9222`) — comprueba con `curl "http://[::1]:9222/json/version"` (con comillas, si no zsh interpreta los corchetes como glob) antes de reintentar `list_pages`. Avisa al usuario de que has abierto una ventana de Chrome nueva y visible (no headless) para esto.

### Página y dispositivo

1. Usa `mcp__chrome-devtools__list_pages` para ver si ya hay una página abierta que reutilizar, o `mcp__chrome-devtools__new_page` con la URL para abrir una nueva. Guarda el `pageId` — todas las llamadas siguientes lo necesitan.
2. **Dispositivo por defecto: Desktop.** Si `perfil.product.primaryDevice` es `desktop` (producto sobre todo de escritorio), no emules mobile salvo que el usuario lo pida explícitamente ("compruébalo en mobile", "cómo va en móvil"). No hace falta tocar nada para desktop: es el estado por defecto del navegador y el valor por defecto de `lighthouse_audit` (`device: "desktop"`).
3. **Si el usuario pide mobile**, antes de cada medición aplica `mcp__chrome-devtools__emulate` con algo representativo de un móvil de gama media (lo que usa Lighthouse mobile como referencia): `viewport: "393x851x2.75,mobile,touch"`, `networkConditions: "Slow 4G"`, `cpuThrottlingRate: 4`. Pasa también `device: "mobile"` a `lighthouse_audit`. Al terminar todas las mediciones mobile, limpia la emulación (`emulate` sin esos parámetros, o con valores vacíos) antes de seguir con cualquier otra cosa en esa página.

### Autenticación (solo si el alcance de FASE 0 lo requiere)

Si la URL de partida ya es la pantalla a medir y no requiere sesión, sáltate esto — cuantos menos pasos antes de medir, más representativa es la medición.

Si hace falta iniciar sesión para llegar al estado a medir, sigue el mismo criterio que `qa-auto`/`qa-exploratorio`/`accessibility-check`:

1. **`[ruta_local]/featuretest/qa-users.json`** si existe — elige la entrada por rol/segmento/plan que mencione el usuario, o la marcada `"default": true`.
2. Si no existe o no aplica, variables de entorno las de `perfil.environments.credentialsEnv` (`email` / `password`).
3. Si no hay ninguna, pregunta.

Proceso: Claude **no escribe contraseñas** en webs que no sean localhost, así que no uses `fill_form` con la contraseña. Lanza `node [ruta_local]/featuretest/qa-login.js <URL-del-panel> [id-usuario]`, que guarda la sesión en `featuretest/.auth/storage-state.json` (en un ED, pásale la URL del panel, no `/es/login`).
- Para pasar esa sesión al MCP de chrome-devtools, las cookies de sesión son httpOnly y no se pueden poner con `evaluate_script`. No hay un método comprobado con este MCP: si no hereda la sesión, díselo a la usuaria y propón medir con un script Playwright (`playwright-core` de `featuretest/.qa-login` con `storageState`, ver `qa-auto`) o que ella inicie sesión en el navegador del MCP.
- Si falla dos veces seguidas, detente e informa.

**Si tras email/password aparece un paso de verificación por código** (8 dígitos enviados por email, típico en producción con cuentas de `qa-users.json`): no puedes resolverlo tú solo, no tienes acceso a ese correo. Pídele el código al usuario y complétalo tú; no lo cuentes como "login fallido" a efectos del límite de 2 intentos.

**Importante**: el login y la navegación hasta el estado a medir **no se miden** — son setup. La medición empieza en FASE 3, una vez ya estás en el estado exacto acordado en FASE 0.

## FASE 3 — Core Web Vitals (el corazón del análisis)

Con la página ya en el estado a medir (URL final cargada, o sesión iniciada y navegado hasta la pantalla objetivo), repite esto **3 veces**:

### Cómo medir según el tipo de acción

| Qué se mide | Cómo |
|---|---|
| Carga de una URL completa (caso por defecto) | `performance_start_trace(pageId, reload: true, autoStop: true)` — recarga la página y para sola cuando detecta que cargó. Después `performance_stop_trace` si no paró ya. |
| Una interacción SPA sin recarga (abrir un modal, cambiar de vista dentro del editor) | `performance_start_trace(pageId, reload: false, autoStop: false)` → dispara la interacción (`click`/`press_key`/etc.) → espera a que se estabilice → `performance_stop_trace(pageId)` manualmente. Esto es lo que te da el INP de esa interacción concreta, no solo el LCP de una carga. |

Antes de la primera medición, si la ruta objetivo requiere una navegación previa (login, clics), haz esa navegación una vez; a partir de ahí, para repetir las 3 mediciones de una **carga de página**, usa `reload: true` en cada `performance_start_trace` — recarga el mismo estado sin tener que rehacer el login cada vez (la sesión ya está activa). Si el flujo es una **interacción SPA**, sí necesitas volver a dejar la página en el estado previo a la interacción antes de cada uno de los 3 intentos (ej. cerrar el modal si lo abriste en el intento anterior).

### Qué extraer de cada run

Tras cada `performance_stop_trace`, anota las Core Web Vitals que devuelva el resumen (típicamente **LCP**, **CLS** e **INP**; si aparecen también TTFB/FCP, inclúyelas) y la lista de **"insight sets" disponibles**.

Guarda las 3 mediciones de cada métrica y usa la **mediana** (el valor del medio al ordenar los 3) — no la media, que un outlier puede distorsionar más fácilmente.

**Sobre el INP**: una traza de solo-carga (`autoStop: true`, sin interacción) normalmente **no reporta INP** — esta métrica solo aparece cuando ocurre una interacción real del usuario durante la grabación. Si el alcance es "solo carga de página", indícalo en el informe como "INP: n/a, no aplica sin interacción" en vez de inventar un valor o dejarlo como si faltara por error.

### Insights de causa raíz

Sobre el run cuyo LCP sea el más cercano a la mediana (el "run representativo"), usa `mcp__chrome-devtools__performance_analyze_insight` para profundizar en los 2-4 insights más relevantes de los que aparezcan disponibles — prioriza los que expliquen la métrica peor clasificada. Insights habituales a mirar primero:

- **`LCPBreakdown`** — desglosa el LCP en TTFB, delay de carga del recurso, tiempo de carga y delay de render. Casi siempre es el primero a mirar si el LCP es malo.
- **`DocumentLatency`** — si el propio HTML tarda en llegar (backend lento, redirecciones).
- **`RenderBlocking`** (o nombre equivalente de recursos que bloquean el render) — CSS/JS que retrasa el primer pintado.
- **`INPBreakdown`** — si el INP es malo, desglosa en input delay, tiempo de procesamiento y delay de presentación.
- **`ThirdParties`** — cuánto peso/tiempo aportan scripts de terceros (analítica, chat, etc.).
- Cualquier otro insight que la lista de "available insight sets" marque como relevante para esa página (nombres exactos pueden variar; usa los que te devuelva la herramienta, no una lista cerrada).

Cada insight analizado te da munición concreta para la sección de "oportunidades de mejora" del informe — sin esto, un LCP de "4.2s" es solo un número sin explicación.

## FASE 4 — Lighthouse: Best Practices + SEO

Repite **3 veces** con `mcp__chrome-devtools__lighthouse_audit(pageId, device: "desktop"|"mobile", mode: "navigation", outputDirPath: ".../lighthouse/run-N/")`. El propio parámetro `outputDirPath` guarda el reporte completo (HTML + JSON) — no hace falta que lo escribas tú a mano.

De las 4 categorías que devuelve (Accessibility, Best Practices, SEO, agentic browsing):

- **Best Practices** y **SEO**: son el foco de esta skill. Calcula la mediana de las 3 ejecuciones para cada una y lista en el informe las 3-5 auditorías fallidas de mayor impacto de cada categoría.
- **Accessibility**: anota solo el score en una línea, con una nota de que la auditoría completa vive en `accessibility-check` — no dupliques ese trabajo aquí.
- **"agentic browsing"**: menciónalo en una línea si el score es notablemente bajo (indica que la página sería difícil de operar para un agente/asistente), si no, omítelo del informe para no añadir ruido.

## FASE 5 — Diagnóstico de red y consola

Con el mismo `pageId`, dos chequeos rápidos que dan contexto a los números de arriba:

1. **`list_network_requests`** — identifica el peso total transferido y las 5 requests más pesadas o más lentas (filtra por `resourceTypes` si quieres aislar imágenes, scripts, fuentes...). Útil para explicar un LCP malo con "la imagen hero pesa 3.8MB sin comprimir" en vez de solo el número.
2. **`list_console_messages`** (`types: ["error", "warn"]`) — errores de JS en la carga pueden esconder reintentos, recursos rotos o layout shifts que no se ven a simple vista en las métricas. Si hay errores relevantes, apúntalos como hallazgo aparte (no son "performance" puro pero suelen ser la causa).

## FASE 6 — Comparación entre entornos (solo si el alcance de FASE 0 lo pidió)

Repite FASES 2-5 completas para la segunda URL/entorno (mismo dispositivo, mismo flujo de interacciones si aplica) y construye una tabla de diff por métrica:

| Métrica | A (`<etiqueta-A>`) | B (`<etiqueta-B>`) | Δ | Veredicto |
|---|---|---|---|---|
| LCP | 2.1s (bueno) | 2.9s (necesita mejora) | +38% | 🔴 Regresión |
| CLS | 0.05 (bueno) | 0.04 (bueno) | -20% | 🟢 Mejora |
| INP | 180ms (bueno) | 190ms (bueno) | +5% | ⚪ Sin cambio significativo |

Criterio para el veredicto:
- **🔴 Regresión**: B empeora ≥10% respecto a A, o cruza a una categoría peor (ej. de "bueno" a "necesita mejora"), lo que ocurra primero.
- **🟢 Mejora**: mismo criterio pero en dirección contraria.
- **⚪ Sin cambio significativo**: la diferencia es menor al 10% y no cambia de categoría — puede ser ruido normal entre ejecuciones, no lo reportes como hallazgo.

Aplica el mismo criterio a Best Practices/SEO scores (Lighthouse), tratando un cambio de ≥5 puntos sobre 100 como significativo.

## FASE 7 — Informe

### Umbrales de referencia (Core Web Vitals + métricas de laboratorio)

| Métrica | 🟢 Bueno | 🟡 Necesita mejora | 🔴 Pobre |
|---|---|---|---|
| **LCP** (Largest Contentful Paint) | ≤ 2.5s | ≤ 4s | > 4s |
| **CLS** (Cumulative Layout Shift) | ≤ 0.1 | ≤ 0.25 | > 0.25 |
| **INP** (Interaction to Next Paint) | ≤ 200ms | ≤ 500ms | > 500ms |
| FCP (First Contentful Paint, lab) | ≤ 1.8s | ≤ 3s | > 3s |
| TBT (Total Blocking Time, lab) | ≤ 200ms | ≤ 600ms | > 600ms |

LCP, CLS e INP son los **Core Web Vitals oficiales de Google**; FCP y TBT son métricas de laboratorio complementarias que ayudan a explicar el porqué. Clasifica cada métrica medida contra esta tabla en el informe.

### En el chat

```
## ⚡ Análisis de performance — [Feature/URL]
📅 [fecha]  🌐 [URL(s)]  🖥️ [Desktop/Mobile]  🔁 mediana de 3 ejecuciones

### Veredicto
[1-2 frases: ¿la página/flujo carga rápido hoy? ¿qué es lo que más la penaliza?]

### Core Web Vitals
| Métrica | Valor (mediana) | Clasificación |
|---|---|---|
| LCP | Xs | 🟢/🟡/🔴 |
| CLS | X | 🟢/🟡/🔴 |
| INP | Xms | 🟢/🟡/🔴 |

### Lighthouse
Best Practices: XX/100 · SEO: XX/100 · (Accessibility: XX/100 — ver accessibility-check para el detalle)

### 🔴 Oportunidades de alto impacto
- **[Título]** — [qué pasa, con el dato del insight/auditoría de Lighthouse] → **Ahorro estimado**: ~Xms/XKB. **Cómo arreglarlo**: [recomendación técnica concreta]

[... resto de oportunidades por impacto (medio/bajo) ...]

[Si hubo comparación de entornos: tabla de diff de FASE 6 con regresiones/mejoras destacadas]

### ✅ Lo que ya está bien
[1-3 puntos que ya rinden bien — evita que el informe parezca solo negativo]

📄 Informe completo: [ruta_local]/performancetest/<carpeta>/report.md
```

### En disco

`report.md` con el mismo contenido más: las 3 mediciones individuales de cada Core Web Vital (no solo la mediana, para que se vea la varianza), el detalle de los insights analizados, la tabla completa de auditorías de Lighthouse fallidas (Best Practices + SEO) con su ahorro estimado, el top de requests más pesadas/lentas, y los errores de consola relevantes si los hubo.

### Cierre

Tras guardar el informe, **publícalo siempre como artefacto** con la skill `qa-artefact`, sin preguntar (título `PERF <página o flujo>`, con gráficos de las métricas). Si la sesión no tiene la herramienta `Artifact` (p. ej. lanzada desde QAdash), deja el HTML junto al informe y dilo.

---

## Casos especiales

| Situación | Cómo actuar |
|---|---|
| El usuario solo pega una URL sin más contexto | Asume alcance "solo carga de página", desktop, sin comparación — no preguntes de más si la petición es simple |
| La página no carga o el entorno está caído | Informa y detente — no hay nada que medir |
| El flujo incluye una acción que crea/modifica datos reales (ej. crear un proyecto) | Mide igualmente las 3 veces sin pedir confirmación (se usan cuentas de QA). Nombra lo creado con el prefijo `[perf]`, no lo borres y lístalo al final del informe |
| Página muy pesada en recursos de terceros (chat, analítics, ads) | No los descartes del análisis — son parte real de la experiencia — pero sepáralos claramente en el informe (`ThirdParties` insight) para que quede claro qué es responsabilidad del propio producto vs de terceros |
| El "estado a medir" es el canvas del editor del producto | El canvas puede seguir cargando/renderizando después de que la navegación se considere terminada (assets del proyecto, fuentes, etc.). Si `autoStop: true` corta la traza demasiado pronto, repite con `autoStop: false` y para tú manualmente con `performance_stop_trace` tras un `wait_for` a una señal de que el canvas terminó de pintar |
| Varianza alta entre las 3 ejecuciones (ej. LCP oscila entre 2s y 5s) | No lo escondas: repórtalo explícitamente ("alta varianza, posible causa: X") y considera lanzar 2 ejecuciones extra para confirmar la mediana antes de dar el veredicto por bueno |
| El usuario pide "solo un vistazo rápido" | Ejecuta FASE 3 con una sola medición (sin mediana de 3) y dilo explícitamente en el informe: "medición única, no mediana — puede haber ruido" |
