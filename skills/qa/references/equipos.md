# Equipos: carpeta del gestor de tareas → equipo → opción en TestRail

La tabla de equipos ya no vive aquí: está en el **perfil de equipo** (`teams`), el YAML que indica
`[perfil_qa]` en tu `CLAUDE.md`. Fuente única para `create-task-qa`, `qa`, `qa-code` y `ready-for-qa`.
El equipo se **deduce**, no se pregunta.

## Cómo deducirlo

1. Lee la tarea origen con `mcp__clickup__clickup_get_task` y mira su `folder.name`.
   Si la tarea es una subtarea (`parent` no nulo) y su carpeta no está en el perfil, sube a la tarea padre.
2. Busca la carpeta en `perfil.teams[].folders`. Si está → usa `perfil.teams[].name` para el título y
   `perfil.teams[].testcases.lt` como opción del campo de equipo de TestRail
   (`perfil.tools.testcases.fields.team`), sin preguntar.
3. Si la carpeta no está en el perfil (o el input es texto pegado sin tarea) → pregunta el equipo
   (ofrece los `name` de `perfil.teams`), **una sola vez** y junto con el resto de cosas que falten.
   Cuando la usuaria conteste, propón añadir la carpeta a `folders` de ese equipo en el perfil.

Si un equipo tiene `aliases`, son otros nombres del mismo equipo: usa siempre `name`.
Si un equipo no tiene `testcases.lt`, deja el campo vacío y dilo en el resumen.

Las opciones antiguas del campo de equipo están en `perfil.tools.testcases.legacyTeamOptions`
(compruébalas con `mcp__testrail__getCaseFields` si cambian).
