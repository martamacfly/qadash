---
name: create-task-qa
description: Create a QA task in the team's ClickUp QA list (from the team profile) from a pasted blob of notes or a ClickUp task link/ID, formatted with the team's Spanish QA task template. Use ONLY when the user invokes /create-task-qa. When given a ClickUp task, the skill reads its description and, if required/optional fields are still missing, also checks its subtasks before asking the user. It deduces the work team from the source task's ClickUp folder (asks only if it can't), looks up PR/ED links itself, drafts a title with the profile's QA task pattern, maps the notes into the standard template sections, asks only for missing required sections, always assigns the task to the user, and creates the task WITHOUT a status then moves it to "to-do" (so the list's status-change automation fires) with the profile's QA task tags.
---

# Create Task QA

Create a QA task in ClickUp from a blob of notes pasted by the user, using the team's fixed Spanish QA task template.

## Team profile

Team data (lists, teams, tags, repo, IDs) is not in this skill: it comes from the **team profile**, the
YAML file that `[perfil_qa]` points to in your `CLAUDE.md`. Read it first. Here, `perfil.<key>` is a value
from that file. If a key you need is missing, say so and ask for the value once; never invent it.
`<devProject>` below is `perfil.tools.tracker.devProject` (the project of the development tasks) and
`<previewIndex>` is `perfil.environments.previewIndex.name` (where preview environments are listed).

## Fixed configuration

These values come from the profile — do NOT ask the user for them:

- **List:** `perfil.qa.qaTask.list` (`name` and `id`)
- **Status:** `perfil.qa.qaTask.status` — but NOT set at creation time. The task is created WITHOUT a status and then moved to `to-do` in a second call (see step 7). This is deliberate: a ClickUp automation in this list triggers on **status change to `to-do`** (adds a tag + moves folder), and that trigger only fires on a real status *change*, not when the task is born already in `to-do`. Creating it with no status and then updating to `to-do` guarantees the automation runs.
- **Tags:** `perfil.qa.qaTask.tags`
- **Title:** `perfil.qa.qaTask.title` (`{equipo}` = the team, `{resumen}` = a short summary)
- **Tools:** `mcp__clickup__clickup_create_task` (create) + `mcp__clickup__clickup_update_task` (move to `to-do`)

## Workflow

1. **Get the source.** The user either pastes raw notes about the QA task, or gives a ClickUp task (URL or ID, e.g. a <devProject> task like `perfil.qa.taskIdExample`). If neither was provided, ask the user to paste their notes or give a task link.

   - **If given a ClickUp task**, fetch it with `mcp__clickup__clickup_get_task` (`include: ["description", "attachments"]`) and use its name/description as the notes blob for step 2. **Always** also read its comments (`clickup_get_task_comments`, threads included) and its attachments (`clickup_download_task_attachment`, look at images/designs, read documents; for videos only the name): they often hold designs, Figma links, extra cases and product decisions that go into 📖 HU / 🪅 Figma. That task is the 💻 <devProject> task — use its `custom_id` and `url` for that field.

2. **Map notes into the template** below. Extract whatever the notes contain into the matching sections. Do not invent facts — only use what the source provided.

3. **Check required fields.** Before creating the task, the following must be filled. If any is missing or unclear from the blob, ask the user for them in a single concise message (list only what's missing):
   - 💻 **<devProject>** — link/ID of the related development task
   - 📖 **HU** — the ticket description / user story to test

   Optional (do NOT block on these): 🪅 Figma, 🗄️ TestRail (test created), FF. If FF is not mentioned, default it to `NO`.

   **Subtasks fallback (only when the source is a ClickUp task).** If any required or optional field is still missing after reading the parent task's description, check its subtasks before asking the user: fetch the parent again with `include: ["subtasks"]`, then for each subtask call `mcp__clickup__clickup_get_task` (`include: ["description"]`) and scan its name/description for the missing pieces (HU details, Figma links, PR/ED/<previewIndex> links, TestRail link, FF mentions). Fill in whatever is found, and only ask the user for what's still missing after checking subtasks. Mention briefly which subtask a piece of info came from if it's not obvious (e.g. in the HU field, not required elsewhere).

   **Look up the links yourself — do NOT ask for them:**
   - 😼 **PR** — from the task's `git_links` (`include: ["git_links"]`), the description, subtasks and comments; if still missing, `gh pr list --repo <perfil.product.repo.github> --search "<custom_id>" --state all --json url,title`.
   - 💽 **ED** — from the description, subtasks, comments or the PR body/comments (`gh pr view <n> --json body,comments`).
   - 📗 **<previewIndex>** — only if a specific <previewIndex> link appears in the sources (skip the line if the profile has no `previewIndex`).
   Anything not found stays empty. Mention what stayed empty in the final report (one line), but never stop to ask.

4. **Deduce the team** from the source task's ClickUp folder with `perfil.teams[].folders`. Do not ask when the folder is there. Ask only when the folder isn't there or the source is a pasted blob with no team mentioned — and then ask it in the same single message as any missing required field. The title format is `perfil.qa.qaTask.title`.

5. **Draft a short title.** Summarize the task in a few words and format it with `perfil.qa.qaTask.title` (e.g. `QA Manual: Checkout - Pago con tarjeta guardada`). Keep it under ~80 chars, no trailing period.

6. **Always assign the task to the user** — do not ask. Resolve their user ID with `mcp__clickup__clickup_resolve_assignees` using `"me"` and include it in `assignees`.

7. **Create the task directly** (no preview, no confirmation), in two steps so the status-change automation fires:

   **7a. Create the task WITHOUT a status** with `mcp__clickup__clickup_create_task`:
   - `list_id`: `perfil.qa.qaTask.list.id`
   - `name`: the drafted title
   - `markdown_description`: the filled template (see below)
   - `tags`: `perfil.qa.qaTask.tags`
   - `assignees`: the resolved user ID from step 6
   - Do NOT pass `status` — let the task be born in the list's default status.

   **7b. Move the task to the profile status** with `mcp__clickup__clickup_update_task`, using the `task_id` returned by 7a and `status` = `perfil.qa.qaTask.status`. This produces a real status change (default → `to-do`) that triggers the list automation (tag + folder). Setting `to-do` directly at creation would NOT fire it.

   **7c. Link the <devProject> task** with `mcp__clickup__clickup_add_task_link`: `task_id` = the QA task from 7a, `links_to` = the development task ID (the one from the 💻 <devProject> link). This creates a native ClickUp linked-task relationship (shown in "Linked tasks"), which is the closest thing to an inline task reference achievable via the API. Skip only if there is no development task.

8. **Report the result** — confirm creation, share the task URL inline, say which team was deduced (and from which folder), and list any field left empty.

## Template (markdown_description)

Fill each field with the user's content. Keep the emoji labels and structure exactly as below. For optional fields with no content, leave the field empty after the colon rather than deleting the line, so the structure stays consistent. `FF` defaults to `NO` unless the user says the feature is behind a feature flag.

```markdown
## Add the following test on TestRail and execute it:

💻 <devProject>: <enlace INLINE a la tarea de desarrollo, en formato markdown `[<custom_id>](url)` — nunca una URL suelta, para que ClickUp no la despliegue como tarjeta de embed>
😼 PR: <link a la PR>
💽 ED: <URL del entorno dinámico>
📗 <previewIndex>: <link/referencia> (quita la línea si el perfil no tiene previewIndex)
📖 HU: <descripción del ticket / historia de usuario>
🪅 Figma: <link a Figma>
🗄️ TestRail (test created): <link al test en TestRail>

**FF:** `NO`
```

## Notes

- **Attach the evidence files yourself** (screenshots, gifs, videos that exist locally, e.g. in `execution-logs/<date>/screenshots/`). Do not ask the user to drag them in. For each file:
  1. `mcp__clickup__clickup_request_attachment_upload(task_id)` → returns `upload_url` (`https://mcp.clickup.com/upload`) and an `upload_ticket` (one ticket per file, expires in about 1 hour).
  2. POST multipart to `upload_url`, with the file in the form field `attachment` and the header `X-Upload-Ticket: <ticket>`. Build the request as an argument list (e.g. Python `subprocess.run(['curl','-s','-w','%{http_code}','-X','POST',url,'-H','X-Upload-Ticket: '+t,'-F','attachment=@'+path])`), never by interpolating the path into a shell string. HTTP 200 = attached.
  3. Request all the tickets in parallel, then upload them all in one script. Put the files' content in the `## 📎 Media` section ("Adjuntas: <what each capture shows>").
  - `clickup_attach_task_file` only works for URLs or base64 under ~200 KB: don't use it for screenshots.
  - Only if there is no local file (the user only describes the media) should you ask the user to attach it manually.
- Keep the template field labels exactly as written (emojis included); write the field content in whatever language the user used.
- Tags must already exist in the space (`perfil.qa.qaTask.tags`). If the tool errors on a tag, create the task without tags and tell the user to add them manually.
- The 🗄️ TestRail field may be empty at creation time — the test is often created in TestRail after the ClickUp task exists. Do not block on it.
- **The development task URL must be inline.** Always write the 💻 <devProject> link as an inline markdown link `[<custom_id>](url)` (use the task's custom_id as the link text). A bare URL on its own line gets unfurled by ClickUp into a large embed/bookmark card, which is not what we want.
