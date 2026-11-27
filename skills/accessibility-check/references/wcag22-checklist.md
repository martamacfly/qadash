# Checklist WCAG 2.2 AA — comprobaciones asistidas

Referencia para la FASE 4 de accessibility-check. Organizado por método de comprobación:
axe cubre la mayoría de criterios automatizables; aquí está lo que requiere intervención
(teclado, scripts a medida, juicio visual) y los scripts listos para `browser_evaluate`.

## Índice

1. [Navegación por teclado](#1-navegación-por-teclado)
2. [Foco visible y no oscurecido](#2-foco-visible-y-no-oscurecido)
3. [Tamaño de targets (script)](#3-tamaño-de-targets)
4. [Reflow y zoom](#4-reflow-y-zoom)
5. [Nombres accesibles y semántica](#5-nombres-accesibles-y-semántica)
6. [Interacciones específicas](#6-interacciones-específicas)
7. [Modo manual reforzado (si axe no carga)](#7-modo-manual-reforzado)
8. [Mapa criterio → prioridad orientativa](#8-mapa-criterio--prioridad-orientativa)

---

## 1. Navegación por teclado

**Criterios**: 2.1.1 Teclado (A) · 2.1.2 Sin trampas (A) · 2.4.3 Orden del foco (A) · 2.4.1 Saltar bloques (A)

Procedimiento:
1. Clic en un punto neutral antes de la feature (o `document.body.focus()`).
2. Pulsa `Tab` repetidamente con `browser_press_key`. Tras cada pulsación:
   ```js
   () => {
     const el = document.activeElement;
     return { tag: el.tagName, role: el.getAttribute('role'),
              name: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 50),
              visible: el.offsetParent !== null };
   }
   ```
3. Registra la secuencia. Señales de fallo:
   - Un control visible y clicable nunca recibe foco → **2.1.1, casi siempre P0/P1**
   - El foco entra en un componente y no sale con Tab/Shift+Tab/Escape → **trampa, 2.1.2, P0**
   - El orden salta visualmente de forma ilógica (derecha→izquierda→centro) → **2.4.3**
   - El foco cae en elementos invisibles (`visible: false`) → orden de foco roto
4. En elementos que responden a clic, verifica activación con `Enter` (links) y `Enter`/`Space` (botones).
5. **Modales**: al abrirse, el foco debe moverse dentro; `Escape` debe cerrarlo; al cerrarse, el foco debe volver al elemento que lo abrió. Comprueba las tres cosas.
6. **Menús/dropdowns**: flechas para moverse es lo esperado (no obligatorio AA, pero anótalo como P3 si solo funciona Tab).

## 2. Foco visible y no oscurecido

**Criterios**: 2.4.7 Foco visible (AA) · 2.4.11 Foco no oscurecido mínimo (AA, nuevo 2.2)

En 4-5 elementos representativos (botón primario, link, input, item de menú):

```js
() => {
  const el = document.activeElement;
  const cs = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const topEl = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  return {
    outline: cs.outlineStyle !== 'none' ? `${cs.outlineWidth} ${cs.outlineColor}` : 'none',
    boxShadow: cs.boxShadow,
    obscured: topEl !== el && !el.contains(topEl)  // otro elemento lo tapa
  };
}
```

- `outline: none` + sin `box-shadow` de foco → probable fallo 2.4.7. **Confírmalo visualmente con screenshot** (puede haber estilos en un wrapper).
- `obscured: true` con headers/footers sticky → 2.4.11.
- El estado por defecto del navegador (outline azul) cuenta como válido.

## 3. Tamaño de targets

**Criterio**: 2.5.8 Tamaño del target mínimo (AA, nuevo 2.2) — mínimo 24×24 px CSS, con excepciones: espaciado compensatorio, links inline en texto, equivalente disponible, esencial.

```js
() => {
  const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=menuitem], [role=tab], [role=checkbox], [role=radio], [onclick]';
  const bad = [];
  document.querySelectorAll(sel).forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return; // oculto
    const inline = el.tagName === 'A' && el.closest('p, li, td, span');
    if (!inline && (r.width < 24 || r.height < 24)) {
      bad.push({ name: (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 40),
                 size: `${Math.round(r.width)}x${Math.round(r.height)}` });
    }
  });
  return { total: bad.length, samples: bad.slice(0, 10) };
}
```

Antes de reportar, comprueba las excepciones: si el target pequeño tiene ≥24px de "espacio propio" (sin otro target a menos de 24px de su centro) o hay un equivalente grande en la misma vista, no es fallo. Los iconos de toolbar apretados son el caso típico de fallo real.

## 4. Reflow y zoom

**Criterios**: 1.4.10 Reflow (AA) · 1.4.4 Cambio de tamaño de texto (AA)

1. `browser_resize` a **320×900** (equivale a 1280px con zoom 400%).
2. ```js
   () => ({ hScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth })
   ```
3. Screenshot. Revisa: ¿hay scroll horizontal? ¿desaparece contenido o funcionalidad (no solo se reordena)?
4. **Restaura el tamaño original** (p. ej. 1280×800) antes de seguir.

Excepción legítima: contenido que requiere layout 2D (tablas de datos, mapas, **lienzos de edición**). La UI circundante (paneles, menús, modales) NO está exenta.

## 5. Nombres accesibles y semántica

**Criterios**: 4.1.2 Nombre, función, valor (A) · 1.1.1 Contenido no textual (A) · 2.4.6 Encabezados y etiquetas (AA) · 1.3.1 Info y relaciones (A)

Usa `browser_snapshot` (árbol de accesibilidad) y revisa:

- **Botones sin nombre** (`button ""`) — típico en iconos-botón sin `aria-label` → P1 si son funcionales.
- **Nombres genéricos**: "clic aquí", "más", "botón" — no dicen qué hacen fuera de contexto → P2.
- **Imágenes**: informativas sin alt útil (axe pilla el alt vacío, tú juzgas si el alt existente *describe*).
- **Jerarquía de headings**: saltos h1→h4, o UI compleja sin ningún heading → P2.
- **Controles custom**: divs clicables sin `role`, toggles sin `aria-pressed`/`aria-checked`, acordeones sin `aria-expanded` → el estado es invisible para lector de pantalla → P1.

## 6. Interacciones específicas

Aplica solo las que existan en la feature:

| Si la feature tiene... | Comprueba | Criterio |
|---|---|---|
| Drag & drop | ¿Hay alternativa de un solo puntero sin arrastrar (botones mover, menú contextual)? | 2.5.7 (AA, nuevo 2.2) |
| Formularios | Envía con error: ¿el error se describe en texto y se asocia al campo (`aria-describedby`/texto adyacente)? ¿No solo color? | 3.3.1, 3.3.3, 1.4.1 |
| Formularios multi-paso | ¿Se re-pide información ya introducida en el mismo proceso? | 3.3.7 (A, nuevo 2.2) |
| Tooltips / contenido en hover | ¿Se puede descartar con Escape? ¿Persiste al mover el ratón encima? ¿Aparece también con foco de teclado? | 1.4.13 |
| Contenido que se mueve/autoplay >5s | ¿Hay pausa/parada? | 2.2.2 |
| Login | ¿Requiere test cognitivo (copiar código sin poder pegar)? ¿Permite gestores de contraseñas? | 3.3.8 (AA, nuevo 2.2) |
| Ayuda (chat, FAQ, contacto) | ¿Está en la misma posición relativa en todas las páginas del flujo? | 3.2.6 (A, nuevo 2.2) |
| Vídeo/audio | ¿Subtítulos? ¿Audiodescripción? (normalmente fuera de alcance de una feature UI — anota si aplica) | 1.2.x |

## 7. Modo manual reforzado

Si el CSP bloquea axe, cubre por script lo más valioso de lo que axe habría escaneado:

- **Contraste**: extrae `color`/`background-color` computados de textos representativos y calcula el ratio (fórmula WCAG: luminancia relativa; AA exige 4.5:1 texto normal, 3:1 texto grande ≥24px o ≥18.5px bold). Con fondos con imagen/gradiente, juzga desde screenshot.
- **Imágenes sin alt**: `[...document.images].filter(i => !i.hasAttribute('alt')).length`
- **Inputs sin label**: inputs sin `<label for>`, `aria-label` ni `aria-labelledby`.
- **`lang` del documento**: `document.documentElement.lang`
- **Título de página**: `document.title` descriptivo.
- **Landmarks**: existencia de `main`, `nav`, `banner` (o equivalentes HTML5).

## 8. Mapa criterio → prioridad orientativa

Orientación, no regla — la ubicación del problema manda (ver FASE 5 del SKILL.md):

| Hallazgo típico | Prioridad base |
|---|---|
| Trampa de teclado, control principal inalcanzable | P0 |
| Formulario del flujo principal sin labels | P0 |
| Contraste < 3:1 en texto esencial | P1 |
| Estado de control custom invisible para AT (`aria-expanded` ausente, etc.) | P1 |
| Errores de formulario solo por color | P1 |
| Sin alternativa a drag & drop | P1 |
| Foco poco visible pero presente | P2 |
| Targets < 24px en toolbar secundaria | P2 |
| Jerarquía de headings rota | P2 |
| Alt mejorable, nombres genéricos | P2–P3 |
| ARIA redundante, ausencia de navegación por flechas en menús | P3 |
