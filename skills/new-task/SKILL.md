---
name: new-task
description: Create a new product/dev task in your team's ClickUp list (from the team profile) from pasted notes, a Slack link, or the current conversation, formatted with the team's task template (plantilla.md). Use ONLY when the user invokes /new-task. The skill deduces the title, the template sections, the feature flag, the parent initiative, the destination (current sprint, next sprint or backlog) and the assignees from the source; it asks a single question at the start only for what it cannot deduce, then creates the task without a preview and reports what it deduced so the user can correct it.
---

# New Task

Create a product/dev task for your team in ClickUp, as a subtask of an existing initiative, using the template in `plantilla.md` (same directory as this file — read it before drafting).

**Deduce, don't ask.** Work out everything you can from the source, the conversation and ClickUp. If something truly cannot be deduced, gather all of it into **one** question at the start (`AskUserQuestion`, several questions in one call) — never one question at a time, never a preview to confirm. Create the task and then report what you deduced, so the user can correct it afterwards.

## Team profile

Team data (lists, IDs, custom fields, sprints) is not in this skill: it comes from the **team profile**,
the YAML file that `[perfil_qa]` points to in your `CLAUDE.md`. Read it first. Here, `perfil.<key>` is a
value from that file. If a key you need is missing, say so and ask for the value once; never invent it.

**Your team** is the entry of `perfil.teams` whose `name` is `perfil.people.me.team` (call it `team`).

## Fixed configuration

These values come from the profile — do NOT ask the user for them:

- **List:** `team.tracker.list` (`id`, `name`), in space `perfil.tools.tracker.spaceId`.
- **Custom field Owner:** `team.newTask.ownerField` (`id`, `value`, `label`), if the team has it. No other custom fields.
- **Tags:** none.
- **Sprint folder:** `perfil.sprints.folderName` (this year: `perfil.sprints.folder`). Its lists are named like `perfil.sprints.name`.
- **Tools:** `clickup_create_task`, `clickup_add_task_to_list`, `clickup_search`, `clickup_get_task`, `clickup_get_workspace_hierarchy`, `clickup_get_user`, `clickup_resolve_assignees` (load them via ToolSearch if deferred).

## Workflow

Write to the user in Spanish.

### 1. Get the source

One of:
- Notes pasted after `/new-task`.
- A Slack link (`slack.com/archives/<channel>/p<timestamp>`): parse channel and ts (`p1699999999000000` → `1699999999.000000`), read the message and its thread with the Slack MCP (authenticate first if needed). Keep the link for 🔗 Referencias.
- The current conversation, when the user invokes `/new-task` with no arguments after discussing the work in this session (an analysis, a design, a traced bug). Use what was established there.

If there is none of these, that is the only thing to ask: «Pega las notas o un enlace de Slack».

Bugs go through `/report-bug`, not this skill. If the source is clearly a bug report, say so and stop.

### 2. Deduce everything

Do all of this before asking anything:

- **Template.** Fill `plantilla.md` with what the source contains. Never invent technical facts (behaviour, code, decisions, criteria) — only use what was provided or established. Optional sections without content get `—`.
- **Title.** Verb + what, under ~80 chars, no trailing period, no prefix (e.g. `Anunciar el resultado de las PIs en una región aria-live propia`). If the source already uses a prefix (`Desarrollo: …`, `Diseño de …`), keep it.
- **Feature flag.** If the source settles it (names a flag, says it goes behind one, or says it doesn't), use that. If it says yes without a name, propose one following `plantilla.md`, marked `(propuesto)`. If the source doesn't say, it goes into the single question.
- **Parent.**
  - *From the branch:* run `git branch --show-current`. If it contains an ID matching `perfil.qa.taskId`, fetch that task with `clickup_get_task`. The parent is its `parent` (the new task is a sibling of the work on the branch); if it has no parent or its `task_type` is `Iniciativa`, the parent is the task itself. Use it without asking.
  - *If the source names a task or initiative* (ID, link or name), use it.
  - *Otherwise search:* take two or three keywords from the source yourself and run `clickup_search` with them, `asset_types: ["task"]`, `location.subcategories: [team.tracker.list.id]`, `count: 30`. The status filter is not reliable, so filter the results yourself: drop tasks whose status is `Closed` or `done`; keep `taskType: "Iniciativa"` first, then top-level containers (no `hierarchy.task`); drop ordinary work tasks (`Desarrollo: …`, `QA - …`) unless nothing else matches. If one initiative clearly fits, use it. If several are plausible, or none is, the parent goes into the single question with up to 8 candidates as `Padre › Nombre (<id>)` (omit `Padre ›` for top-level tasks), plus **pegar ID/enlace** and **sin padre**.
- **Destination.** If the source says it (this sprint, the next one, backlog), use that. If it doesn't, **Backlog**.

  | Destino | Lista de sprint | Estado |
  |---|---|---|
  | Sprint actual | add to the current sprint list | `to-do` |
  | Siguiente sprint | add to the next sprint list | `backlog` |
  | Backlog | none | `backlog` |

  To find the sprint lists: get today from `clickup_get_user` (`current_time`, not your own clock), list the sprint folder with `clickup_get_workspace_hierarchy` (`space_ids: [perfil.tools.tracker.spaceId]`, `max_depth: "2"`; `clickup_get_folder` does not return lists), parse each list's date range from its name and pick the one containing today; the next sprint is the one starting right after. If the next sprint list doesn't exist yet (or the current one falls in next year's folder), use Backlog and say so in the report — do not create lists.
- **Assignees.** If the source names someone, assign them (resolve with `clickup_resolve_assignees`; several people allowed). Otherwise: **the user** for Sprint actual, **nobody** for Siguiente sprint and Backlog.

### 3. The single question (only if needed)

If something in step 2 could not be deduced, ask it all in one `AskUserQuestion` call:
- Missing required sections (🎯 Contexto, 🛠️ Qué hacer, ✅ Criterio de hecho): one free-text question per missing section.
- «¿Lleva feature flag?» (Sí / No), when the source doesn't say.
- The parent candidates, when there isn't a clear one.
- An ambiguous name among the assignees.

If everything was deduced, don't ask anything.

### 4. Create

- `clickup_create_task` with `list_id` = `team.tracker.list.id`, `name`, `markdown_description`, `status`, `parent` (if any), `assignees` (if any) and, if the team has `newTask.ownerField`, `custom_fields: [{"id": "<ownerField.id>", "value": "[\"<ownerField.value>\"]"}]`.
- If the destination is a sprint, `clickup_add_task_to_list` with the new task id and the sprint list id.
- If adding to the sprint list fails, the task still exists: say so and give the link so it can be added by hand. Do not retry the create.

### 5. Report

The task as a markdown link with its name, plus its custom id, and one line per deduced value with where it came from: padre (rama, fuente o búsqueda), destino and estado, asignados, feature flag. End with «Si algo no cuadra, dímelo y lo corrijo en la tarea». If the user then corrects something, update the task with `clickup_update_task` (or `clickup_add_task_to_list` / `clickup_remove_task_from_list` for the sprint) instead of creating another one.

## Notes

- The ClickUp MCP cannot apply native ClickUp task templates; the template lives in `plantilla.md` and is sent as `markdown_description`. To change the template, edit only that file.
- If the user writes the source in English, keep the template headers in Spanish but write the content in the user's language.
- Do not edit the Refinamientos doc or any sprint planning page; adding the task to the sprint list is all this skill does for planning.
