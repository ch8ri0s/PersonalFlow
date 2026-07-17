---
status: blocked
---

# BMad Dev Auto Result — Story 59.2 (Connections Snapshot into Source Records)

Status: blocked
Blocking condition: upstream dependency — Story 59.1's Task 1 (live LinkedIn DMA API validation
spike) has not been executed, and cannot be executed by an automated agent.

## The dependency chain

Story 59.2's own Dev Notes are explicit and non-negotiable:

> "The spike doc is your API contract. `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md`
> holds the ONLY verified facts about `LinkedIn-Version`, the CONNECTIONS response shape, field
> coverage, quota behavior, and pagination style. Read it first and **hard-fail if it's missing**
> (59.1 AC1 gated 59.2 on it). If the spike found CONNECTIONS lacks company/position, **STOP** —
> 59.3's mechanic is invalid and the epic is re-scoped."

Story 59.1's AC1 requires:

1. Registering/confirming access to LinkedIn's "Member Data Portability API (3rd Party)" product
   against a real LinkedIn Developer Portal app.
2. Completing a manual, human OAuth grant of `r_dma_portability_3rd_party` — a live consent screen
   only a real Swiss/EEA LinkedIn account holder can click through.
3. Calling the real `GET /rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` endpoint with a
   real token to discover the working `LinkedIn-Version` header, the actual response shape, field
   coverage (name/company/position/profile URL/connected-since), quota/rate-limit behavior, and
   consent lifetime.

None of this is something an automated coding agent can perform: it requires LinkedIn developer
account credentials, a live human consent grant, and empirical observation of a third-party API's
undocumented (to us) response contract. Fabricating these facts to unblock implementation would
directly contradict the story's own instruction and the project's "no fabricated spike findings"
discipline (see Story 59.1's AC1: "this AC is satisfied by an honest finding either way" — i.e. the
finding must be real, not assumed).

## What was NOT built, and why

Story 59.2 asks for a paginating API client (Task 1) whose header constants and pagination shape
come from the spike; a source-record write path (Task 3) whose `payload` field mapping comes from
the spike's confirmed CONNECTIONS field coverage; and idempotency keyed on a `remote_id` whose
stability is an open question the spike was meant to answer (Open Question 2). Writing this code
against a guessed API shape would produce exactly the class of defect Story 59.1 exists to prevent
("Building 59.2–59.4 on an unconfirmed API is the top risk" — 59.1's own rationale) and would very
likely need to be rewritten once real API behavior is known.

The one piece of 59.2 that is genuinely independent of the API shape — the `linkedin_dma_snapshots`
table + atomic-seal lifecycle (Task 2) — was deliberately **not** built ahead of the rest either,
because a snapshot table with no real writer is dead schema (the same "dead backend" class of defect
flagged in the 55.3 precedent (`bmad-dev-auto-result-55-3-staleness-everywhere-it-matters.md`) and in
Epic 58's "remove artifacts that lie" cleanup). Building it now would just be undone/reshaped once the
real field list and `remote_id` stability answer are known.

## Resolution — required human action

1. A human with LinkedIn developer access must register/confirm access to "Member Data Portability
   API (3rd Party)" for the project's LinkedIn app and complete a real OAuth grant.
2. That human (or an agent given a real, working DMA access token) must make one real
   `memberSnapshotData?domain=CONNECTIONS` call and record: the working `LinkedIn-Version` header,
   `X-RestLi-Protocol-Version` requirement (if any), the actual field coverage, a stable per-connection
   identifier usable as `remote_id`, pagination cursor shape, and quota/backoff signals.
3. Write `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` with those real findings
   (Story 59.1 AC1) and record a go/re-scope decision.
4. Once that doc exists and is reviewed, Story 59.2 (this story), 59.3, and 59.4 can be implemented
   against a verified contract instead of a guess.

## Recommendation

Treat Story 59.1's Task 1 as a standing, human-owned action item blocking the rest of Epic 59. No
further epic-59 code should be written until it lands — this is the intended behavior of the gate,
not a workaround to route around.

## Evidence references

- `_bmad-output/implementation-artifacts/59-1-validation-spike-and-consent-flow.md` AC1, Task 1,
  Dev Notes ("The spike is a real gate, not a formality").
- `_bmad-output/implementation-artifacts/59-2-connections-snapshot-into-source-records.md` Dev Notes
  ("Previous Story Intelligence"), Open Questions 1–3.
- `_bmad-output/implementation-artifacts/bmad-dev-auto-result-55-3-staleness-everywhere-it-matters.md`
  — prior precedent for documenting a blocked story rather than building on a false/unverified premise.
