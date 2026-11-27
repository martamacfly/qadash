# Taxonomía de hallazgos

Referencia para categorizar los problemas encontrados durante una sesión exploratoria. Léela al empezar la sesión para calibrar qué buscar.

## Contenido

- [Niveles de severidad](#niveles-de-severidad)
- [Categorías](#categorías)
- [Checklist de exploración](#checklist-de-exploración)

## Niveles de severidad

| Severidad | Definición |
|---|---|
| **critical** | Bloquea un flujo core, causa pérdida de datos, o rompe la app |
| **high** | Una función principal está rota o inutilizable, sin workaround |
| **medium** | La función funciona pero con problemas notables, existe workaround |
| **low** | Problema cosmético o de pulido menor |

**Cómo se calibra:** severidad = **probabilidad** de que alguien lo encuentre × **impacto** cuando le pasa (pierde datos o trabajo, no puede terminar, se confunde, solo lo nota). No sube por apartarse de un diseño o de una checklist. Si otra capa ya impide el daño (el backend rechaza lo que el formulario deja pasar, un permiso que lo bloquea en otro punto), es una **nota de mejora** `low`, no un bug. Un hallazgo `pendiente` no lleva severidad hasta tener el dato que falta.

## Categorías

### Visual / UI

- Layout roto o elementos desalineados
- Texto solapado o cortado
- Espaciados/paddings/márgenes inconsistentes
- Iconos o imágenes rotas o ausentes
- Problemas de renderizado en modo claro/oscuro
- Problemas de responsive (distintos viewports)
- Problemas de z-index (elementos ocultos detrás de otros)
- Renderizado de fuente incorrecto (tipografía, tamaño, peso)
- Problemas de contraste de color
- Glitches o saltos en animaciones

### Funcional

- Enlaces rotos (404, destino incorrecto)
- Botones o controles que no hacen nada al pulsarlos
- Validación de formulario que rechaza input válido o acepta input inválido
- Redirecciones incorrectas
- Funciones que fallan en silencio
- Estado no persistido cuando debería (se pierde al recargar o navegar)
- Condiciones de carrera (doble envío, datos obsoletos)
- Búsqueda o filtrado roto
- Problemas de paginación
- Fallos al subir/descargar archivos

### UX

- Navegación confusa o poco clara
- Falta de indicador de carga o feedback tras una acción
- Interacciones lentas o poco responsivas (>300ms de retraso percibido)
- Mensajes de error poco claros
- Falta de confirmación para acciones destructivas
- Callejones sin salida (sin forma de volver o continuar)
- Patrones inconsistentes entre features similares
- Falta de atajos de teclado o gestión de foco
- Valores por defecto poco intuitivos
- Estados vacíos ausentes o poco útiles

### Contenido

- Erratas o errores gramaticales
- Texto desactualizado o incorrecto
- Contenido placeholder o lorem ipsum olvidado
- Texto cortado sin tooltip ni expansión
- Etiquetas ausentes o incorrectas
- Terminología inconsistente

### Rendimiento

- Cargas de página lentas (>3s)
- Scroll o animaciones con tirones
- Layout shifts grandes (el contenido "salta")
- Requests de red excesivas (comprobar en consola/network)
- Memory leaks (la página se ralentiza con el tiempo)
- Imágenes sin optimizar (tamaño de archivo grande)

### Consola / Errores

- Excepciones de JavaScript en consola
- Requests de red fallidas (4xx, 5xx)
- Warnings de deprecación
- Errores de CORS
- Avisos de contenido mixto
- Promesas rechazadas sin gestionar

### Accesibilidad (señalización básica — no sustituye a `accessibility-check`)

- Imágenes sin texto alternativo
- Inputs de formulario sin etiqueta
- Navegación por teclado deficiente (no se puede tabular a elementos)
- Focus traps
- Contraste de color insuficiente
- Atributos ARIA ausentes en contenido dinámico
- Patrones incompatibles con lector de pantalla

## Checklist de exploración

Úsala como guía de qué probar en cada pantalla/feature:

1. **Escaneo visual** — screenshot anotado. Busca layout, alineación y renderizado.
2. **Elementos interactivos** — haz clic en cada botón, link y control. ¿Funcionan? ¿Hay feedback?
3. **Formularios** — rellénalos y envíalos. Prueba envío vacío, input inválido y casos límite.
4. **Navegación** — sigue todas las rutas. Comprueba breadcrumbs, botón atrás, enlaces directos.
5. **Estados** — vacío, cargando, error, y overflow/lleno.
6. **Consola** — errores JS, requests fallidas, warnings.
7. **Responsive** — si aplica, prueba a distintos tamaños de viewport.
8. **Límites de auth** — qué pasa sin sesión, y con distintos roles si aplica.
