---
status: blocked
---

# BMad Dev Auto Result — Story 59.4 (Cadence + Consent Lifecycle)

Status: blocked
Blocking condition: transitive upstream dependency — Story 59.2 (the pull this story schedules)
and Story 59.3 (the diff this cadence exists to trigger regularly) are both blocked on Story 59.1's
unexecuted live API spike.

## The dependency chain

Story 59.4 is explicitly "the closing story of Epic 59": it schedules Story 59.2's pull on a cadence
and relies on 59.2's snapshot store (`pulled_at` of the last successful snapshot, per AC1) to decide
"is it time for the next pull?" Neither the pull function nor the snapshot store exist yet — see
`bmad-dev-auto-result-59-2-connections-snapshot-into-source-records.md`.

Unlike 59.2/59.3, a meaningful slice of 59.4 (the scheduler skeleton mirroring
`CalendarAutoSyncScheduler`, pause/resume via the standard connector-control surface, and the
consent-expiry-approaching re-consent prompt) is architecturally independent of the LinkedIn API
field shape — it only needs Story 59.1's `getDmaConsent()` (which does exist) and a callable "pull"
function (which does not). Building the scheduler now against a stub pull function would produce an
untestable, uncallable timer with nothing real to trigger — again the "dead backend" pattern this
project explicitly guards against (Epic 58's "remove artifacts that lie" sweep, and the 55.3
precedent this doc mirrors). It was deliberately not built ahead of 59.2/59.3.

## What was NOT built, and why

- Configurable-cadence scheduler (AC1) — no real pull function to schedule (59.2 blocked).
- Pause/resume via connector controls (AC2) — could be stubbed, but pausing a connector with no
  real pull behavior behind it is not a testable feature; deferred to when 59.2 exists.
- Self-gating on connection + consent + geo per tick (AC3) — the consent/geo gates already exist
  from 59.1 (`getDmaConsent()`, the main-process eligibility check) and could be wired into a
  scheduler shell today, but doing so in isolation from the pull it's meant to gate produces no
  verifiable behavior and was not attempted.
- Expiry-approaching re-consent prompt timing, expired-consent pause, and revoked-consent
  auth-failure detection (remaining ACs) — these depend on 59.2's pull actually running (to observe
  an auth failure) and were not attempted.

## Resolution — required human action

Same root cause as 59.2 and 59.3: a human must complete the LinkedIn DMA Developer Portal
registration and a live OAuth grant, make one real `memberSnapshotData` call, and land
`docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` with verified findings (Story
59.1 AC1). Once Story 59.2 (and ideally 59.3) land for real, Story 59.4's scheduler has something
real to schedule and gate.

## Recommendation

Implement Epic 59 strictly in order: 59.1's live spike (human action) → 59.2 → 59.3 → 59.4. Do not
build 59.4's scheduler ahead of a working 59.2 pull function.

## Evidence references

- `_bmad-output/implementation-artifacts/59-4-cadence-and-consent-lifecycle.md` AC1 ("last
  successful snapshot's `pulled_at` (from 59.2's snapshot store)"), "Epic context".
- `_bmad-output/implementation-artifacts/bmad-dev-auto-result-59-2-connections-snapshot-into-source-records.md`
  and `bmad-dev-auto-result-59-3-snapshot-to-snapshot-job-change-diff.md` — the direct upstream
  blockers.
- `_bmad-output/implementation-artifacts/59-1-validation-spike-and-consent-flow.md` AC1.
