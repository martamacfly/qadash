---
name: clickup-task-creator
description: Creates generic ClickUp tasks via MCP with step-by-step guided navigation, for tasks that no specialised skill covers. Use it when the user wants to create, add or register a task/feature/story in ClickUp — even if they don't say "ClickUp" explicitly, as long as the context is task tracking. Trigger on phrases like "crear tarea", "añadir a ClickUp", "crear historia en ClickUp", "nueva tarea en el board", "apuntar esto en ClickUp", or any variation. Do NOT use it for bugs (always /report-bug), for the "QA Manual" task of a development (/create-task-qa or /ready-for-qa), or for product/dev tasks of your own team (/new-task).
---

# ClickUp Task Creator

Guide the user through creating a ClickUp task step by step. The goal is a smooth, conversational flow — not a form dump. Ask a few things at a time, not everything at once.

## Step 1 — Ask for location and template (always, upfront)

**Both pieces of information are always required.** Ask for them together in the first message:

**¿En qué carpeta y board quieres crear la tarea, y qué plantilla de ClickUp usas?**

- The user always knows both. Don't skip either question, even if the user's original message hinted at one of them.
- Once the user answers, call `clickup_get_list` with `list_name` to resolve the board name to a `list_id`. If the same board name exists in multiple folders, show the matches and ask the user to confirm.
- Use the template name as `task_type` when creating the task.

## Step 2 — Get available fields

With the `list_id` resolved, call `clickup_get_custom_fields` to retrieve all custom fields for that list — names, types, IDs, and options (for dropdowns/labels).

Keep this data in mind for Step 3.

## Step 4 — Collect field values

Ask for the task details. **The only truly required field is the task name.** Everything else is optional — never block the user on empty fields.

Ask for several fields at once in a natural grouping:

**First ask (core info):**
- Nombre de la tarea
- Descripción (opcional)

**Then ask (people & time):**
- ¿A quién asignarla? (nombre, email, o "yo")
- Prioridad: urgent / high / normal / low
- Fecha de inicio y/o fecha límite

**Then ask (custom fields):**
Show each custom field by its human-readable name. For `dropdown` and `labels` fields, show the available options. Skip fields the user leaves blank — don't send empty values.

Tips for custom fields:
- `dropdown`: show options by name, map user's choice to the option UUID before sending
- `labels`: show available label names, map to UUIDs
- `date`: accept natural language ("el lunes", "fin de mes") and convert to `YYYY-MM-DD`
- `people`: use `clickup_resolve_assignees` to convert names/emails to user IDs

## Step 5 — Create the task

Call `clickup_create_task` with everything collected:

```json
{
  "list_id": "<from step 1>",
  "name": "<task name>",
  "task_type": "<template name, if given>",
  "markdown_description": "<description, if given>",
  "assignees": ["<user IDs>"],
  "priority": "<urgent|high|normal|low>",
  "start_date": "YYYY-MM-DD",
  "due_date": "YYYY-MM-DD",
  "status": "TO DO",
  "custom_fields": [
    { "id": "<field_id>", "value": "<value>" }
  ]
}
```

Only include fields the user actually provided. Don't send `custom_fields` entries for blank fields.

## Step 6 — Confirm

After the task is created, confirm with:
- ✅ Nombre de la tarea
- 📋 Board/lista donde se creó
- 🔗 Enlace a la tarea (if the API returns one)

---

## Error handling

- **Task type not found**: warn the user, ask for the correct name or skip
- **Invalid dropdown value**: show valid options and ask again
- **List not found**: show the hierarchy again and ask to pick
- **Missing required fields**: only `name` is required — prompt only for that if missing
