---
name: report-bug
description: Create a bug-report task in ClickUp from a pasted blob of notes (or from failed qa-auto/TestRail cases), with the team's Spanish QA bug template. Use ONLY when the user invokes /report-bug, or whenever a bug has to be created in ClickUp. Two kinds of bug, deduced from the context — a QA bug found while testing a development (tag `qa`, subtask of the dev task or in the team list, TestRail line in the description) and a production bug (tags `bug`, `production`, `qa-production`, standalone task in the team list). The skill derives every section, the title, the priority and the location itself, checks for duplicates, and creates the task directly; it only stops to ask when the kind or the team can't be deduced, or when a possible duplicate turns up.
---

# Report Bug

Create a bug-report task in ClickUp using the team's fixed Spanish QA template. **Ask as little as
possible**: everything is deduced from the context. The skill only stops when:
- the kind of bug (QA vs producción) or the team can't be deduced — one single question, at the start;
- the duplicate check finds a candidate — the user decides what to do with it.

## Team profile

Team data (product, lists, teams, tags, environments, IDs) is not in this skill: it comes from the
**team profile**, the YAML file that `[perfil_qa]` points to in your `CLAUDE.md`. Read it first. Here,
`perfil.<key>` is a value from that file (e.g. `perfil.qa.bugs.qa.tags`). If a key you need is missing,
say so and ask for the value once; never invent it.

## 1. Two kinds of bug

| | **QA** (found while testing a development) | **Producción** (found in production, not tied to a development in QA) |
|---|---|---|
| When | There is a dev task / QA task / TestRail run or case behind it (the user names it, it comes from a `qa-auto` run, from a case's task URL field, from a `/ready-for-qa` or `/create-task-qa` in this conversation), or it was seen in a preview environment (`perfil.environments.preview`) | Seen in production (`perfil.environments.production`) with no development in QA behind it |
| Tags | `perfil.qa.bugs.qa.tags`, plus `perfil.qa.bugs.qa.previewTag` if it was seen in a preview environment (ED) | `perfil.qa.bugs.production.tags`, plus the team's own tags if it has them (`perfil.teams[].tags`) |
| Location | **Subtask** of the dev task (`parent` = dev task, its list). If there is no dev task, standalone in the team's list | Standalone task in the team's list |
| Template | [QA template](#qa-template) | [Production template](#production-template) |

If the signals contradict each other or there are none, ask the kind in the single question of step 3.

**Team's list** (for standalone bugs). The team is deduced from the dev task's folder
(`perfil.teams[].folders`) or, without one, from the area of the app (`perfil.teams[].areas`). Its list
is `perfil.teams[].tracker.list` (`id` and `name`).

If the team isn't clear from the area, it goes in the single question of step 3.

## 2. Fixed configuration

- **Status:** `perfil.qa.bugs.qa.status` / `perfil.qa.bugs.production.status`
- **Title:** `perfil.qa.bugs.qa.title` / `perfil.qa.bugs.production.title` (`{resumen}` = the short summary)
- **Tools:** `clickup_create_task`, `clickup_create_comment` (only if the notes contain a comment for the task), `clickup_request_attachment_upload` (screenshots, see Notes)

## 3. Workflow

1. **Get the blob.** The user pastes raw notes (or the bugs come from a `qa-auto` run / TestRail cases). If there are genuinely no notes, ask for them — the only content prompt allowed.

   **Context from the task (always).** When a dev/feature task is involved (the parent, the HU, the QA task), read not only its description and subtasks but also its **comments** (`clickup_get_task_comments`, threads included) and **attachments** (`clickup_get_task` with `include: ["attachments"]` → `clickup_download_task_attachment`; look at images/designs, read documents, for videos only the name). They hold designs and product decisions that define the Expected result — and may say the behaviour is intended or out of scope, in which case it is not a bug: tell the user instead of creating it.

2. **Deduce everything:**
   - **Kind, location and tags** — section 1.
   - **Sections** — map the notes into the template; infer Steps and Expected result from the described behaviour. Do NOT invent hard facts (OS/browser values, IDs, URLs); write `—` where there is nothing. For a `qa-auto` run, OS/Browsers come from the run (headless Chrome via Playwright, viewport).
   - **Title** — the title pattern of section 2 with a few words, under ~80 chars, no trailing period.
   - **Priority** — by impact, never left to ask: the first entry of `perfil.qa.bugs.priorities` whose
     `when` fits. Without that key, use: `urgent` charges the wrong amount, loses data, or blocks every
     user of the feature; `high` breaks the main flow with no workaround; `normal` functional failure with
     a workaround, or a secondary flow; `low` copy, translation, layout, cosmetic.
   - **Comment** — only if the notes explicitly contain something meant as a comment rather than description. Never ask for one.

3. **Single question (only if needed).** If the kind or the team couldn't be deduced, ask them in one message. Nothing else is asked.

4. **Check the bug is not already reported** — run every search in [Is it already reported?](#is-it-already-reported) against the destination list/parent. If a candidate turns up, show it and let the user decide; that bug waits, the others go ahead.

5. **Create directly** (no preview, no OK) when there is no duplicate candidate. Re-run search 2 on the parent (if any) right before creating. If `clickup_create_task` errors or is cut off, **do not retry blindly**: the task may have been created anyway — repeat searches 1 and 2 first and, if it is there, carry on with that one.
   - `list_id`: the resolved list id (the parent's list for a subtask)
   - `parent`: the dev task id, only for a QA bug with a dev task
   - `name`, `markdown_description` (template of its kind), `status: to-do`, `priority`, `tags` (section 1)

6. **Post the comment** with `clickup_create_comment` (`entity_type: task`) only if step 2 found one.

7. **Attach the evidence** — upload every local screenshot/video (see Notes).

8. **Report the result** — per bug: inline link `[title](url)`, kind, priority, location, attached files, and the duplicate-check line ("Sin duplicados: …"). The user corrects anything afterwards if she disagrees.

**Several bugs at once** (e.g. the failures of a qa-auto run): same rules per bug; they usually share kind and parent, so deduce once. Report **every** failed case and finding with evidence, not just the clearest ones: group cases that share a single cause into one bug (list all the affected TestRail cases in the description), and also include findings without a case. Skip only Retest/not-executed cases and results invalidated by a fixture error, and say which ones you left out. Run the duplicate check for **every** bug (searches 2 and 3 once for the whole batch, searches 1 and 4 per bug).

## Is it already reported?

A bug is reported only once. It may already exist — created by the user in another session, by another QA or by the dev — sometimes with another title or under another task. Run **all** these searches, **without filtering by status** (closed ones count too):

| # | Search | What it finds |
|---|---|---|
| 1 | `clickup_search` with the **TestRail case ID** (e.g. `C123456`), `asset_types: ["task"]` — one search per case | Bugs that carry the case ID in their description (this template puts it there, see below). The most reliable search: it matches the description. Skip if there is no case ID. |
| 2 | `clickup_get_task` of the **parent task** (if the bug goes as a subtask) and of the **feature ticket** if known, with `include: ["subtasks", "linked_tasks"]` | Bugs hanging from them, including other QAs' or ones not following this template (`[BUG]…`, `QA- …`). |
| 3 | `clickup_filter_tasks` with `list_ids` = the destination list, `tags: ["bug", "qa", "qa-production"]`, `include_closed: true`, `order_by: "created"` | QA bugs in the list hanging from another task. Read the names. |
| 4 | `clickup_search` with 3–5 words of the symptom or the literal error text, and `filters.location.subcategories` = the destination list | What was described in other words. Never drop the list filter: without it the search returns half the workspace. |
| 5 | Grep the memory directory for the case ID, the feature ticket (`PD-…`) and the symptom | Bugs already noted in project memories. |

If a search returns `next_cursor` or `has_more`, fetch the next page before treating it as done.

**It is the same bug** if the behaviour matches: same acceptance criterion, or same result with the same steps. Title, environment, user or plan may differ. If unclear, treat it as a candidate and ask.

**Never decide alone on a candidate** (this is the only case where the skill stops before creating). Show each candidate as `[title](url)` with its status and the task it hangs from, and propose:

| The candidate is… | Propose |
|---|---|
| Open (any status before `done`) | Do not create another. If there is new data (other environment, role, date, screenshot), add it as a comment on the existing task. |
| `done` / `Closed` | Possible regression. Reopen it, or create a new one linked to the old (`clickup_add_task_link`) and cite it in Más información. The user chooses. |
| Similar but not the same | Create the new one only if the user confirms, and cite the similar one in Más información. |

If nothing matches, say so in the preview with what was searched (e.g. "Sin duplicados: C123456, subtareas de TASK-123, búsqueda «audio menú» en <lista del equipo>").

## Templates (markdown_description)

Keep the emoji headers exactly. Omit italic hint text. For sections with no content write `—` instead of deleting the header.

### QA template

```markdown
## ✏️ Description
**Casos TestRail:** C<id>, C<id> · **Run:** R<id> · **Fecha:** <YYYY-MM-DD>

<problem description that helps QA verify the fix>

## 📎 Media
<what each attached capture shows, or —>

## 👣 Steps
1. <step>
2. <step>

## ✅ Expected result
<what should happen instead>

## 🖥️ OS / Browsers
- **Dispositivo:** <...>
- **Sistema operativo:** <...>
- **Navegador:** <...>
- **Resolución de pantalla:** <...>

## Más información
- Entorno: <ED del PR #N — URL, o Producción>
- Usuario: <email del usuario QA> — equipo <nombre> (`<team id>`)
- <perfil.product.name>: <nombre> `<id>` (el objeto de prueba, si lo hay)
```

The TestRail line goes whenever the bug comes from a case or run; drop the parts you don't have, and the whole line if there is no case. Keeping the `C…` IDs is what lets search 1 find this bug next time. Never write passwords.

### Production template

```markdown
# ✏️ Description
<problem description; include the URL where it happens>

## 👣 Steps
1. <step>
2. <step>

## ✅ Expected result
<what should happen instead>

## 📎 Media
<what each attached capture shows, or —>

## 🖥️ OS / Browsers
- **Dispositivo:** <...>
- **Sistema operativo:** <...>
- **Navegador:** <...>
- **Resolución de pantalla:** <...>

## Más información
<perfil.qa.bugTestData (IDs de usuario, equipo, URL…) — or —>
```

## Notes

- **Attach the evidence files yourself** (screenshots, gifs, videos that exist locally, e.g. in `execution-logs/<date>/screenshots/`). Do not ask the user to drag them in. For each file:
  1. `mcp__clickup__clickup_request_attachment_upload(task_id)` → returns `upload_url` (`https://mcp.clickup.com/upload`) and an `upload_ticket` (one ticket per file, expires in about 1 hour).
  2. POST multipart to `upload_url`, with the file in the form field `attachment` and the header `X-Upload-Ticket: <ticket>`. Build the request as an argument list (e.g. Python `subprocess.run(['curl','-s','-w','%{http_code}','-X','POST',url,'-H','X-Upload-Ticket: '+t,'-F','attachment=@'+path])`), never by interpolating the path into a shell string. HTTP 200 = attached.
  3. Request all the tickets in parallel, then upload them all in one script. Put the files' content in the `## 📎 Media` section ("Adjuntas: <what each capture shows>").
  - `clickup_attach_task_file` only works for URLs or base64 under ~200 KB: don't use it for screenshots.
  - Only if there is no local file (the user only describes the media) should you ask the user to attach it manually.
- If the user writes the blob in English, keep the template section headers in Spanish (as above) but write the content in whatever language the user used.
- Tags must already exist in the space (the profile's bug and team tags should). If the tool errors on a tag, create the task without tags and tell the user to add them manually.
