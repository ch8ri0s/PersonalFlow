---
status: blocked
---

# BMad Dev Auto Result — Story 59.3 (Snapshot-to-Snapshot Job-Change Diff)

Status: blocked
Blocking condition: transitive upstream dependency — Story 59.2 (which supplies the `complete`
snapshots this story diffs) is itself blocked on Story 59.1's unexecuted live API spike.

## The dependency chain

Story 59.3 AC1 requires diffing "consecutive **complete** snapshots" produced by Story 59.2's
atomic-seal pull. Story 59.2 has not been implemented — see
`bmad-dev-auto-result-59-2-connections-snapshot-into-source-records.md` for the full explanation:
Story 59.1's Task 1 (a live, human-executed LinkedIn Developer Portal registration + OAuth grant +
real `memberSnapshotData` call) has not run, and cannot be run by an automated agent.

Story 59.3 additionally depends on facts only the spike can supply:

- **AC2** (company/position change detection) needs the real CONNECTIONS field names/shape to know
  what "company" and "position" actually look like in a snapshot's stored payload.
- **AC2**'s normalized company-name comparison needs to be consistent with the existing matcher's
  `company_domain`/normalization — but there is no real snapshot payload yet to normalize.
- The connection-identity key used to line up "the same connection in N-1 and N" is `remote_id`,
  whose stability is Story 59.2's Open Question 2 — still unanswered.

With no `linkedin_dma_snapshots` table, no `linkedin_api` source records, and no confirmed field
shape, there is nothing real for a diff engine to diff. Writing the diff logic against invented
field names would not be testable against real data and would need to be rewritten once 59.2 lands
for real — the same "unverified premise" risk flagged for 59.2.

## What was NOT built, and why

- The diff engine (Task 1–2 equivalent: local diff over two complete snapshots, keyed on
  `remote_id`, normalized company/position comparison) — no real snapshot data model exists yet
  (59.2 blocked).
- Review-Inbox job-change event emission with evidence (`old_company`/`old_position` →
  `new_company`/`new_position`) — the "evidence" shape depends on the actual payload fields 59.2
  would have stored, which depend on the spike.
- The apply-path wiring through `applyProfileDiff` (`src/electron/services/linkedinTabDiff.ts`) —
  this part is genuinely independent of the LinkedIn API shape (it's existing, already-verified
  machinery from Stories 44.3/50.x) and could technically be wired in isolation, but doing so ahead
  of the event-emission side that feeds it would produce an untested, dead call path with no real
  caller — the same "dead backend" pattern the project explicitly avoids (Epic 58, the 55.3
  precedent). It was deliberately left for when 59.3 is implemented as a whole.
- Coalescing with Story 55.6's email-domain hints (AC5) — not attempted; it composes on top of the
  event-emission this story doesn't yet have a real trigger for.

## Resolution — required human action

Same as Story 59.2: a human must complete the LinkedIn DMA Developer Portal registration and a live
OAuth grant, make one real `memberSnapshotData` call, and land
`docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` with verified findings (Story
59.1 AC1). Story 59.2 can then be implemented for real, which unblocks this story.

## Recommendation

No epic-59 diff code should be written until Story 59.2 lands against a verified snapshot data
model. This is a straight sequential dependency (59.1 → 59.2 → 59.3), not a parallelizable one.

## Evidence references

- `_bmad-output/implementation-artifacts/59-3-snapshot-to-snapshot-job-change-diff.md` AC1, AC2,
  "Epic context" (explicitly: "Story 59.2 pulls complete `linkedin_api` snapshots ... Story 59.3
  diffs consecutive complete snapshots locally").
- `_bmad-output/implementation-artifacts/bmad-dev-auto-result-59-2-connections-snapshot-into-source-records.md`
  — the direct upstream blocker.
- `_bmad-output/implementation-artifacts/59-1-validation-spike-and-consent-flow.md` AC1.
