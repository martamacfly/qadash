---
name: fix-bug
description: Arregla un bug como desarrolladora en el repo del producto de punta a punta a partir de una tarea de ClickUp, un caso/run de TestRail o un fallo de qa-auto — reúne todo el contexto (ClickUp completo con padre, HU, subtareas y comentarios; caso y resultado de TestRail; reproducción en el navegador con Playwright; historial git del código afectado y PR que lo introdujo), diagnostica la causa raíz, plantea la solución y para a que la apruebe; después crea la rama desde la rama principal, aplica el fix con test de regresión, pasa lint/build/test, enseña el diff y para otra vez antes del push; al aprobarlo hace commit, push y abre la PR con la plantilla entera, labels, assignee (la usuaria) y reviewer deducido, comenta en la tarea de ClickUp y deja el enlace para desplegar el entorno de la PR. Úsala cuando la usuaria invoque /fix-bug o pida "arregla este bug", "haz el fix de TASK-123", "corrige esto y abre la PR", "quiero hacer el fix de este bug", "prepárame el fix", aunque no nombre la skill. NO usar para reportar el bug (eso es /report-bug), ni para buscar duplicados (/bug-clickup-finder), ni para probar un fix ya hecho (/qa-auto).
---

# Fix Bug

Fix a bug in the product repo as a developer, with as much context as possible so the fix is right
the first time.

The flow has **exactly two stops** for the user: approval of the solution (step 3) and approval of
the diff before the push (step 5). Everything else is deduced, not asked. Only ask outside those
stops when something cannot be deduced at all (no bug input, the bug doesn't reproduce and the
evidence is contradictory, two equally valid root causes).

## Team profile

Team data (repo, people, environments, IDs) is not in this skill: it comes from the **team profile**,
the YAML file that `[perfil_qa]` points to in your `CLAUDE.md`. Read it first. Here, `perfil.<key>` is a
value from that file. If a key you need is missing, say so and ask for the value once; never invent it.

- Repo: `perfil.product.repo.github`; main branch: `perfil.product.repo.defaultBranch` (`<main>` below).
- You (assignee, never reviewer): `perfil.people.me.github`.
- Reviewers: `perfil.people.team[]` (`name`, `alias` → `github`).
- Task URL for the PR body: `perfil.tools.tracker.taskUrl`.
- Preview environment deploy link: `perfil.environments.previewIndex.deployUrl`, if the profile has it.

**Repo rules.** If the profile has `product.playbooks.fixBug`, read that file before starting: it holds
the repo's binding rules (memory files to read, branch naming, commit format, CI commands, labels, a
precedent PR to imitate). Its rules win over the defaults below. Also read the `CLAUDE.md`/`AGENTS.md`
of the repo root and of the affected app.

## 1. Gather context

Input: a ClickUp task (URL or an ID matching `perfil.qa.taskId`), a TestRail case/run (`C…`/`R…`), a
qa-auto failure from this conversation, or pasted notes. Collect all of the following; run independent
lookups in parallel.

**ClickUp** (`clickup_get_task` with subtasks, `clickup_get_task_comments`, threaded comments):
- the bug task: description, repro steps, expected/actual, environment, screenshots
  (`clickup_download_task_attachment` and look at them), assignee, folder (→ team, app);
- parent task / HU and its PR(s): the feature the bug belongs to and what it was supposed to do;
- linked tasks, sibling subtasks and other bugs with the same symptom — a previous fix may exist;
- every comment (threads included) **and every attachment** of the bug, its parent / HU and sibling
  subtasks (`clickup_get_task` with `include: ["attachments"]` → `clickup_download_task_attachment`;
  look at images and designs, read documents; for videos only the name — say they were not seen):
  designs define the expected result, and product decisions («out of scope», «otra tarea») define
  what the fix must NOT do. In the diagnosis, list which attachments/comments were used.

**TestRail** (MCP `testrail`, as in the other skills): if the bug cites a case/run or the description
has a TestRail line, read the case (BDD scenario) and its latest results/comments.

**Code** (prefer ast-grep for structural search):
- locate the code path that produces the symptom, end to end (UI → hook/service → API if relevant);
- `git log -L` / `git blame` on the culprit lines and `gh pr list --search <sha>` to find the PR that
  introduced it — this feeds the post-mortem and tells you whether it was always broken or regressed;
- check whether the same pattern exists elsewhere (a wrong URL is often wrong in several pages);
- work from `origin/<main>` (`git fetch origin <main>`), never from a stale local branch.

**Reproduce in the browser** (Playwright MCP, headless, login with `featuretest/qa-login.js` +
storageState — never type passwords). Environment URL: from the message, the bug's ED field or the
PR; ask only if none exists. Capture a screenshot, console errors and the failing network request.
If it does not reproduce, say so and say why you think it differs (env, flag, plan, data) — don't
fix blind.

## 2. Diagnose

State the **root cause** in one or two sentences with file:line, and how the evidence supports it
(repro + code + history). Distinguish cause from symptom. If the cause only shows in some environment
(preview vs prod), role, plan or feature flag, say which and why.

## 3. Propose the solution — STOP 1

Present, concisely, in Spanish:
- **Causa raíz** (with `file:line`).
- **Solución propuesta**: what changes and where; why this layer and not another.
- **Alternativas descartadas** (one line each), only if there were real ones.
- **Test de regresión**: which unit/integration test will fail before and pass after.
- **Fuera de alcance**: what the fix deliberately leaves out (product decisions from the comments).
- **Riesgo**: other callers of the touched code and how they are affected.
- Branch name and PR title you will use.

Wait for approval. If the user changes the plan, adjust and continue without re-asking.

## 4. Implement on a branch

- Branch from `origin/<main>` with the playbook's naming rule (default: `fix-<app>-<resumen-corto>-<task-id>`,
  no `/`): `git switch -c <rama> origin/<main>`. Don't touch the current branch's uncommitted work: if the
  tree is dirty, stash nothing — use a worktree (`git worktree add`) instead.
- Write the regression test first, see it fail, then fix, see it pass (tdd style).
- Follow the app's `AGENTS.md` and the playbook (translations, generated files…).
- Run the workspace's lint, build and test commands (the playbook says which ones CI runs). **Read the
  whole lint output, no `tail`.**

## 5. Show the diff — STOP 2

Show `git diff origin/<main>...` (stat + the meaningful hunks), the test results (pass counts, before
the fix it failed) and the draft commit message. Wait for approval before committing/pushing.

## 6. Commit, push, open the PR

- Commit: the playbook's format (default: conventional, `fix(<app>): <resumen> (<task-id>)`), header
  ≤ 100 chars, plus the attribution trailer from the system reminder.
- Push with `-u origin <rama>`.
- PR (`gh pr create --base <main> --assignee <perfil.people.me.github>`): title = commit header. Body =
  the repo's `.github/pull_request_template.md` filled in, if it exists:
  - **Problem**: `This PR resolves <task URL>` + the symptom and where it happens.
  - **Solution**: the cause with paths and what changed; **Out of scope** if applicable.
  - **Post-mortem**: why it happened, when it was introduced (PR from step 1), why it wasn't caught,
    what now covers it.
  - **Before & After**: before (observed) and after («to be checked in this PR's environment» if not yet).
  - Checklist: tick only what really happened; «Does not apply» where it doesn't; never tick browsers
    or «Tested in local» unless they were tested.
  - End with the attribution line from the system reminder.
- Labels: the playbook's (default: the affected app).
- **Reviewer, deduced without asking:**
  1. the developer assigned to the bug task, or else to the parent task / author of the parent PR;
  2. otherwise the most recent author of the touched code (`gh api "repos/<repo>/commits?path=<file>&per_page=5" --jq '.[].author.login'`);
  never `perfil.people.me.github`. Map ClickUp names to GitHub logins with `perfil.people.team`; when you
  resolve a new one (via the commit author), tell the user so they add it to the profile. Add with
  `gh api -X POST repos/<repo>/pulls/<n>/requested_reviewers -f 'reviewers[]=<login>'`
  (`gh pr edit --add-reviewer` can fail).
- If a PR check fails right away (e.g. branch name validation), fix it; a branch can't be renamed on
  an open PR, so open a new one and close the old.

## 7. After the PR

- Comment on the ClickUp bug task: link to the PR, root cause in one line, what the fix covers and
  what is out of scope.
- If the profile has `environments.previewIndex.deployUrl`, give the user that link (with the branch and
  PR number filled in) so they deploy the PR's environment themselves.
- Don't wait for CI, don't deploy, **never merge**.

## 8. Final summary

Short, in Spanish: PR link (and title), branch, reviewer, the ClickUp comment, the deploy link, and
anything pending (e.g. «verificar en el entorno de la PR tras compilar»). No list of next steps beyond that.
