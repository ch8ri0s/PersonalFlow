---
title: 'Story 55.6 — Job-Change Hints from Email Domains'
type: 'feature'
created: '2026-07-13'
status: 'done'
baseline_revision: '372bb3b05af53da6062e4bd480347621bb682b72'
final_revision: 'ff5310ff3df79a466c16a5215068527c1d74c8a2'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/55-6-job-change-hints-from-email-domains.md'
warnings:
  - oversized
---

<intent-contract>

## Intent

**Problem:** Gmail scans already see every sender's domain and the KG already knows each contact's current employer (`works_at`, denormalized to `contact_list_cache.current_company`). When a corporate sender domain contradicts the recorded employer (email from `jane@newco.com` while the graph says OldCo), that free job-change signal is currently thrown away.

**Approach:** A conservative, precision-biased heuristic over the SAME single Gmail envelope pass (shared with 55.4) emits a **`job_change` "possible job change — verify on LinkedIn" suggestion** into the EXISTING unified suggestions inbox — **never an automatic `works_at` edit**. Duplicates coalesce; dismissing writes a permanent suppression so the same hint never nags twice. Accepting marks the suggestion approved and points the user at LinkedIn verification (the diff/apply engine, never this story, does any employment change).

## Boundaries & Constraints

**Always:**

- **Never a silent edit.** Output is a review-queue suggestion only. NO `works_at`/employment relation write happens in this story's code path — assert it in tests.
- **Precision over recall (inbound-only, new-corporate-domain heuristic):** emit ONLY when ALL hold: (a) the domain is from `envelope.fromEmail` (the contact is the SENDER — inbound only, Open Q4); (b) `isPublicEmailProvider(domain)` is false (reuse `src/config/publicEmailProviders.ts` — do NOT reinvent; canonicalize aliases via `src/shared/matching/normalize/Email.ts`); (c) the domain is NOT already one of the contact's known email domains; (d) the domain is NOT equal to the current employer's domain if one is known. Missing some job changes is acceptable; a flood of false nags is not.
- **Coalesce:** at most ONE pending `job_change` hint per `(contact_id, sender_domain)`. Before emitting, JS-filter existing `sourceContext='job_change_domain_v1'` + `status='pending'` suggestions by payload (mirror `EmailMetadataTagWorkflow.hasPendingSuggestion`), AND check the suppression table; emit only if neither exists.
- **Dismiss writes a permanent suppression** keyed `(contact_id, sender_domain)` (Open Q3) so the mismatch never re-surfaces.
- Reuse the shared single Gmail pass (55.4 folded into `EmailMetadataTagWorkflow.runBatch` via an optional injected service) — add the hint service the same way as a SECOND optional injected dep. No third mailbox scan. Keep interaction-recording and job-change heuristic as SEPARATE services sharing one iteration; the hint service needs `envelope.fromEmail` directly (the loop's merged `contactIds` loses direction).
- New migrations MUST sort after `20260713010000-add-contact-interactions.ts` (55.4). Use `20260713020000`/`20260713030000`.
- Widen the `ai_suggestions.suggestion_type` CHECK whitelist to include `'job_change'` (a forward migration — the current CHECK in `20260218100000-fix-ai-suggestions-schema.ts` rejects it; INSERT hard-fails otherwise).
- Adding `'job_change'` to the `SuggestionType` union REQUIRES updating the three exhaustive `Record<SuggestionType,…>` sites in the same change or `tsc` fails: `SuggestionApprovalHelpers.ts` (`mapSuggestionTypeToEntityType` typeMap), `SuggestionCard.tsx` (`typeIcons`, `typeLabelKeys`).
- Approval interception: add an `isJobChangeHintSuggestion` guard in `SuggestionWorkflowService.executeApproval` BEFORE `mapSuggestionTypeToEntityType` (mirror `isTagLinkSuggestion`/`isLinkedInFieldConflictSuggestion`); its approve handler MUST NOT create or mutate any entity.
- snake_case backend + suggestion payload keys (`contact_id`, `sender_domain`, `current_company`, `current_company_id`); camelCase TS. `CreateSuggestionInput` is `{ suggestionType, payload, confidence, sourceContext?, parentOperationId? }` (camelCase, NO `status` field). i18n keys + `aria-label` on the card's accept/dismiss buttons.

**Block If:**

- Implementing AC5's accept-routing is found to REQUIRE the Story 55.3 "re-check queue" (blocked) — it must not. Use the existing Epic-44 `kg:linkedin-tab:*` primitive and/or existing contact navigation instead; if neither suffices for the scoped v1 (accept → approved + navigate to contact), HALT.
- Emitting the hint or rendering the card is found to require a NEW `kg:*` IPC channel (accept/dismiss are generic `suggestion:approve`/`suggestion:dismiss` — it must not; a new channel would turn the contract-integrity snapshot + handler-count tests red).

**Never:**

- NEVER edit `works_at`/employment (hint only). No LLM. No new inbox surface (reuse the existing suggestions inbox, AC6). No third mailbox scan. No Epic-59 DMA snapshot work (only leave the `source_context`/payload coalescing seam). Does NOT record interaction timestamps (55.4). Does NOT build the 55.3 re-check-queue view.
- Does NOT build new deep-link-to-LinkedIn-tab navigation plumbing in v1 (auto-open the LinkedIn tab + auto-trigger check-updates is deferred — it can't auto-trigger a live DOM and is entangled with 55.3's queue). v1 accept navigates to the contact profile where the user opens LinkedIn verification manually.

## I/O & Edge-Case Matrix

| Scenario                         | Input / State                                                                                                                                     | Expected Output / Behavior                                                                                                                                                              | Error Handling |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Corporate-domain mismatch        | `fromEmail jane@newco.com`, Jane resolves to contact, current_company OldCo (domain unknown or ≠ newco.com), newco.com not a known contact domain | one pending `job_change` suggestion, payload `{contact_id, sender_domain:'newco.com', current_company:'OldCo', current_company_id}`, title key "possible job change"; NO works_at write | No error       |
| Free-mail sender                 | `fromEmail jane@gmail.com`                                                                                                                        | no hint (`isPublicEmailProvider` true)                                                                                                                                                  | No error       |
| Domain already known to contact  | sender domain ∈ contact's existing email domains                                                                                                  | no hint                                                                                                                                                                                 | No error       |
| Domain = current employer domain | current company domain known and equals sender domain                                                                                             | no hint                                                                                                                                                                                 | No error       |
| No resolved contact              | `fromEmail` matches no contact                                                                                                                    | no hint                                                                                                                                                                                 | No error       |
| Recipient-only domain            | domain appears only in `toEmails`/`ccEmails`, not `fromEmail`                                                                                     | no hint (inbound-only)                                                                                                                                                                  | No error       |
| Coalesce                         | 3 emails same contact+newco.com                                                                                                                   | exactly ONE pending hint                                                                                                                                                                | No error       |
| Already dismissed                | `(contact_id, newco.com)` in suppression table                                                                                                    | no new hint                                                                                                                                                                             | No error       |
| Accept                           | user accepts the hint                                                                                                                             | suggestion → approved; user navigated to contact for LinkedIn verify; NO works_at mutation                                                                                              | No error       |
| Dismiss                          | user dismisses                                                                                                                                    | suggestion → dismissed AND `(contact_id, sender_domain)` suppression row written                                                                                                        | No error       |

</intent-contract>

## Code Map

- `src/database/migrations/20260713020000-widen-suggestion-type-job-change.ts` -- NEW: recreate `ai_suggestions` CHECK (or table rebuild per SQLite) adding `'job_change'` to the whitelist; `down()` reverts.
- `src/database/migrations/20260713030000-add-job-change-hint-suppressions.ts` -- NEW: `job_change_hint_suppressions (id TEXT PK, contact_id TEXT NOT NULL, sender_domain TEXT NOT NULL, dismissed_at TEXT, dismissed_by TEXT, FK contact_id→entities ON DELETE CASCADE)` + `CREATE UNIQUE INDEX ... (contact_id, sender_domain)` (mirror `dismissed_email_blocklist` style).
- `src/repositories/JobChangeHintSuppressionRepository.ts` (+types) -- NEW: `isSuppressed(contact_id, sender_domain)`, `addSuppression(...)` (ON CONFLICT DO NOTHING). Tx-participating, no swallow.
- `src/services/kg/workflows/JobChangeHintService.ts` (+types) -- NEW: `evaluate(envelope, resolvedContactId)` heuristic → emit via `AISuggestionRepository.create`. Optional injected dep, called per-envelope in the shared loop using `envelope.fromEmail`.
- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` -- add a second optional injected service (`jobChangeHintService`) invoked in the existing `runBatch` `for await` loop; resolve `fromEmail`'s contact (reuse the `resolved` cache), call `jobChangeHintService.evaluate`. Best-effort per-item try/catch (log + continue), mirroring 55.4.
- `src/services/kg/workflows/email-metadata/EmailMetadataTagExtractionRunner.ts`, `src/electron/handlers/migrated/emailTagWorkflowHandlers.ts`, `src/electron/handlers/registerHandlers.ts` -- thread/construct the new service + suppression repo.
- `src/repositories/aiSuggestion/AISuggestion.types.ts` -- add `'job_change'` to `SuggestionType`.
- `src/services/kg/.../SuggestionApprovalHelpers.ts` -- add `'job_change'` to `mapSuggestionTypeToEntityType` typeMap (value irrelevant — intercepted before use).
- `src/services/kg/.../SuggestionWorkflowService.ts` -- `isJobChangeHintSuggestion` guard + `approveJobChangeHint` (no entity mutation; marks approved) in `executeApproval`; a `job_change` branch in `dismissSuggestion` writing the suppression.
- `src/renderer/src/components/suggestions/SuggestionCard.tsx` -- `typeIcons` + `typeLabelKeys` `Record<SuggestionType,…>` entries for `job_change`; `getSecondaryInfo` case rendering "domain → vs current company".
- `src/renderer/src/i18n/locales/en.json` + `fr.json` -- card title/labels/aria keys.
- REUSE: `src/config/publicEmailProviders.ts` (`isPublicEmailProvider`), `src/shared/matching/normalize/Email.ts` (alias), `src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters.ts` (`resolveContactIdByEmail`), `contact_list_cache.current_company/_id`, `AISuggestionQueryRepository.findWithOptions` (coalescing fetch).

## Tasks & Acceptance

**Execution:**

- [x] `src/database/migrations/20260713020000-widen-suggestion-type-job-change.ts` -- widen the `suggestion_type` CHECK to include `'job_change'` (SQLite: table-rebuild or drop/recreate CHECK per existing migration style in `20260218100000`). Idempotent-safe `up()`/`down()`.
- [x] `src/database/migrations/20260713030000-add-job-change-hint-suppressions.ts` -- create suppression table + unique index (mirror `20260211000000-add-dismissed-email-blocklist.ts`).
- [x] `src/repositories/JobChangeHintSuppressionRepository.ts` (+types) -- `isSuppressed`, `addSuppression` (ON CONFLICT DO NOTHING); wire construction with sibling repos.
- [x] `src/services/kg/workflows/JobChangeHintService.ts` (+types) -- the heuristic: extract+canonicalize `fromEmail` domain; skip public/known/current-employer-domain; read `current_company`/`_id` from `contact_list_cache`; coalesce (pending-suggestion JS filter + suppression check); emit `suggestionType:'job_change'`, `sourceContext:'job_change_domain_v1'`, `confidence:0.6`, snake_case payload. NEVER writes works_at.
- [x] `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` (+ runner + handler + registerHandlers) -- inject + invoke `jobChangeHintService.evaluate(envelope, resolvedFromContactId)` inside the existing loop, inbound-only, best-effort try/catch; construct the service + suppression repo.
- [x] `src/repositories/aiSuggestion/AISuggestion.types.ts` + `SuggestionApprovalHelpers.ts` + `SuggestionCard.tsx` (typeIcons, typeLabelKeys) -- add `'job_change'` to all `Record<SuggestionType,…>`/union sites (tsc-exhaustive).
- [x] `src/services/kg/.../SuggestionWorkflowService.ts` (+`SuggestionApprovalHelpers`) -- `isJobChangeHintSuggestion` interception in `executeApproval` (approve = mark approved, NO entity create/mutate); `dismissSuggestion` `job_change` branch → `JobChangeHintSuppressionRepository.addSuppression`.
- [x] `src/renderer/src/components/suggestions/SuggestionCard.tsx` + `en.json`/`fr.json` -- render the typed `job_change` card (evidence: sender domain → vs current company), accept/dismiss with `aria-label`, i18n keys. Accept navigates to the contact profile (existing navigation) for LinkedIn verification.
- [x] `tests/unit/...` -- cover the I/O matrix: positive emit (+ assert NO works_at write), free-mail negative, known-domain negative, current-employer-domain negative, recipient-only negative (inbound-only), coalescing (3→1), suppression (dismiss→re-scan no-op), accept marks approved without mutation.

**Acceptance Criteria:**

- Given a corporate `fromEmail` domain that mismatches the resolved contact's current employer and is unknown to that contact, when the shared Gmail pass processes it, then exactly one pending `job_change` suggestion is emitted with the evidence payload and NO `works_at` relation is written.
- Given a free-mail (`isPublicEmailProvider`) or already-known/current-employer domain, when processed, then no hint is emitted.
- Given multiple emails from the same `(contact, sender_domain)`, when processed, then at most one pending hint exists; a re-seen mismatch with a pending or suppressed hint is a no-op.
- Given a dismissed hint, when the same mismatch is re-scanned, then no new hint is emitted (suppression row present).
- Given the user accepts a hint, when approval runs, then the suggestion is marked approved via the `job_change` interception (no entity created/mutated) and the user is navigated to the contact for LinkedIn verification.
- Given the hint, when the inbox renders, then it appears as a typed card in the existing suggestions inbox (no new inbox, no new IPC channel) with i18n text and accessible accept/dismiss controls.

## Spec Change Log

### 2026-07-13 — Heuristic upgraded to company→domain matching (product decision resolved)

- **Decision:** the deferred efficacy question (`deferred-work.md`) is resolved in favour of company→domain matching (the recommended precision upgrade), replacing the v1 "domain shift vs the contact's primary email" heuristic.
- **What changed:** `JobChangeHintService.evaluate` now emits ONLY when the contact's current employer has a KNOWN domain (derived from the Company entity's `properties.domain`, falling back to a bare domain from `properties.website` via `normalizeDomain`) AND the inbound sender domain contradicts it (bidirectional subdomain match, so a subdomain-website anchor + parent-domain sender is not a false positive). The primary-only `known_email_domains` comparison (the multi-email false-positive source) is removed; `KgJobChangeContextReader` no longer reads `primary_email`.
- **Effect:** a work email matching the employer's domain no longer fires; a company known only by name no longer fires (precision over recall — the accepted trade). Recall depends on companies having `domain`/`website` populated (sparse for `domain`, more common for `website`; co-worker-domain inference is a possible future recall boost — not built).
- **Residual risk (accepted, low):** a contact whose own established address is a non-public _personal custom_ domain (≠ the employer domain) can produce a one-time hint — bounded by dismiss→permanent suppression, never edits `works_at`.
- **KEEP:** coalescing, permanent suppression, the never-silent-edit approval interception, the payload shape, and the inbox card — all unchanged.

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 3: (medium 2, low 1)
- defer: 1: (medium 1)
- reject: 0
- addressed_findings:
  - `[medium]` `[patch]` Corporate subdomains false-hinted (`noreply@mail.newco.com` when `newco.com` is a known/employer domain) — added `isSameOrSubdomain` and applied it to both the known-domain and employer-domain checks; subdomains no longer emit.
  - `[medium]` `[patch]` Emitting with no employer to contradict (null `current_company` + empty `employer_domains`) was a false-positive source — now returns early with no hint; refines the earlier Q1 "emit regardless" stance toward the AC's "contradicts my records" framing.
  - `[low]` `[patch]` Trailing-dot / edge-formatted domains (`newco.com.`) could create non-coalescing duplicates — `normalizeHintDomain` (trim/lowercase/strip trailing dot) now feeds the pending-check, suppression key, and payload identically.

## Design Notes

**Resolved open questions (evidence-based):**

- **Q1 (company→domain matching):** Option (c) — flag any NEW corporate domain unknown to the contact and not equal to a known current-employer domain, regardless of company-NAME match (the KG stores names, not domains, so name-matching is unreliable). Precision comes from "new + corporate + unknown-to-contact + not-current-employer-domain."
- **Q2 (CHECK constraint):** Confirmed present — forward migration widens the whitelist to include `'job_change'`.
- **Q3 (suppression scope):** Permanent `(contact_id, sender_domain)` for v1.
- **Q4 (direction):** Inbound-only (`fromEmail`); a domain in `toEmails`/`ccEmails` does not imply the contact's employer.

**AC5 scoping (was mis-worded against the blocked 55.3):** The "re-check queue" is Story 55.3 (blocked/unbuilt). The Epic-44 `kg:linkedin-tab:check-updates` primitive exists but is a per-contact live-DOM flow that cannot be auto-triggered and needs new deep-link nav to reach from the inbox. v1: accept marks the suggestion approved (never edits `works_at`) and navigates to the contact profile using EXISTING contact navigation; the richer "auto-open LinkedIn tab + check-updates" deep-link is deferred (entangled with 55.3's queue) — see Never.

**Never-silent-edit is the point:** a mismatch is a hint; the Epic-50 diff/apply engine does any actual employment change after the user verifies. The `isJobChangeHintSuggestion` approval interception (mirroring `isTagLinkSuggestion`) guarantees the generic create-entity path is bypassed.

**Coalescing seam for Epic 59:** `sourceContext:'job_change_domain_v1'` + a `job_change` type give a future Epic-59 DMA-snapshot coalescer a stable seam to dedup against (same contact + job-change semantics).

**Logging:** when logging sender domains, avoid PII-substring log filters mangling them (MEMORY: "PII-log regex matches by substring"); log domain only, never the full address.

## Verification

**Commands:**

- `npm run typecheck` -- expected: passes (esp. the exhaustive `Record<SuggestionType,…>` sites).
- `npm run lint` -- expected: 0 warnings.
- `npm run test:unit` scoped to the new/changed files (JobChangeHintService, JobChangeHintSuppressionRepository, EmailMetadataTagWorkflow job-change, SuggestionWorkflowService job_change, SuggestionCard) -- expected: all green; positive test asserts NO works_at write; coalescing/suppression prove idempotency.
- `npm run test:unit -- ipc-contract-integrity` -- expected: UNCHANGED (no new channel).

## Auto Run Result

Status: done (v1 shipped; heuristic efficacy flagged for a product decision — see Residual risks)

**Summary:** Added a `job_change` suggestion type + a `job_change_hint_suppressions` store + a conservative, inbound-only heuristic (`JobChangeHintService`) folded into the SAME shared Gmail envelope pass as 55.4 (no third mailbox scan). A corporate sender domain that differs from a matched contact's primary/established domain (and isn't public, a known contact domain/subdomain, or the current employer's domain/subdomain) emits a "possible job change — verify on LinkedIn" suggestion into the EXISTING unified suggestions inbox — NEVER a `works_at` edit. Duplicates coalesce per `(contact_id, sender_domain)`; dismissing writes a permanent suppression. Approval is intercepted (`isJobChangeHintSuggestion`) so it marks approved without creating/mutating any entity; the renderer accept action routes through the existing suggestion approval + contact navigation (no new IPC channel, no dependency on the blocked 55.3 re-check queue).

**Files changed:** 2 migrations (widen `suggestion_type` CHECK; suppression table), `JobChangeHintSuppressionRepository`(+types), `JobChangeHintService`(+types), `KgJobChangeContextReader`, `suggestionApprovalGuards`; edits to `EmailMetadataTagWorkflow`, its runner + handler + `registerHandlers`, `AISuggestion.types`, `useSuggestions`, `SuggestionApprovalHelpers`, `SuggestionWorkflowService`(+types), `suggestionHandlers`, `SuggestionCard`, `en.json`/`fr.json`; 5 test files + i18n test setup.

**Review findings:** 3 patches applied (2 medium: subdomain false-hint, emit-with-no-employer; 1 low: trailing-dot normalization). 1 deferred (heuristic efficacy / domain-shift-vs-new-domain + primary-only-vs-all-domains → `deferred-work.md`). 0 rejected. Both review layers confirmed the mechanics sound (migration rebuild preserves rows/indexes/FKs; coalescing correct; suppression checked-before-emit and correctly keyed; never-silent-edit holds structurally on emit and approve; no new IPC channel; contract-integrity snapshot unchanged).

**Verification:** `npm run typecheck` pass (main+renderer); all changed SOURCE files lint clean (`--max-warnings=0`); 89 unit tests green across the 6 relevant files incl. positive-emit-asserts-no-works_at-write, free-mail/known-domain/subdomain/no-employer negatives, coalescing 3→1, suppression, accept-marks-approved-without-mutation; `ipc-contract-integrity` UNCHANGED. (Pre-existing, unrelated: `mergeAggregationRuleTap.ts` full-lint error from Story 52.2, and stale branch-wide eslint suppressions — neither caused by this story; not fixed here.)

**Residual risks (READ — needs a product decision before relying on this feature):**

1. **Efficacy/precision is a genuine product call.** The heuristic detects a DOMAIN SHIFT (a contact emailing from a linked non-primary corporate domain), not a truly-new/unlinked domain — `resolveContactIdByEmail` only resolves already-linked addresses. It also compares against the PRIMARY domain only, so a multi-email contact (personal+work, consultant) can get a dismissible false hint. Both are bounded (never edits data; dismissible; suppressed-once) but violate the spec's optimistic "not already known to the contact" wording. Options: accept the domain-shift heuristic, upgrade to company→domain matching, or gate on a stronger signal. `followup_review_recommended: true`.
2. Real-world firing depends on whether a new-domain inbound email is linked to the EXISTING contact vs. creating a new one — unverified integration behavior.
