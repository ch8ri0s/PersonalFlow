---
status: blocked
---

# BMad Dev Auto Result

Status: blocked

Blocking condition: unclear intent + dirty working tree

Invocation: `/bmad-dev-auto next epic`

## Why blocked

1. **Unclear intent** — "next epic" does not identify a single implementable unit. From `sprint-status.yaml` (last_updated 09-02-2026), several candidates compete:

   | Candidate                   | Status                              | Next actionable                                                                   |
   | --------------------------- | ----------------------------------- | --------------------------------------------------------------------------------- |
   | Epic 62 (Consent)           | in-progress                         | **62.2** ready-for-dev (62.1 done) — strongest sequential continuation            |
   | Epic 66 (Share Extension)   | backlog                             | First unstarted epic in macOS Phase 1 (64→65→66→67)                               |
   | Epic 64 (Broker)            | in-progress (stories still backlog) | Reconciliation owed; work partially landed under Epic 65 branch                   |
   | Epic 65                     | in-progress                         | 65.6/65.7 in-review on `feature/epic-65-app-intents`, not mergeable as greenfield |
   | Epic 54 (Outlook)           | in-progress                         | 54.1–54.4 ready-for-dev                                                           |
   | Epic 60 (Parallel research) | in-progress                         | 60.1–60.5 ready-for-dev                                                           |
   | Epic 59                     | review                              | Human-owned LinkedIn DMA spike                                                    |
   | Epic 30 / 44                | review                              | Review/manual gates, not greenfield implement                                     |

2. **Dirty working tree** — branch `dev` has uncommitted `package-lock.json` (js-yaml / @vitest/browser bump noise). Step-01 requires a clean tree before routing.

## Resume when

- Say which epic/story to run (e.g. `62.2`, `epic 66`, `54.1`), **and**
- Clean or stash `package-lock.json` (or confirm it should be committed/discarded).

Suggested default if you want the workflow to pick: **Epic 62 story 62.2** (next ready-for-dev in the active in-progress epic with a completed predecessor).
