# ADR-013 sign-off brief (Story 70.7) — 2026-10-27

For: Olivier (product owner). Precedence used: spine `architecture.md` > ADR-013 > PRD > security spec and epic files. Lower-precedence text was aligned to the higher one. Where the higher one is silent or ambiguous, the point is listed below as an open decision rather than decided.

## Decisions (2026-10-27)

Olivier signed off on 2026-10-27. **ADR-013 is Accepted**, with Amendments 2026-10-03 and 2026-10-04 and the 2026-10-27 narrowing note; the security spec is accepted as revised. The open decisions below are closed:

- **D1 (item 1) Rate limits.** One budget per host, shared by all its sessions; the ceilings on distinct entities, bytes and traversals are also carried per host, so a reconnect neither resets nor multiplies them. Spine erratum to AD-22. Owner: Story 71.8.
- **D2 (item 2) Audit tuple.** AD-25's tuple gains an explicit timestamp `at` and the session's declared `profile` (full/slim). Spine erratum to AD-25. Owner: Story 71.2.
- **D3 (item 4) `authored_by`.** Text authored by another host is returned with a generic value ("another assistant"); text from the reading host itself names it, consistent with stripping other hosts' provenance. Spine erratum to AD-22. Owner: Story 72.3.
- **Items 3 and 5 to 9.** Recommendations accepted as written below: retention fixed at 90 days for Cut 1, 30–365 days in Story 71.6; closed `outcome`/`reason` union (Story 71.2); one 10 s coalescing window keyed by (host, reason) (Story 71.2); failed-`hello` record, coalesced (Story 70.1); 32-byte CSPRNG single-use nonces with mutual proof (Story 70.1); endpoint hardening as fail-closed checks (Story 70.1).

Recorded in: spine AD-22 and AD-25 errata, ADR-013 Status line, security spec Status line and §0.11, the owning stories in Epics 70–72, and `sprint-status.yaml` (70-7 done). Sections below are kept as they were at sign-off time.

## What you are signing

1. **ADR-013 Amendment 2026-10-03.** Running app serves agents behind a stdio proxy; proposal-first writes; per-host consent evaluated per call (spine AD-21 to AD-28).
2. **Amendment 2026-10-04 (interim, PR #905).** `merge-contacts` unregistered; MCP opens the DB read-only when it does not hold the writer lock. Stays in force until Cut 1 ships.
3. **2026-10-27 D2 narrowing note** (Amendment 2026-10-03 §3). `direct` only for `add-note` and `record-interaction` on an existing contact; every other write stays `propose`.

Signing moves ADR-013's Status line to Accepted with the acceptance date (FR-34, Story 70.7). This brief does **not** change the Status line.

## Edits made (docs only, uncommitted)

ADR-013 `docs/architecture-decisions/ADR-013-external-agent-surface.md`:
- :4: date line now lists 2026-10-04 and the 2026-10-27 note.
- :198: §1 pointer to Story 70.1 for the `0700` directory and `sun_path` fallback (no new rule).
- :269: `add-interaction` annotated with the AD-23 erratum (registered as `record-interaction`).
- :307: gate chain ends at the declared profile (AD-25); the response filter runs after the tool (AD-22).
- :323: §5 `add-interaction` annotated with the same erratum.
- :353: §7 "token replay" → "key replay" (per-launch key + HMAC `hello`).

PRD `_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md`:
- :138: FR-3 "session token" → app-minted session after the HMAC `hello` with the per-launch key.
- :143: "revoked host's token" → "revoked host's sessions".
- :297, :386: `add-interaction` → `record-interaction` (registered name, spine AD-23 erratum).
- :468: FR-35 threat list → key replay and Windows pipe squatting (ADR §7); sandbox-bridge kept as a sixth item.
- :564: §8.2 "session token" → per-launch key, HMAC `hello`, app-minted session.
- :565: "write default off" → writes default to `propose`, Direct Write off (AD-23, AD-25).

Security spec `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md` (adds to the §0 revision already in the working tree):
- :27: changelog lists §3.1, §3.2 and §6.2 as SUPERSEDED as well.
- :59, :73, :104, :115, :118: pointers to the matching §0.11 item.
- :120: sandbox-bridge reworded as the sixth item, matching the aligned PRD.
- :143, :146: §0.10 rows for §3.1/§3.2 and §6.2 marked SUPERSEDED.
- :153–:166: §0.11 rewritten as "Open decisions", each listed once with options and an owner.
- :565: §3.1 SUPERSEDED marker for the `mcp_*` event types (Story 71.2: `data_access` + `action: 'agent_call'`).
- :589: §3.2 SUPERSEDED marker (AD-25 tuple; HMAC `params_hash` per Story 71.2).
- :634: §3.4 line reference corrected to `AuditLogService.ts:65`, plus an adjustable-retention note.
- :781: §6.2 SUPERSEDED marker (descriptor + HMAC `hello` replace the token file).

Not edited: epic-70 :237 already matches ADR §7. PRD `addendum.md` and `reconcile-*.md` still say "session token"; they are dated companions, not binding.

## Open decisions (for you)

1. **Rate-limit scope.** AD-22 keys limits by `(host_id, session_id)` but states them "per host". Options: (a) one per-host bucket shared by all of that host's sessions; (b) one bucket per session. Also, ceilings reset on reconnect: accept the reset, or carry ceilings per host for a window. *Recommend (a) and carrying the ceilings per host*, because with per-session buckets a host can multiply its budget by reconnecting.
2. **Audit timestamp and profile.** FR-14 requires a timestamp; the AD-25 tuple has none and also omits the `hello` profile. Options: (a) rely on the `AuditLog` entity timestamp; (b) add `at` and `profile` to the AD-25 tuple. *Recommend (b)*: a one-line spine erratum makes the record self-describing in exports.
3. **Audit retention.** NFR-6 and Story 71.6 say "adjustable"; `AuditLogService.ts:65` is fixed at 90 days and the spine is silent. Options: ship Cut 1 on the fixed 90 days until 71.6, or make it adjustable in Cut 1; set the bounds. *Recommend fixed 90 days for Cut 1, then 30–365 days in 71.6.*
4. **`authored_by` vs stripped provenance (AD-22).** Options: (a) name the authoring host; (b) use a generic value (`agent` / `user` / `external`) for other hosts' text and name the host only for the caller's own. *Recommend (b)*: it keeps the provenance strip intact and still marks the text as data.
5. **Audit `outcome` / `reason` value sets.** Options: one closed union in a constants module (AR-29 codes plus `queue_full`, `session_ceiling`, `invalid`, `not_available_to_hosts`), or free text. *Recommend the closed union*, owned by Story 71.2.
6. **Refused-call coalescing window.** Options: one window for every reason, or one per reason. *Recommend one 10 s window keyed by (host, reason)*, matching `queue_full`.
7. **Failed-`hello` audit shape.** Options: a record with `host_id` marked unauthenticated and no `session_id`, or a coalesced counter only. *Recommend the record, coalesced like other refusals.*
8. **HMAC challenge details.** Nonce source and length, freshness window, ledger proof of key. *Recommend 32-byte CSPRNG nonces, single use, and mutual proof*; Story 70.1 fixes the details.
9. **Endpoint hardening (T5).** Mutual authentication; behaviour when first-instance pipe creation fails; owner/mode check on the Linux `os.tmpdir()` fallback. *Recommend all three as fail-closed checks in Story 70.1*: refuse to serve and show a notice.

Items 1, 2 and 4 touch spine wording and need your call. Items 3 and 5 to 9 can be delegated to the owning stories once you agree with the recommendation.
