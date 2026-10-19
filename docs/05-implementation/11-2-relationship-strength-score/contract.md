# Contract — Story 11.2: Explainable relationship strength score

Frame: [frame.md](./frame.md). Each numbered statement is a fact with a verification method.

## Formula (pure function `computeRelationshipScore`)

Inputs: `{ now_ms, last_interaction_at | null, interactions_12m, has_email_12m, has_calendar_12m, coattend }`.

```
recency   = exp(-days_since_last / 45)                    days_since_last = max(0, floor((now - last)/86400000))
frequency = min(1, log1p(interactions_12m) / log1p(40))
mix       = 0.15 if has_email_12m && has_calendar_12m else 0
score     = round(100 * clamp(0.5*recency + 0.3*frequency + 0.2*coattend + mix, 0, 1))
band      = none (no interactions and no co-attendance) | strong >= 70 | good >= 45 | weak >= 20 | cold (> 0)
```

`coattend` is the noisy-OR over the contact's non-declined meetings of
`min(1, sizeFactor(invited, DEFAULT_SIZE_CAP) * recencyFactor(startAt, DEFAULT_HALF_LIFE_MONTHS, now))`,
reusing `coAttendanceScoring`. No last interaction means `recency = 0`.

## Facts

| ID | Fact | Verification |
| --- | --- | --- |
| AC-001 | Formula example values match: last 0 days, 40 interactions, both channels, coattend 1 gives score 100 band strong; last 45 days, 0 interactions, coattend 0 gives round(100*0.5*e^-1)=18 band cold | unit example test `relationshipStrengthScoring.test.ts` |
| AC-002 | For any valid input score is an integer in 0..100 and band is consistent with the thresholds | fast-check property |
| AC-003 | Score is monotone: more interactions never lowers it; a more recent last interaction never lowers it; higher coattend never lowers it | fast-check property |
| AC-004 | No interactions and no co-attendance gives band `none` and score 0 | unit |
| AC-005 | Every stored component (recency, frequency, mix, coattend, days_since_last, interactions_12m, formula_version) is persisted so the UI can explain it | repository integration test (real SQLite) |
| AC-006 | `relationship_scores` rows cascade-delete with their contact (GDPR) and the migration is reversible | migration integration test |
| AC-007 | The scorer reads `contact_interactions` (12 months), counts channels by `interaction_type`, and reads meetings via `participated_in` (declined excluded) | service integration test (real SQLite) |
| AC-008 | Recompute writes no observations | integration test asserts count unchanged |
| AC-009 | Scheduler: nightly full pass at ~03:00 local, or 10 min after boot when the last pass is older than 24 h; batches of 500 with a yield between ticks | scheduler unit test with fake timers |
| AC-010 | Scheduler: an interaction insert for a contact schedules one recompute after 30 s; repeated inserts within the window debounce to a single recompute | scheduler unit test with fake timers |
| AC-011 | `ContactInteractionRepository.recordInteraction` notifies listeners only when a row was actually inserted (not on a conflict no-op) | repository unit test |
| AC-012 | `kg:strength:get` returns the stored score or null; `kg:strength:recompute` recomputes and returns it; `kg:strength:list` returns scores for given ids; all validate input with Zod and return SERVICE_UNAVAILABLE when the service is missing | handler unit test |
| AC-013 | Channels are reachable from the renderer (preload, allowlist prefix `kg:`, typed IPC client, IPC contract snapshot updated) | `ipc-contract-integrity` test + client unit test |
| AC-014 | `order_by: 'strength'` sorts strongest first, contacts without a score last, ties by name | EntityQueryBuilder test (real SQLite) |
| AC-015 | Contacts table shows a Strength column (text + icon + aria-label, not color alone) whose id `strength` is forwarded as the DB order key | component test |
| AC-016 | ContactDetail header shows a strength chip; its popover lists the reasons ("last met N days ago", "N interactions this year", channels, meetings) | component test |
| AC-017 | All new user-facing strings come from i18n keys in every shipped locale | locale-parity test |
| AC-018 | Scoring files contain no network access | grep guard test |

## Gherkin (condensed)

```gherkin
Scenario: Strong, recent relationship
  Given a contact met today with 14 interactions this year across email and calendar
  When the score is computed
  Then the score is 87, the band is "strong", and the reasons name "last met today" and "14 interactions this year"

Scenario: Neglected relationship
  Given a contact last interacted with 200 days ago
  When the score is computed
  Then the band is "cold" and the UI shows the Neglected wording

Scenario: New interaction refreshes the score
  Given a contact with a stored score
  When a contact_interactions row is inserted for them
  Then exactly one recompute runs 30 seconds later
```
