# Contract: Tasks and reminders (M9)

Source: `replica/architecture.md` rows M9 (Tasks), `Jobs`, `The parts that bite`; spine AD-4, AD-15, AD-16, AD-19.

## Slice m9-1: due-date parser

- AC-101 `parseDue({text, now, tz})` returns `{due_at, due_has_time} | null`. It is pure: no Date.now(), no process TZ read, no I/O.
- AC-102 "today" and "tomorrow" (case-insensitive, trimmed) give the local date; `due_has_time=false`, `due_at` = UTC ms of local midnight of that date in `tz`.
- AC-103 A weekday name ("mon", "monday", "next monday") gives the next occurrence strictly after today's local date.
- AC-104 "in N days" (N integer 1..3650, also "in 1 day") adds N calendar days on the local calendar, not N*24h.
- AC-105 An ISO `YYYY-MM-DD` gives that calendar date; `YYYY-MM-DDTHH:mm` (and a trailing `HH:mm` after any phrase, e.g. "tomorrow 14:30") sets `due_has_time=true` with the local wall time converted through `tz`.
- AC-106 Invalid or unknown text, impossible dates (2026-02-30) and invalid `tz` give `null`, never throw.
- AC-107 Property (fast-check): for any instant `now` and any IANA zone among DST zones, `in N days` is exactly N local calendar days after the local date of `now`, across spring-forward and fall-back.
- AC-108 Property: the output of any phrase with no time component has `due_has_time=false` and local time 00:00 in `tz`.
- AC-109 `kg:task:parseDue` is registered through IPCHandlerFactory, Zod-validated (`text`, `now`, `tz`), allowlisted, in preload and the contract snapshot (`npm run validate:ipc`).

## Slice m9-2: Task entity, relation, CRUD

- AC-201 `ENTITY_KINDS` contains `Task`; `RelationType` contains `task_for` (AD-15), `isTask` predicate exists; the entity type Zod enum and `EntityType` unions accept `Task`.
- AC-202 `TaskService.create({content, due_at?, due_has_time?, reminder_at?, record_ids[]})` creates a `Task` entity (name = content, content 1..2000 chars) with properties `{due_at, due_has_time, completed_at: null, reminder_at}` and one current `task_for` relation Task -> each record (Contact or Company). Unknown or non-Contact/Company record ids are rejected with a validation error and nothing is written.
- AC-203 `update({id, patch})` edits content/dates, completes (`completed_at=now`) or uncompletes (`null`), and relinks (`record_ids` replaces the set: removed links soft-deleted, new ones created).
- AC-204 `delete({id})` soft-deletes the task and its `task_for` relations.
- AC-205 `list({bucket?, record_id?, include_completed?})`: buckets overdue (due_at < start of today, not completed), today, upcoming (> end of today), none (no due_at). Completed excluded unless `include_completed`. `record_id` restricts to tasks linked to that record. Deleted tasks never appear.
- AC-206 Every mutation emits `kg:change` with lowercase `entityType: 'task'` (AD-16) through the graph change port.
- AC-207 Channels `kg:task:{create,update,delete,list}` are factory-registered, Zod-validated (snake_case), allowlisted, in preload and the contract snapshot (AD-4).
- AC-208 Task entities and `task_for` relations are excluded from: graph view data, path finding / network traversal, dedup candidate generation, global search and vector/FTS entity search.
- AC-209 Migration: if the `entities.type` or `relations.relation_type` columns carry a CHECK constraint, a forward migration in the 20261018400000-20261018449999 range widens it; otherwise none is added.

## Slice m9-3: TaskReminderScheduler

- AC-301 On start, the scheduler arms a single timer for the earliest uncompleted `reminder_at` in the future; re-armed after each fire and after each task write.
- AC-302 When a reminder is due it shows an Electron `Notification` and creates an Activity Center item, exactly once per task reminder.
- AC-303 Reminders already past at boot fire once, collapsed into one "N tasks overdue" notification and one Activity Center item (N=1 uses the normal single-task message).
- AC-304 Completing or deleting a task cancels its pending reminder; editing `reminder_at` re-arms.
- AC-305 Timers longer than the setTimeout limit (2^31-1 ms) are clamped and re-evaluated.
- AC-306 After system resume or a time-zone change the scheduler re-arms.
- AC-307 `stop()` clears the timer; no timer leaks in tests (fake timers).

## Slice m9-4: UI

- AC-401 Tasks page lists tasks grouped by bucket, with completion toggle and delete; reachable from the sidebar and route `/tasks`.
- AC-402 Pressing `t` outside an input opens the quick-create dialog (content, due text with live `parseDue` preview, record picker); submit creates the task.
- AC-403 The contact and company record pages have a Tasks tab listing that record's tasks and an add control.
- AC-404 The Dashboard shows a "due" card with overdue + today counts and the first tasks.
- AC-405 All strings via i18n keys (en/fr/de/it parity as the repo requires); icon-only buttons have `aria-label`; dialogs have `DialogDescription`; list keys are task ids.
- AC-406 Typed renderer IPC client converts snake_case <-> camelCase at the bridge.
