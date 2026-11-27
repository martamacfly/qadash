# Personas de exploración

Cada persona es una **postura** desde la que se explora la feature: quién es, qué hace distinto y qué tipo de fallo tiende a destapar. Explorar la misma pantalla desde varias posturas encuentra bugs que una sola pasada "genérica" no ve, porque cada una presiona un eje distinto (descubribilidad, datos, estado, errores, permisos…).

Inspirado en los *charters* por persona del bug bash de TesterArmy e2e: una frase de objetivo, una zona, una postura.

## Contenido

- [Catálogo](#catálogo)
- [Cómo elegir personas](#cómo-elegir-personas)
- [Cómo escribir un charter](#cómo-escribir-un-charter)
- [Cambio de persona](#cambio-de-persona)

## Catálogo

| ID | Persona | Postura | Qué hace | Qué suele destapar |
|---|---|---|---|---|
| `novata` | **Primera vez** | No conoce el producto. Solo usa lo que la UI le sugiere. | Llega a la feature sin atajos, lee la copy literal, sigue el camino "obvio", busca ayuda/tooltips, se fija en estados vacíos y onboarding. No usa URLs directas. | Descubribilidad pobre, copy ambigua, estados vacíos inútiles, callejones sin salida, falta de feedback tras una acción. |
| `rompedora` | **Entradas límite** | Mete en cada campo lo que nadie espera. | Campos vacíos, solo espacios, textos muy largos (500+ chars), emojis, tildes y ñ, caracteres especiales (`<>&"'`), pegar texto con formato, números negativos/decimales/fuera de rango, doble clic y envío repetido. | Validación que acepta/rechaza mal, desbordes de layout, caracteres mal codificados (p. ej. tildes en FIB), dobles envíos, crashes por input. |
| `persistencia` | **Estado y recarga** | Desconfía de que lo que hace se guarde. | Recarga a mitad de flujo, botón atrás/adelante, abre la misma pantalla en dos pestañas, deshacer/rehacer, deep link a un estado intermedio, cierra un modal y vuelve a abrirlo, cambia de WS/equipo y vuelve. | Pérdida de datos, autosave que no guarda, estado obsoleto entre pestañas, modales que recuerdan datos que no deberían, undo roto. |
| `errores` | **Rutas de error** | Busca qué pasa cuando algo sale mal. | Corta la red (`browser_run_code_unsafe` → `page.context().setOffline(true)`) a mitad de una acción, sube archivos no válidos o enormes, cancela a mitad, provoca timeouts, revisa consola y network tras cada acción. | Fallos silenciosos, spinners infinitos, mensajes de error genéricos o en inglés, requests 4xx/5xx sin feedback, reintentos que duplican. |
| `copy` | **Números y textos** | Lee todo con lupa. | Revisa plurales (0/1/N), fechas, contadores, truncados, mayúsculas, terminología entre pantallas, cambia el idioma (ES/EN y alguno más) y vuelve a mirar. | Claves de traducción sin resolver (`content.modal.x.y`), textos sin traducir, plurales mal, contadores que no cuadran, texto cortado sin tooltip. |
| `permisos` | **Roles y planes** | Prueba la feature con otro rol o plan. | Repite el flujo core desde otro equipo de la cuenta multi-equipo (Free vs Pro/Master/Enterprise; owner vs editor vs guest/student). Busca qué debería estar bloqueado y no lo está, y al revés. | Gating incorrecto, upsells que no aparecen o aparecen de más, acciones permitidas a un rol que no debería, errores al cambiar de WS. |
| `teclado` | **Usuaria avanzada / teclado y viewport** | Va rápido y no usa el ratón. | Navega con Tab/Shift+Tab/Enter/Esc, prueba atajos, comprueba foco tras abrir/cerrar modales, redimensiona a 1024×768 y a 1440×900. | Foco perdido o atrapado, atajos que no funcionan o chocan, layout roto en 10", controles inalcanzables por teclado. |

## Cómo elegir personas

- **Por defecto: 3–4 personas** según el alcance. Siempre incluye `novata` (es la que más se parece a un usuario real) y añade las 2–3 que más presionen lo que la feature tiene de específico:
  - Formularios, campos de texto, creación de contenido → `rompedora`
  - Flujos largos, editores, autosave, modales con pasos → `persistencia`
  - Subidas, IA, llamadas a red pesadas, integraciones → `errores`
  - Pantallas con mucha copy, contadores, listados, i18n → `copy`
  - Features con gating por plan/rol, upsells, colaboración → `permisos`
  - Editores y paneles con atajos o mucho uso intensivo → `teclado`
- **Si la usuaria nombra personas** ("haz dogfood con rompedora y permisos"), usa exactamente esas.
- **Si pide "todas"**, usa las 7 — avisa de que la sesión será larga.
- **App/sección completa** (alcance amplio): 4 personas, cada una con su propia zona si tiene sentido (p. ej. `novata` en la creación, `persistencia` en la edición, `permisos` en compartir).

## Cómo escribir un charter

Una frase por persona: **objetivo + zona + postura**. Ejemplos:

- `novata` — "Crear un banco de preguntas desde cero sin ayuda externa, como alguien que acaba de llegar al panel."
- `rompedora` — "Rellenar todos los campos de la pregunta FIB con entradas límite y comprobar cómo se guardan y se muestran."
- `persistencia` — "Editar un banco de preguntas, recargar y cambiar de pestaña a mitad, y comprobar que nada se pierde."
- `permisos` — "Repetir la creación y edición de un banco desde un equipo Free y desde un equipo con rol editor."

## Cambio de persona

- **Time-box**: reparte el esfuerzo de forma equilibrada entre personas. Si una persona destapa un grupo de problemas en una zona, puedes profundizar, pero no dejes ninguna persona sin explorar.
- **Estado limpio**: al pasar a la siguiente persona, vuelve al punto de partida de la feature. Si la persona lo requiere (`novata` sin datos previos, `permisos` con otro rol), cambia de equipo/WS o de cuenta según `qa-users.json` y la guía de uso del producto (`perfil.product.playbooks`, si el perfil la tiene).
- **Datos de prueba**: prefija lo que crees con la persona (`[dogfood-rompedora] …`) para poder identificarlo y limpiarlo después.
- **Duplicados**: si una persona encuentra algo que ya reportó otra, no abras un hallazgo nuevo — añade la persona al campo **Personas** del hallazgo existente (que lo vean varias posturas refuerza la severidad).
