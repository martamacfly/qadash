# Plantilla de tarea (markdown_description)

Plantilla provisional: se sustituirá por la plantilla oficial del equipo. Mantén las cabeceras con emoji tal cual. El texto entre `<>` es una pista de qué escribir, no forma parte de la salida.

**Obligatorias** (si faltan, se preguntan): 🎯 Contexto, 🛠️ Qué hacer, ✅ Criterio de hecho.
**Opcionales** (si no hay contenido, se escribe `—` y la cabecera se mantiene): 🔍 Qué hay hoy, 🔗 Referencias, 🌐 Traducciones, 🚩 Feature flag.

```markdown
## 🎯 Contexto
<por qué existe la tarea: problema, iniciativa u objetivo del que sale>

## 🔍 Qué hay hoy
<estado actual: comportamiento, código o diseño relevante>

## 🛠️ Qué hacer
<la propuesta: alcance y decisiones ya tomadas>

## ✅ Criterio de hecho
- <condición verificable>
- <condición verificable>

## 🔗 Referencias
<Figma, docs, Slack, tareas relacionadas, ficheros de código>

## 🌐 Traducciones
<claves nuevas que lleva la tarea>

## 🚩 Feature flag
**<PREFIJO><ÁREA>_<QUÉ>** (propuesto)
Proyecto: <app afectada>
<qué activa, en una línea>
```

## Feature flag

Sale de la fuente. Si la fuente no lo dice, «¿lleva feature flag?» entra en la pregunta única del principio (ver SKILL.md). Si es que no, escribe `—` en la sección.

Si es que sí y la fuente no trae nombre, propón uno con la convención de tu equipo
(`newTask.featureFlag` de tu equipo en el perfil: `prefix`, `doc` y `examples`):

- `prefix` + área en mayúsculas cuando aplique (`PLAY`, `VIEW`…) + qué hace, en snake case y mayúsculas.
- Sin convención en el perfil: `FEAT_` + área + qué hace (p. ej. `FEAT_CHECKOUT_SAVED_CARDS`).
- Marca el nombre como `(propuesto)` para que el equipo lo valide.
