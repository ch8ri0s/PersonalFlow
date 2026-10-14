# Story 55.6: Job-Change Hints from Email Domains

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want a nudge when someone emails me from a company that contradicts my records,
so that job changes surface from signals I already have.

**Epic context:** Epic 55 "Freshness Cockpit," final story. Gmail scans already see every sender's domain; the KG already knows each contact's current employer (`works_at`). When those disagree — an email from `jane@newco.com` while the graph says Jane works at OldCo — that is a free job-change signal. This story emits a **"possible job change — verify on LinkedIn" suggestion** into the existing unified Review Inbox — **never an automatic edit** — with the evidence (sender domain, current company). Accepting routes into the LinkedIn re-check queue (Story 55.3); dismissing suppresses the hint.

**Audience:** Backend-heavy — a heuristic over the Gmail envelope stream, a new suggestion type, coalescing, and suppression. UI is the EXISTING suggestions inbox (UX-DR7) rendering a new typed card; a small accept/dismiss wiring.

**The load-bearing constraints (all non-negotiable):** (1) **Never a silent edit** — output is a review-queue suggestion only. (2) **No false positives from free-mail** — `gmail.com`/`outlook.com`/etc. and known-alias domains never trigger. (3) **Coalesce** duplicates for the same contact+domain; (4) **dismiss writes a suppression** so the same hint never nags twice.

## Acceptance Criteria

1. **AC1 — Domain-mismatch hint emitted.** During the Gmail scan, when a corporate sender domain for a matched contact does NOT match that contact's current company, a suggestion is emitted into the unified Review Inbox (`ai_suggestions`) with a distinct `suggestion_type`/`source_context` and payload evidence: `{ contact_id, sender_domain, current_company, current_company_id }` and a human title "possible job change — verify on LinkedIn". **Never** an automatic `works_at` edit. (FR-AR31, UX-DR4/UX-DR7)

2. **AC2 — Free-mail and known-alias domains never trigger.** If the sender domain is a public/free provider (`isPublicEmailProvider`) it is ignored. If the domain is already associated with the contact (one of their existing email domains) or is a known alias of the current company's domain, it is ignored. No hint for `jane@gmail.com`, none for a domain the contact already emails from. (FR-AR31)

3. **AC3 — Coalescing.** Multiple emails from the same contact+sender-domain produce at most ONE pending hint (not one per message). Re-seeing the same mismatch while a hint is already pending (or already dismissed/suppressed) is a no-op. (FR-AR31)

4. **AC4 — Dismiss writes a suppression.** Dismissing the hint records a suppression keyed by `(contact_id, sender_domain)` so the mismatch never re-surfaces for that pair. (FR-AR31)

5. **AC5 — Accept routes to the LinkedIn re-check queue.** Accepting the hint routes the contact into the re-check queue / opens the LinkedIn tab check-updates flow (Story 55.3 / `kg:linkedin-tab:*`) — the user verifies and the diff/apply engine (never this story) does any actual `works_at` change. (UX-DR4)

6. **AC6 — Lands in the existing inbox, not a new one.** The hint renders in the existing suggestions-inbox / Activity Center as a typed card with accept/reject — no bespoke inbox. i18n + a11y. (UX-DR7, NFR-AR6)

## Tasks / Subtasks

- [ ] **Task 1 — Suggestion type + suppression store** (AC: 1, 4)
  - [ ] 1.1 Extend `SuggestionType` in `src/repositories/aiSuggestion/AISuggestion.types.ts` with `'job_change'` (union currently `'contact'|'company'|'relationship'|'email'|'phone'`). Check the CHECK constraint / schema migrations (`20260214100000-add-check-constraints-and-indexes.ts`, `20260218100000-fix-ai-suggestions-schema.ts`) — if `suggestion_type` is constrained, add a forward migration widening it.
  - [ ] 1.2 New suppression: a table `job_change_hint_suppressions (id, contact_id, sender_domain, dismissed_at, dismissed_by, UNIQUE(contact_id, sender_domain))` (mirror `dismissed_email_blocklist` shape, `20260211000000`), OR reuse `ai_suggestions` dismissed status keyed by a deterministic payload — recommend the dedicated table for a clean `(contact_id, domain)` unique key. Migration `20260710000000-add-job-change-hint-suppressions.ts`.
- [ ] **Task 2 — The mismatch heuristic** (AC: 1, 2, 3)
  - [ ] 2.1 A service (e.g. `src/services/kg/workflows/JobChangeHintService.ts`, sibling to the email-metadata workflow) consuming the Gmail envelope stream (`emitHeaders`) — reuse the SAME single stream pass as 55.4's interaction ingestion and the email-metadata tag workflow (do not add a third mailbox scan).
  - [ ] 2.2 For each envelope: extract sender domain from `fromEmail` (`split('@')[1]`, lowercased — reuse `ContactClassifier`/`Email.ts` normalization). Skip if `isPublicEmailProvider(domain)` (`src/config/publicEmailProviders.ts` — the canonical list; do NOT reinvent — several ad-hoc copies exist, use this one).
  - [ ] 2.3 Resolve the contact via `resolveContactIdByEmail` (`has_email` back-lookup). Read the contact's current employer: `current_company` / `current_company_id` from `contact_list_cache`, or `works_at` (is_current) relation.
  - [ ] 2.4 Skip if the domain is already one of the contact's known email domains, or a known alias of the current company's domain (Open Q1 — company→domain mapping). Otherwise it's a mismatch candidate.
  - [ ] 2.5 Coalesce: before emitting, check for an existing pending hint for `(contact_id, sender_domain)` (query `ai_suggestions WHERE source_context = 'job_change_domain_v1' AND status='pending'` filtered by payload — use `AISuggestionCRUDRepository`'s `source_context`-scoped query L356) and check the suppression table. Emit only if neither exists.
  - [ ] 2.6 Emit via `AISuggestionRepository.create` / `createMany`: `suggestion_type:'job_change'`, `source_context:'job_change_domain_v1'`, `confidence` (heuristic, e.g. 0.6), `payload:{ contact_id, sender_domain, current_company, current_company_id }`.
- [ ] **Task 3 — Inbox card + accept/dismiss** (AC: 5, 6)
  - [ ] 3.1 Render the `job_change` suggestion in the existing suggestions inbox (`src/renderer/src/components/suggestions/useSuggestionsInbox.ts`, `src/renderer/src/hooks/ai/useSuggestions.ts`, `src/renderer/src/ipc/operations/suggestionOperations.ts`) as a typed card showing "possible job change" + evidence (sender domain → vs current company). i18n keys, a11y.
  - [ ] 3.2 Accept → route the contact into the re-check queue / open the LinkedIn tab check flow (55.3 primitives). Mark the suggestion approved.
  - [ ] 3.3 Dismiss → mark dismissed AND write the `(contact_id, sender_domain)` suppression (Task 1.2).
- [ ] **Task 4 — Tests** (AC: 1–5)
  - [ ] 4.1 Positive: envelope `jane@newco.com`, contact Jane `works_at` OldCo → one `job_change` suggestion with correct evidence; NO `works_at` mutation occurs (assert the relation is untouched).
  - [ ] 4.2 Free-mail negative: `jane@gmail.com` → no hint.
  - [ ] 4.3 Known-domain negative: sender domain already on the contact / matches current company alias → no hint.
  - [ ] 4.4 Coalescing: three emails same contact+domain → one pending hint.
  - [ ] 4.5 Suppression: dismiss → re-scan same mismatch → no new hint.
  - [ ] 4.6 Accept: routes into the re-check queue (assert the queue/flow entry), suggestion → approved.

## Dev Notes

### Previous Story Intelligence (Stories 55.3, 55.4, and the epic)

- **55.4** built the Gmail envelope consumer + contact resolution (`resolveContactIdByEmail`) and the single-stream-pass pattern. This story is a SECOND consumer of the same `emitHeaders` stream — fold it into the same pass (55.4 Open Q4) to avoid a third mailbox scan. Keep the two consumers (interaction recording vs. job-change heuristic) as separate services sharing one iteration.
- **55.3** built the re-check queue + the LinkedIn-tab check-updates entry point — AC5 routes accepted hints there. Reuse its entry point, don't build a parallel one.
- **55.2/55.3** established the never-silent-edit + review-queue philosophy that this story embodies most literally (a mismatch is a _hint_, the diff/apply engine does edits).

### Current state (READ FIRST)

- **Suggestion inbox / storage:** `ai_suggestions` table (`20260210000000-add-ai-suggestions-tables.ts`: `id, suggestion_type, payload(JSON), confidence, status(default 'pending'), source_context, …`). Types: `src/repositories/aiSuggestion/AISuggestion.types.ts` (`SuggestionType` union, `SuggestionStatus`, `CreateSuggestionInput`). CRUD: `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts` (`create` L88, `createMany` L111, `dismiss` L258, `source_context`-scoped query L356). Schema constraint migrations: `20260214100000-add-check-constraints-and-indexes.ts`, `20260218100000-fix-ai-suggestions-schema.ts` — **check whether `suggestion_type` has a CHECK constraint before adding `'job_change'`.**
- **Suppression precedent:** `dismissed_email_blocklist` (`20260211000000`, UNIQUE on `email`; reason column added `20260406120000`) — "dismissed to prevent re-suggesting." Mirror the shape for `(contact_id, sender_domain)`.
- **Free-mail list (REUSE):** `src/config/publicEmailProviders.ts` — `PUBLIC_EMAIL_PROVIDERS` Set + `isPublicEmailProvider(domain)`. Consumers: `ContactClassifier.ts` (L290 domain extraction, L404 public check), `CompanyExtractionService.ts`. **Do NOT reinvent** — MEMORY-flagged ad-hoc copies exist in `utils/companyExtraction.ts`, `utils/contactHelpers.ts`, `utils/domainAnalysis.ts`, etc. Email alias canonicalization (`googlemail.com→gmail.com`): `src/shared/matching/normalize/Email.ts`.
- **Current employer:** `works_at` relation (indexes `idx_relations_works_at`, partial `idx_relations_employment_current`), denormalized to `contact_list_cache.current_company`/`current_company_id` via triggers (`20260609000000`). Read the denormalized value for speed.
- **Contact resolution:** `resolveContactIdByEmail` (`src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters.ts`).
- **Emit pattern to mirror:** `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — proposes suggestions with a distinct `source_context`, "Nothing touches the KG without user approval," dedups against existing KG state before proposing.
- **Inbox UI:** `src/renderer/src/components/suggestions/useSuggestionsInbox.ts`, `src/renderer/src/hooks/ai/useSuggestions.ts`, `src/renderer/src/ipc/operations/suggestionOperations.ts`.

### Coalescing with Epic 59 (FR-AR51)

The epic notes email-domain hints (FR-AR31) are **coalesced** with LinkedIn DMA snapshot job-change events (Epic 59.3, FR-AR51) — "different mechanism, same event surface." Use a `source_context` and payload shape that a future Epic-59 coalescer can dedup against (same contact + job-change semantics). Don't hard-code assumptions that block that; a shared `job_change` type is the seam.

### The heuristic is inherently fuzzy — keep it conservative

- Comparing a raw sender domain to a company NAME is unreliable (the KG may store "OldCo", not `oldco.com`). Bias toward **precision over recall**: only emit when confident it's a NEW corporate domain (non-free, not already known to the contact, not an alias of the current employer). Missing some job changes is fine; a flood of false "job change" nags is not (confirmation-fatigue is the explicit UX-DR7 guard).
- Confidence is a heuristic constant, not a model output — no LLM in this story.

### Never-silent-edit (the whole point)

`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` O-4: "an email from `jane@newco.com` when the KG says Jane works at OldCo is a free job-change hint — surface it as a 'verify on LinkedIn' nudge." This story emits the nudge; the existing diff/apply engine (Epic 50) does any actual employment change after the user verifies. Assert in tests that NO `works_at` write happens here.

### Naming / conventions

- Backend: snake_case (`sender_domain`, `current_company_id`, `job_change_domain_v1`). Suggestion payload keys: snake_case (consumed by the inbox which follows the same convention as other suggestion payloads).
- i18n keys for the card; a11y for accept/dismiss buttons (`aria-label`).

### What this story does NOT do

- ❌ Never edits `works_at` / employment — hint only.
- ❌ Does NOT record interaction timestamps (55.4) though it reads the same stream.
- ❌ Does NOT implement Epic 59 DMA snapshots — only leaves the coalescing seam.
- ❌ No new inbox surface (UX-DR7).

### Project Structure Notes

CREATE:

- `src/database/migrations/20260710000000-add-job-change-hint-suppressions.ts` (+ possible `suggestion_type` CHECK widening migration)
- `src/services/kg/workflows/JobChangeHintService.ts` (+ types)
- Tests (positive, free-mail, known-domain, coalescing, suppression, accept-routing)

UPDATE:

- `src/repositories/aiSuggestion/AISuggestion.types.ts` (`SuggestionType` union)
- The Gmail envelope driver (shared with 55.4) to invoke the hint service in the same pass
- Suggestions inbox renderer (typed `job_change` card) + `en.json`/`fr.json`
- Accept path wiring to the 55.3 re-check queue / LinkedIn tab flow

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.6" (L847-860); FR-AR31 (L83); UX-DR4 (L162), UX-DR7 (L165); FR-AR51 coalescing note (L89, L282).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` O-4.
- Emit-pattern reference: `src/services/kg/workflows/EmailMetadataTagWorkflow.ts`; Story `_bmad-output/implementation-artifacts/46-1-email-header-envelope-contract.md`.
- MEMORY.md → "PII-log regex matches by substring, not intent" (careful logging sender domains); "Dup-matching normalizers must not route through validators"; "LLM rescue band bypassed by broad rules"; "as-any + try/catch creates zombie features"; "Zod schema defaults must dispatch behavior".

## Open Questions for Architect (resolve before merging the story PR)

1. **Company → domain matching.** How do we decide a sender domain "contradicts" the current company when the KG stores a company name, not a domain? Options: (a) require a company `domain` property (populate from `CompanyExtractionService`/`domainAnalysis`); (b) only compare against the contact's own historical email domains + a curated alias set; (c) flag any new corporate domain not already known to the contact regardless of company-name match. Recommend (c) for v1 (precision via "new corporate domain unknown to this contact"), refine later.
2. **Suggestion-type CHECK constraint.** Does `ai_suggestions.suggestion_type` have a CHECK/whitelist that must be widened for `'job_change'`? Verify in the constraint migrations before assuming a free-text column.
3. **Suppression scope.** `(contact_id, sender_domain)` forever, or with a cooldown/expiry (like Epic 21's permission cooldown)? Recommend permanent for v1; revisit if a contact legitimately returns to a domain.
4. **Recipient direction.** Only trigger on inbound (contact is the SENDER, `fromEmail`) — a domain in `toEmails` doesn't imply the contact's own employer. Recommend inbound-only for this heuristic (unlike 55.4 which counts both directions as interaction).

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
