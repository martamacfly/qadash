---
name: dev-support
description: Recoge los reportes nuevos del canal de Slack de dev-support y los registra en la base de Airtable del equipo (del perfil de equipo) con fecha, enlace a Slack, Origen y Tipo — sustituyendo al formulario manual. Lee los hilos publicados desde el último registro existente, propone Origen y Tipo para cada uno, escribe directamente en Airtable las filas claras y solo pregunta por las dudosas (Tipo con `?` u Origen nuevo). Úsala cuando la usuaria invoque /dev-support o pida "procesa dev-support", "mete los reportes de soporte en Airtable", "actualiza el dashboard de dev-support", "recoge lo del canal de soporte".
---

# dev-support → Airtable

Sustituye el formulario manual: Slack (canal de soporte) → propuesta de clasificación → revisión en chat → registros en Airtable.

Las dos únicas gráficas que importan del dashboard son **reportes por Origen (apilado por Tipo)** y **distribución por Tipo**, así que lo único que hay que rellenar bien es **Origen** y **Tipo**.

## Perfil de equipo

La base, las tablas, los campos y el canal no están en esta skill: salen del **perfil de equipo**, el
YAML que indica `[perfil_qa]` en tu `CLAUDE.md`, sección `support`. Léelo al empezar. Aquí,
`perfil.<clave>` es un valor de ese fichero. Si falta una clave que necesitas, dilo y para; no la
inventes.

| Qué | Valor |
|---|---|
| Base | `perfil.support.table.base` (`<base>` abajo) |
| Tabla de registros | `perfil.support.table.records` (`<registros>`) |
| Tabla Tipo | `perfil.support.table.types` (`<tipos>`) |
| Tabla Origen | `perfil.support.table.origins` (`<origenes>`) |
| Campos a escribir | `perfil.support.table.fields`: `date`, `link`, `origin` (link), `type` (link); abajo `<Fecha>`, `<Link>`, `<Origen>`, `<Tipo>` |
| Canal Slack | `perfil.support.channel` (`name`, `id`) en `perfil.tools.chat.workspaceDomain` |
| Token Airtable | la variable de entorno `perfil.tools.table.tokenEnv` (`<TOKEN>` abajo; scopes `data.records:read`, `data.records:write`, `schema.bases:read`, acceso a la base) |

Nunca pidas, muestres ni escribas el valor del token. Si la variable no está definida, pide a la usuaria que la exporte en su shell y reinicie la sesión; no sigas.

Slack: usa las herramientas del MCP `perfil.tools.chat.mcp` (`mcp__<mcp>__*`). Si solo están `authenticate`/`complete_authentication`, lanza la autenticación y espera a la usuaria.

## Tipos (definiciones de la tabla Tipo)

| Tipo | Cuándo |
|---|---|
| Consulta/Duda | No es un bug: pregunta, comportamiento esperado, posible feature… |
| Error humano | Error al modificar por admin o mal uso de la herramienta |
| Issue NO reciente | Bug no ligado a una feature reciente |
| Issue reciente QA pass | Bug de una feature que pasó QA en un sprint reciente |
| Issue reciente sin QA | Bug de algo subido recientemente que no pasó QA |
| Limitación | Limitación del producto por capacidad, responsive o funcionalidad |
| No es un bug | Comportamiento normal o esperado aunque parezca erróneo |
| Petición | Cambio de rol, plan, fallo manual en la migración… |
| Servicio externo | Bug que no depende de nosotros / no es de dev-support / servicios externos |

Relee siempre los nombres reales y sus IDs de la tabla Tipo al empezar (paso 1); esta lista es orientativa.

## Flujo

### 1. Cargar catálogos y punto de partida

Con `curl` y `-H "Authorization: Bearer $<TOKEN>"` contra `https://api.airtable.com/v0/`:

- `GET <base>/<tipos>?fields[]=Name&fields[]=Notes` → mapa nombre→recordId de Tipo.
- `GET <base>/<origenes>?fields[]=Name` (paginando con `offset`) → mapa nombre→recordId de Origen.
- `GET <base>/<registros>?sort[0][field]=<Fecha>&sort[0][direction]=desc&maxRecords=50&fields[]=<Fecha>&fields[]=<Link>` → **fecha del último registro** y conjunto de links ya registrados (para deduplicar).
- La primera vez de la sesión, `GET v0/meta/bases/<base>/tables` para confirmar el tipo del campo `<Fecha>` (date vs dateTime) y los nombres exactos de campos.

Guarda las respuestas en el scratchpad, no las vuelques en el chat.

Punto de partida = día del último registro (inclusive, se deduplica por link). Si la usuaria da otra fecha ("desde el lunes"), usa esa.

### 2. Leer Slack

Lee los mensajes **de primer nivel** del canal `perfil.support.channel` (y solo ese canal) desde el punto de partida, y para cada uno su hilo completo (las respuestas de dev suelen decir qué era).

Descarta: mensajes de bots/sistema (joins, recordatorios), mensajes que no son un reporte (anuncios, "gracias", conversación suelta) y cualquier hilo cuyo permalink ya esté en Airtable.

Permalink: `https://<perfil.tools.chat.workspaceDomain>/archives/<canal>/p<ts sin punto>` (mismo formato que los registros existentes).

### 3. Clasificar

Para cada reporte:

- **Origen**: elige el área de la tabla Origen que mejor encaja con lo que falla. Usa solo nombres existentes; si ninguno encaja, márcalo `⚠ nuevo: <propuesta>` y no lo crees sin permiso.
- **Tipo**: usa sobre todo la respuesta/conclusión del hilo (dev dice "es esperado", "es de X proveedor", "fixeado en PR…").
  - Para decidir entre **reciente / NO reciente**, busca actividad reciente en el área: `git log origin/<rama principal> --since="4 weeks ago" --oneline` filtrando por el área/paths relacionados en este repo, y cualquier PR o fix enlazado en el hilo. Hay cambio reciente relacionado → "reciente".
  - Para **QA pass / sin QA**: busca si esa feature tuvo tarea de QA (ClickUp, lista `perfil.qa.qaTask.list`, o casos en TestRail). Si no lo puedes confirmar, no adivines: marca el Tipo con `?`.
  - Si el hilo aún no tiene conclusión, propón el Tipo más probable con `?`.
- **Fecha**: fecha del mensaje original (zona Europe/Madrid).

### 4. Escribir lo claro, preguntar solo lo dudoso

Separa las filas en dos grupos:
- **Claras**: Origen existente y Tipo sin `?`. Se escriben directamente en Airtable (paso 5), sin pedir OK.
- **Dudosas**: Tipo con `?` u Origen `⚠ nuevo`. Solo estas se enseñan y se preguntan, todas en un mensaje.

Tabla de las dudosas (y, debajo, una línea con cuántas claras se han escrito):

```
#  Fecha       Origen            Tipo                    Conf.  Resumen (≤10 palabras)          Link
1  29/9/2026   Textos            Issue reciente sin QA   alta   Texto se corta al pegar          <link>
2  29/9/2026   Work Spaces       No es un bug ?          media  No ve carpeta compartida        <link>
```

Debajo, en una línea por fila dudosa (`?` o `⚠`), explica el porqué en pocas palabras.

Pide a la usuaria que responda **OK** (vale lo propuesto), o con correcciones (`2 → Limitación`, `quita 3`, `1 origen Editor`). Aplica las correcciones y escribe esas filas. Si no hay dudosas, no preguntes nada.

### 5. Escribir en Airtable

`POST <base>/<registros>` en lotes de máximo 10 registros, con `"typecast": false`:

```json
{"records":[{"fields":{
  "<Fecha>":"2026-09-29",
  "<Link>":"https://<workspaceDomain>/archives/<canal>/p...",
  "<Origen>":["rec..."],
  "<Tipo>":["rec..."]
}}]}
```

Si `<Fecha>` es dateTime, envía ISO con zona. Si un lote falla, muestra el error de Airtable y para; no reintentes a ciegas.

### 6. Cierre

Una tabla corta con lo escrito (fecha, origen, tipo, resumen, link) para que la usuaria lo vea, y una línea: cuántos registros se han creado, cuántos se han descartado (duplicados o no-reporte) y el enlace al dashboard: `perfil.support.table.viewUrl`

## Reglas

- Nunca modifiques ni borres registros existentes; esta skill solo crea.
- Nunca crees filas nuevas en Origen o Tipo sin permiso explícito.
- No publiques nada en Slack (ni reacciones ni respuestas).
