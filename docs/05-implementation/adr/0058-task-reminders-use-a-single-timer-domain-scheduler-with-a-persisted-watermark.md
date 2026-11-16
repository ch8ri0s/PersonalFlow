# ADR-0058: Task reminders use a single-timer domain scheduler with a persisted watermark

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #989
**Renumbered:** drafted as ADR-0050; given this number when committed, because three drafts shared 0050.

## Context

Tasks (Attio recon M9) carry an optional `reminder_at`. A reminder has to show a desktop notification on time while the app runs. Reminders that came due while the app was closed or the machine slept must still fire once, without flooding the user. AD-19 rules out a generic job table for this kind of work. The main process has no react-i18next, and the global Electron test mock does not provide `Notification` or `powerMonitor`. Writing a "fired" flag on the task would cause another task write, which re-arms the scheduler and broadcasts `kg:change`.

## Decision

- `TaskReminderScheduler` (`src/services/kg/tasks/`) is a domain scheduler with ports for its dependencies: `ReminderSource` (open tasks), `ReminderNotifier`, `ReminderActivitySink`, `ReminderWatermarkStore` and a logger. Clock, time zone and locale are injected. It does not import `electron`.
- It keeps **one** `setTimeout`, armed for the earliest open `reminder_at`. The delay is clamped to 2^31-1 ms and recomputed when the timer fires early. The timer is re-armed after each fire, after every task create, update or delete (`onTasksChanged` hook in the task handlers, through `notifyTaskWrite`), and after `powerMonitor` `resume` / `unlock-screen` or a time-zone change.
- A **persisted watermark** (settings key `tasks.reminder_watermark`, category `tasks`) means "reminders handled up to this instant". Each pass fires reminders with `reminder_at` in `(watermark, now]` and then moves the watermark to `now`. If more than one reminder is due in a pass (at boot or on resume), they are combined into one "N tasks overdue" notification.
- Each fire shows an Electron `Notification` and records a one-shot Activity Center item of a new `task_reminder` workflow type, with the `toast` tier.
- All Electron access lives in one thin binding file, `src/electron/taskReminders.ts`. The binding is started after handler registration and stopped on quit. Main-process strings (en and fr) are in `taskReminderMessages.ts` and are chosen from `app.getLocale()`.
- Task content goes into the notification and the Activity Center item, never into logs.

## Consequences

- Firing is idempotent across restarts, and no task row is changed to record that a reminder fired.
- A reminder edited to a time before the watermark never fires. One edited to a time between the watermark and now fires at once, combined with any others in that pass.
- Reminders use the OS locale, not the language chosen in the app, until the UI language is stored somewhere main can read it (open decision).
- Future time-based domain features (snooze, recurring reminders, due-date nudges) should follow the same pattern: a domain scheduler, a watermark and ports. They should not add a job table.
- The scheduler can be unit-tested with fake timers and no Electron. Only the binding file needs Electron stubs.

## Alternatives considered

- **Generic job/queue table:** rejected under AD-19 as too much infrastructure for one use.
- **Per-task "fired" flag:** rejected because it writes to the task, which re-triggers the scheduler and `kg:change`, and it does not define a combined catch-up at boot.
- **Polling interval:** rejected in favour of one exact timer re-armed on each event, which fires on time and does no work while idle.
