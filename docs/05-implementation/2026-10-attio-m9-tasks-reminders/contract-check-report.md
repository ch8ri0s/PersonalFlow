## Contract-check report - contract.md

Framework: BMAD v6 repo; slice folder under docs/05-implementation (host layout). source_class: non-confidential. Every line already carries its AC id (kept, none minted).

| ID | Statement | Tag | Verification |
|---|---|---|---|
| AC-101 | `parseDue({text, now, tz})` returns `{due_at, due_has_time} | null`. It is pure: no Date.n | fact | unit test + property test |
| AC-102 | "today" and "tomorrow" (case-insensitive, trimmed) give the local date; `due_has_time=fals | fact | unit test + property test |
| AC-103 | A weekday name ("mon", "monday", "next monday") gives the next occurrence strictly after t | fact | unit test + property test |
| AC-104 | "in N days" (N integer 1..3650, also "in 1 day") adds N calendar days on the local calenda | fact | unit test + property test |
| AC-105 | An ISO `YYYY-MM-DD` gives that calendar date; `YYYY-MM-DDTHH:mm` (and a trailing `HH:mm` a | fact | unit test + property test |
| AC-106 | Invalid or unknown text, impossible dates (2026-02-30) and invalid `tz` give `null`, never | fact | unit test + property test |
| AC-107 | Property (fast-check): for any instant `now` and any IANA zone among DST zones, `in N days | fact | property test |
| AC-108 | Property: the output of any phrase with no time component has `due_has_time=false` and loc | fact | property test |
| AC-109 | `kg:task:parseDue` is registered through IPCHandlerFactory, Zod-validated (`text`, `now`,  | fact | validate:ipc + unit test |
| AC-201 | `ENTITY_KINDS` contains `Task`; `RelationType` contains `task_for` (AD-15), `isTask` predi | fact | unit test + integration test |
| AC-202 | `TaskService.create({content, due_at?, due_has_time?, reminder_at?, record_ids[]})` create | fact | unit test + integration test |
| AC-203 | `update({id, patch})` edits content/dates, completes (`completed_at=now`) or uncompletes ( | fact | unit test + integration test |
| AC-204 | `delete({id})` soft-deletes the task and its `task_for` relations. | fact | unit test + integration test |
| AC-205 | `list({bucket?, record_id?, include_completed?})`: buckets overdue (due_at < start of toda | fact | unit test + integration test |
| AC-206 | Every mutation emits `kg:change` with lowercase `entityType: 'task'` (AD-16) through the g | fact | unit test + integration test |
| AC-207 | Channels `kg:task:{create,update,delete,list}` are factory-registered, Zod-validated (snak | fact | unit test + integration test |
| AC-208 | Task entities and `task_for` relations are excluded from: graph view data, path finding /  | fact | unit test + integration test |
| AC-209 | Migration: if the `entities.type` or `relations.relation_type` columns carry a CHECK const | fact | unit test + integration test |
| AC-301 | On start, the scheduler arms a single timer for the earliest uncompleted `reminder_at` in  | fact | unit test (fake timers) |
| AC-302 | When a reminder is due it shows an Electron `Notification` and creates an Activity Center  | fact | unit test (fake timers) |
| AC-303 | Reminders already past at boot fire once, collapsed into one "N tasks overdue" notificatio | fact | unit test (fake timers) |
| AC-304 | Completing or deleting a task cancels its pending reminder; editing `reminder_at` re-arms. | fact | unit test (fake timers) |
| AC-305 | Timers longer than the setTimeout limit (2^31-1 ms) are clamped and re-evaluated. | fact | unit test (fake timers) |
| AC-306 | After system resume or a time-zone change the scheduler re-arms. | fact | unit test (fake timers) |
| AC-307 | `stop()` clears the timer; no timer leaks in tests (fake timers). | fact | unit test (fake timers) |
| AC-401 | Tasks page lists tasks grouped by bucket, with completion toggle and delete; reachable fro | fact | component test |
| AC-402 | Pressing `t` outside an input opens the quick-create dialog (content, due text with live ` | fact | component test |
| AC-403 | The contact and company record pages have a Tasks tab listing that record's tasks and an a | fact | component test |
| AC-404 | The Dashboard shows a "due" card with overdue + today counts and the first tasks. | fact | component test |
| AC-405 | All strings via i18n keys (en/fr/de/it parity as the repo requires); icon-only buttons hav | fact | component test + hardcoded-string scan |
| AC-406 | Typed renderer IPC client converts snake_case <-> camelCase at the bridge. | fact | component test |

### Totals

- 31 facts, 0 commentary, 0 deleted.

### Red flags

- Audit trail: tasks are KG entities written through the existing entity path (created_by recorded). No separate claim added.
- Accessibility: AC-405 uses component-level assertions; axe-core is not wired for this renderer.
- Privacy: task content stays local; notification body is local only. A log-scanner assertion is added in m9-3.
- Performance: no budget claim (single-user local DB, list sizes small).
- Backward compatibility: AC-201 and AC-209 only widen unions; no published contract is removed.
- Gap: no story key in sprint-status.yaml (see frame.md). HTML companion not generated.
