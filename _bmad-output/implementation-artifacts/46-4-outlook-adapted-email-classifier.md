# Story 46.4: Outlook-Adapted Email Classifier (No Raw Headers)

Status: draft

## Story

As a developer,
I want an email classifier that works without raw message headers — using only sender email patterns, display name heuristics, and LLM fallback — so that the Outlook Web scan can filter out noise (marketing, automated, no-reply) before writing interaction rows to the database.

**Epic context:** The existing `ContactClassifier` (`src/services/kg/integrations/ContactClassifier.ts`) is a two-stage classifier: Stage 1 uses RFC headers (`List-Unsubscribe`, `Precedence`, `Auto-Submitted`, `Return-Path`) + email prefix patterns; Stage 2 uses Gemma LLM fallback for ambiguous cases. The Gmail scanner has full access to 9 metadata headers per email. The Outlook Web DOM scraper (Story 46.3) only surfaces: `senderEmail`, `senderName`, `date`, `is_reply`. Raw headers are inaccessible without opening each email (unacceptable — too slow, too invasive).

This story delivers `OutlookEmailClassifier` — a thin adapter that reuses `ContactClassifier`'s Stage 1 prefix/domain/behavioral rules and Stage 2 LLM fallback, but skips the RFC header rules (no headers available). The input contract is adapted to `{ email: string; name: string | null; subject?: string | null }`. Subject is optional here — Story 46.3's extractor can surface the subject preview from the message row DOM if available, but the classifier must work without it.

**Dependency:** Story 46.3 must be designed (types). `ContactClassifier` and `GmailScanLlmFallback` are already in the codebase.

## Acceptance Criteria

1. **AC1 — `OutlookEmailClassifier` class.** Created at `src/services/kg/integrations/OutlookEmailClassifier.ts`. Constructor:
   ```typescript
   constructor(options?: { llmFallback?: GmailScanLlmFallback; llmCallCap?: number })
   ```
   The `llmFallback` and `llmCallCap` optional params mirror `ContactClassifier`'s constructor signature — dependency injection for testability.

2. **AC2 — `classify(input: OutlookSenderInput): Promise<ClassificationResult>`.** Method signature:
   ```typescript
   interface OutlookSenderInput {
     email: string;
     name: string | null;
     subject?: string | null; // optional — from row preview if available
   }
   async classify(input: OutlookSenderInput): Promise<ClassificationResult>
   ```
   Returns the same `ClassificationResult` type from `ContactClassifier` (`classification`, `confidence`, `should_create_suggestion`, `signals`).

3. **AC3 — Stage 1: email-address pattern rules (deterministic, <1 ms).** The classifier applies these rules in order; first match wins:
   - **Exact-prefix block list** (confidence 0.97): `noreply`, `no-reply`, `do-not-reply`, `donotreply`, `mailer-daemon`, `postmaster`, `bounce`, `bounces`, `unsubscribe`, `newsletter`, `notifications`, `notification`, `alert`, `alerts`, `marketing`, `updates`, `info`, `support`, `help`, `feedback`, `sales`, `hello`, `team`, `hi`. Match is against the local part (before `@`), lowercase, exact or with separator (`-`, `_`, `.`, `+`).
   - **Domain-level block** (confidence 0.92): known bulk-mail domains (same list used by `ContactClassifier`'s domain rules). Signal: `domain-bulk`.
   - **Public provider heuristic** (confidence reduces by 0.10): if the sender is from a public email provider (Gmail, Outlook, Yahoo, etc.) and the name is null or matches the email local part, reduce confidence — more likely a personal contact, less likely a business automation. Signal: `public-provider`.
   - **Reply boost** (confidence 0.85 → `business_contact`): if `is_reply = true` (passed from `ExtractedRow`), classify as `business_contact` at high confidence. Rationale: replies imply a genuine two-way conversation. Signal: `is-reply`.
   - **Default** (no rule fired): `classification = 'business_contact'`, `confidence = 0.6`, `should_create_suggestion = true`. Stage 2 LLM fires if confidence is in the fallback band.

4. **AC4 — Stage 2: LLM fallback.** When Stage 1 confidence is in `[LLM_FALLBACK_BAND.lower, LLM_FALLBACK_BAND.upper]` (same constants as `ContactClassifier`), `llmFallback` is defined, and the per-scan LLM call cap hasn't been reached: call `llmFallback.classify({ email, name, subject })`. Adopt the LLM verdict only if its confidence beats Stage 1. LLM call cap defaults to `GMAIL_LLM_CALL_CAP` (100) if not overridden. Signal added: `llm-fallback`.

5. **AC5 — Subject signal (optional enrichment).** When `subject` is provided:
   - Subject contains `unsubscribe`, `newsletter`, `notification`, `alert`, `confirmation`, `verify`, `receipt`, `invoice` (case-insensitive) → `mailing_list` / `automated_service` at confidence 0.80. Signal: `subject-keyword:<matched_word>`.
   - Subject starts with `RE:` or `FW:` (case-insensitive) → add `reply-subject` signal, boost `business_contact` confidence by +0.10 (capped at 1.0).

6. **AC6 — `classifyBatch(inputs: OutlookSenderInput[]): Promise<ClassificationResult[]>`.** Processes inputs sequentially (not in parallel — LLM fallback is serial by design). Returns results in the same order as inputs. Identical to `ContactClassifier`'s batch approach.

7. **AC7 — No modification to `ContactClassifier`.** `OutlookEmailClassifier` is a new class that internally calls `ContactClassifier` utility methods where reusable (e.g., `isPublicEmailProvider`, the prefix-check helpers). It does NOT inherit from `ContactClassifier` (different input contract). Import only pure helper functions — no side effects, no shared state.

8. **AC8 — Unit tests with >90% branch coverage.**
   - Test each prefix pattern (noreply@, notifications@, etc.) → `mailing_list`.
   - Test domain block → `mailing_list`.
   - Test `is_reply = true` → `business_contact` high confidence.
   - Test subject keywords → correct classification.
   - Test LLM fallback fires when confidence in band (mock `GmailScanLlmFallback`).
   - Test LLM fallback does NOT fire when confidence outside band.
   - Test LLM call cap respected.
   - Test `classifyBatch` returns results in input order.

9. **AC9 — Type exports.** `OutlookSenderInput` and the classifier class are exported from `src/services/kg/integrations/OutlookEmailClassifier.ts`. No barrel re-export required yet (Story 46.5 imports directly).

## Tasks / Subtasks

- [ ] **Task 1 — OutlookEmailClassifier** (AC: 1, 2, 3, 4, 5, 6, 7)
  - [ ] 1.1 Create `src/services/kg/integrations/OutlookEmailClassifier.ts`
  - [ ] 1.2 Implement Stage 1 prefix block list (reuse `ContactClassifier` prefix helpers or inline)
  - [ ] 1.3 Implement Stage 1 domain block + public provider heuristic
  - [ ] 1.4 Implement `is_reply` boost
  - [ ] 1.5 Implement Stage 1 default branch
  - [ ] 1.6 Implement Stage 2 LLM fallback wiring (same band constants as `ContactClassifier`)
  - [ ] 1.7 Implement `subject` enrichment signals
  - [ ] 1.8 Implement `classifyBatch`

- [ ] **Task 2 — Unit tests** (AC: 8)
  - [ ] 2.1 Create `tests/unit/services/kg/integrations/outlookEmailClassifier.test.ts`
  - [ ] 2.2 Implement all branch-coverage test cases
  - [ ] 2.3 Verify coverage with `npx vitest --coverage` for this file

## Dev Notes

**Why not reuse `ContactClassifier` directly?** `ContactClassifier.classify()` accepts `{ email: string; name?: string; headers: Record<string, string> }`. The Outlook path has no headers. Rather than making `headers` optional and risking regressions in the Gmail path, a new class with a clean contract is safer. The underlying pure functions (prefix matching, domain check) are shared.

**LLM fallback cost:** The LLM fallback (Gemma 3 1B via `GmailScanLlmFallback`) is capped at 100 calls per scan. A typical inbox of 200 unique senders in 7 days would have ~10-20% ambiguous cases (email patterns that don't clearly indicate noise or human) — well within the cap.

**Subject availability:** Story 46.3's DOM extractor should attempt to capture the subject preview from the message row (Outlook Web shows a preview snippet). If the selector for subject fails, `subject` will be `null` and the classifier falls back to email-only signals. This is acceptable — the subject enrichment is bonus precision, not required.

**`is_reply` from sent folder:** When the scan orchestrator processes the sent items folder (Story 46.5), all rows from that folder should have `is_reply = true` since the user sent them (implies a real relationship). Story 46.5 sets this flag when constructing `OutlookSenderInput` from `ExtractedRow` with `folder = 'sent'`.
