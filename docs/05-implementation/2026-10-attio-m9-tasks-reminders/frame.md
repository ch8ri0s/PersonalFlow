---
slice: attio-m9-tasks-reminders
status: framed-with-gaps
source: replica/architecture.md (branch docs/attio-recon), row M9; _bmad-output/planning-artifacts/architecture.md AD-4, AD-15, AD-16, AD-19
date: 2026-10-18
---

# Frame: Tasks and reminders (M9)

> Gap: no story key for this item exists in `_bmad-output/implementation-artifacts/sprint-status.yaml`. No epic is invented. sprint-status.yaml is NOT edited. "Register a story key" is a blocker for Olivier.
> Gap: loop `max_tokens` not set (no pilot data). Defaults below.

## Outcome

A PersonalFLOW user captures a to-do linked to one or more contacts or companies ("call Anna tomorrow"), sees it on a Tasks page, on the record's Tasks tab and in a Dashboard "due" card, and gets a desktop notification plus an Activity Center item when it falls due.

## Appetite

Four slices, 1-2 engineer-days each (budget, not estimate). Loop budget per slice: `max_iterations: 40`, `wall_clock: 8h`, `on_breach: escalate`, `max_tokens: gap`.

## Slices (stacked, in order)

| id | slice | depends on |
| --- | --- | --- |
| m9-1 | Pure local due-date parser (today, tomorrow, weekday, in N days, ISO) + `kg:task:parseDue` | none |
| m9-2 | `Task` entity kind + `task_for` relation (AD-15 reviewed change), exclusions (graph, path finding, dedup, global search), `TaskService`, `kg:task:{create,update,delete,list}` | m9-1 (handler file) |
| m9-3 | `TaskReminderScheduler` (AD-19): Notification + Activity Center item, missed reminders collapse on boot | m9-2 |
| m9-4 | Tasks page, `t` quick-create, record Tasks tab, Dashboard "due" card | m9-2, m9-1 |

## No-gos (each with a check)

| no-go | check |
| --- | --- |
| Tasks never appear as graph nodes/edges, path-finding hops, dedup candidates or global-search hits | unit tests per surface (red first) |
| snake_case behind the bridge, camelCase in React (AD-5) | typed IPC client tests + `validate:ipc` |
| Every channel registered via IPCHandlerFactory, allowlist, preload, contract snapshot (AD-4) | `npm run validate:ipc` |
| Mutations broadcast `kg:change` (AD-16) | service/handler test asserts emission |
| No new dependency, no generic job table (AD-19) | package.json untouched; scheduler is domain-owned |
| DST-safe date math; date-only due never converted | fast-check property tests across DST zones |
| i18n and a11y (DialogDescription, aria-label, stable keys) | hardcoded-string scan, component tests |
| >=80% diff coverage | `npm run coverage:diff` |

## Out of scope

- Recurring tasks, assignees, subtasks, task comments.
- Agent Surface `propose-create-task` (AD-24 follow-up).
- Natural-language dates beyond the supported phrases (no month names).
- Task import/export, sync to Apple Reminders.
- List-entry task linking (lists do not exist on dev).

## Open questions (for Olivier)

1. Story key / epic for M9 (blocker, see Gap).
2. `next <weekday>` appears in the architecture stack table but not in the item brief; treated as a synonym of the bare weekday name (next occurrence strictly after today).
