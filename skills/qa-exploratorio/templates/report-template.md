# Informe exploratorio: {NOMBRE_APP}

| Campo | Valor |
|---|---|
| **Fecha** | {FECHA} |
| **URL** | {URL} |
| **Alcance** | {ALCANCE} |
| **Usuario de prueba** | {USUARIO} |
| **Personas** | {PERSONAS} |

## Resumen

Sesión {N} de esta feature · registro de cobertura: `dogfood-reports/_cobertura/{slug}.json`

| Confirmados por severidad | Cantidad |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |
| **Confirmados** | **0** |
| Pendientes de validar | 0 |
| Descartados en la verificación | 0 |

**Queda sin probar** (del registro): {unidades sin probar o parciales, perfiles y personas sin usar}

## Cobertura por persona

| Persona | Charter | Cuenta / equipo | Zonas recorridas | Hallazgos | Sin probar |
|---|---|---|---|---|---|
| `novata` | {Charter de una frase} | {cuenta · equipo} | {pantallas/flujos} | {HALLAZGO-001, …} o 0 | {lo que quedó fuera} |

## Datos creados en la sesión

Lo creado durante la exploración (prefijo `[dogfood]`). No se borra: la usuaria decide.

| Tipo | Nombre | Dónde (equipo / URL) |
|---|---|---|
| — | — | — |

## Hallazgos confirmados

<!-- Copia este bloque por cada hallazgo. Cada paso lleva su screenshot. -->

### HALLAZGO-001: {Título corto}

| Campo | Valor |
|---|---|
| **Veredicto** | confirmado (verificación: {se sostiene — motivo del revisor}) |
| **Severidad** | critical / high / medium / low (probabilidad × impacto) |
| **Categoría** | visual / funcional / ux / contenido / rendimiento / consola / accesibilidad |
| **Personas** | {persona que lo encontró; añade otras si también lo vieron} |
| **URL** | {URL de la pantalla donde se encontró} |

**Descripción**

{Qué está mal, qué se esperaba, y qué ocurrió realmente.}

**Pasos de reproducción**

1. Navega a {URL}
   ![Paso 1](screenshots/hallazgo-001-paso-1.png)

2. {Acción — ej. clic en "Ajustes" en la barra lateral}
   ![Paso 2](screenshots/hallazgo-001-paso-2.png)

3. {Acción — ej. escribe "test" en el buscador y pulsa Enter}
   ![Paso 3](screenshots/hallazgo-001-paso-3.png)

4. **Observa:** {qué falla — ej. la página muestra una pantalla en blanco en vez de resultados}
   ![Resultado](screenshots/hallazgo-001-resultado.png)

---

## Pendientes de validar

<!-- Sin severidad. Cada uno con el dato exacto que falta para decidir. -->

| Hallazgo | Qué se vio | Dato que falta | Capturas |
|---|---|---|---|
| HALLAZGO-00X | {lo observado} | {p. ej. «si pasa también con plan Pro»} | {rutas} |

## Descartados

| Hallazgo | Motivo |
|---|---|
| HALLAZGO-00Y | {comportamiento decidido en {enlace} / error de la prueba / no se reproduce} |
