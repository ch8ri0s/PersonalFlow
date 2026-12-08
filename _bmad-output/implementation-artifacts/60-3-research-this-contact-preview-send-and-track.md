# Story 60.3: "Research this Contact" — Preview, Send, and Track

Status: backlog

> **Held 2026-12-08: re-plan before use.** Epic 60 is deferred past the Contact-Focused Release (`planning-artifacts/sprint-change-proposal-2026-12-08.md`). Do not start this story from the text below. Corrections verified against code on 2026-12-08:
>
> - AC6 gate (a): replace `ConsentService.hasConsent('parallel')` with `createActivationConsentGate('parallel', …)`.
> - Task 3.1: `AuditEventType` is now at `src/services/kg/privacy/AuditLogService.ts:31-37` (`'import' | 'export' | 'sync' | 'ai_processing' | 'consent_change' | 'data_access'`); there is still no `'external_research'`. Adding it stays correct; re-check against Epic 71's agent audit before building.
> - The write-ahead intent/completion design, the four-field payload chokepoint and the v1 schema stay unchanged.

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user preparing to meet a contact,
I want to commission cited web research on that contact with a full preview of what is sent and what it costs,
so that I get a meeting-ready brief without ever sharing more than I explicitly approved.

**Epic context:** Story 60.3 is where Epic 60 **first transmits contact PII to Parallel.ai**. Everything before it (60.1 connection/consent/egress, 60.2 ledger/cap) exists to make this one send safe. The story delivers: the "Research this contact" action, the exact-payload preview, the single **whitelisting payload-builder chokepoint** (NFR-PE1 — the mechanical enforcement of data minimization), the write-ahead audit, the cap-gated send, the Task-API call against a fixed v1 schema, and Zod validation of the untrusted response. Results become suggestions in Story 60.4; the Activity Center card is Story 60.5 (in-dialog progress is the fallback here).

**Audience:** Backend (payload chokepoint + research service + audit + Task API call) + a contact-detail renderer action and preview dialog.

**Non-negotiable — the payload chokepoint (NFR-PE1):** every byte that leaves the device passes through ONE builder that can emit ONLY four fields — name, company, job title, and (when present) a stored public profile URL. A contract test asserts no key beyond those four can ever appear in a serialized payload. This is enforced mechanically, not by reviewer vigilance: email, phone, notes, observations, relationships, and every other field are structurally excluded because the builder's return type has no slot for them.

## Acceptance Criteria

1. **AC1 — "Research this contact" action (FR-PE6).** **Given** a connected + consented integration and an online device, **when** the user views a contact's detail view, **then** a "Research this contact" action is visible. **And** when disconnected, not consented, or offline, the action is disabled with a stated reason (reuse the 60.1 status + `NetworkStatusService`). Research runs ONLY on this explicit click — never automatically, never in the background.

2. **AC2 — The single whitelisting payload builder (NFR-PE1).** A new `src/plugins/parallel/services/ParallelPayloadBuilder.ts` exposes `buildResearchPayload(contact: ResearchContactInput): ParallelResearchPayload`, where `ParallelResearchPayload` is a closed type with EXACTLY: `name: string`, `company: string`, `title: string`, `publicUrl?: string` (the stored public profile URL when present — the disambiguator). No other field exists on the type. The builder trims/normalizes and omits empty optionals. It is the ONLY code path that produces an outbound research body; `ParallelHttpClient.research` accepts a `ParallelResearchPayload` and nothing else.

3. **AC3 — Contract test forbids any 5th field (NFR-PE1).** A contract test serializes payloads built from contacts carrying email, phone, notes, tags, observations, and relationship data, and asserts the serialized JSON keys are a subset of `{ name, company, title, publicUrl }` — no email/phone/notes/etc. can ever appear. A second assertion: the `ParallelResearchPayload` type has no excess properties (compile-time exact-shape guard, e.g. a `satisfies`/`Exact<>` helper or a key-count runtime assertion).

4. **AC4 — Preview dialog shows the EXACT payload + cost, cancel is zero-network (FR-PE7, UX-PE1).** **Given** the user clicks the action, **when** the preview dialog opens, **then** it renders the exact `ParallelResearchPayload` that will be transmitted (the same object the builder produced — not a hand-rewritten display), the estimated per-request cost (same estimate source the 60.2 ledger uses), and a Cancel affordance. **And** cancelling produces ZERO network traffic and writes nothing (no audit, no ledger row).

5. **AC5 — Write-ahead audit around the send (FR-PE5).** **Given** the user confirms, **when** the request executes, **then** an audit **intent** entry is written BEFORE the network call and a **completion** entry AFTER, each recording the actual transmitted field list. Use `AuditLogService.logEvent('external_research', description, { integration: 'parallel', processed_locally: false, metadata_json })` with `metadata_json` carrying `{ phase: 'intent' | 'completion', entity_id, transmitted_fields: string[], success? }`. (Add `'external_research'` to `AuditEventType` in `src/services/kg/privacy/AuditLogService.ts:20-26` — the single-member + phase design chosen in 60.1 Open Question 2.)

6. **AC6 — Cap + consent + allowlist gate the send (FR-PE17, FR-PE18).** Before any network send the service checks, in order: (a) `ConsentService.hasConsent('parallel')` true; (b) `ParallelCostLedger.recordCostOrBlock(...)` returns `allowed: true` (from 60.2 — atomic cap-check + ledger reserve); (c) `NetworkAllowlistService.verifyRequest(url)` true. If any gate fails, NO network send occurs and the user gets a stated reason (cap reached / consent revoked / offline). The intent audit entry is written only once the send is actually going to proceed (after the gates pass, before `fetch`).

7. **AC7 — Task API call against the fixed v1 schema (FR-PE8, scope guard).** `ParallelHttpClient.research(payload)` submits to the Parallel Task API with a structured output schema fixed to v1: current position, company, public links/profile URLs, and recent notable items (as observations). No open-ended field mapping. Source citations are requested and returned. Rate limits are respected with automatic backoff (NFR-PE5).

8. **AC8 — Untrusted response validated against the closed schema (NFR-PE10, NFR-PE5).** The response is Zod-validated against the closed v1 schema with length caps on every string field. An invalid/oversized response yields a user-readable error and leaves NO partial state (no suggestions, no KG writes — those are 60.4 anyway; here it means no half-written research record). Citation URLs are captured but not yet rendered (60.4 renders them https-only/plain-text). The completion audit entry records `success: false` on validation failure.

9. **AC9 — In-dialog lifecycle states (fallback for 60.5).** **Given** a research task is running, **when** the user keeps the dialog open, **then** task states (queued / running / complete / failed) are shown in-dialog. This in-dialog progress is the guaranteed fallback; the Activity Center card (60.5) is additive. The research result payload is handed off to Story 60.4's ingestion (in this story, expose the validated result via a typed return / event; do not yet create suggestions).

10. **AC10 — i18n + a11y (NFR-PE7).** All strings via `useTranslation()`; the preview dialog has `DialogDescription` (may be `sr-only`), icon-only buttons have `aria-label`, and is keyboard-navigable. The preview must make the "exactly these fields leave your device" message unmissable.

## Tasks / Subtasks

- [ ] **Task 1 — Payload chokepoint** (AC: 2, 3)
  - [ ] 1.1 Create `src/plugins/parallel/services/ParallelPayloadBuilder.ts`: closed `ParallelResearchPayload` type (4 fields) + `buildResearchPayload(contact)`. Trim, lowercase nothing (names/companies are display strings), omit empty `publicUrl`. Source the public profile URL from the contact's stored public URL field (verify field name — LinkedIn/public URL — at impl time; do NOT invent one).
  - [ ] 1.2 Narrow the input type `ResearchContactInput` to only the fields the builder reads, so the builder never even receives email/phone/notes (defence in depth — the caller passes a projection, not the full hydrated contact).
  - [ ] 1.3 Contract test (`tests/unit/plugins/parallel/payload-minimization.test.ts`): build from contacts carrying forbidden fields; assert serialized keys ⊆ `{name,company,title,publicUrl}`; assert exact-shape (no 5th key). This test is the mechanical NFR-PE1 guarantee — pin it.

- [ ] **Task 2 — Research service + gated send** (AC: 5, 6, 7, 8)
  - [ ] 2.1 Create `src/plugins/parallel/services/ParallelResearchService.ts` (plugin-internal; deps: `ParallelHttpClient`, `ParallelPayloadBuilder`, `ParallelCostLedger`, `context.auditLogService`, consent check, `verifyRequest`). Method `research(contact): Promise<ServiceResult<ResearchResult>>`.
  - [ ] 2.2 Gate order (AC6): consent → `recordCostOrBlock` (cap) → allowlist. On any failure return a coded `ServiceResult` error with a user-readable reason; NO audit intent, NO network.
  - [ ] 2.3 Write the write-ahead audit intent entry (AC5) once gates pass, before `fetch`. After the call, write the completion entry (success/failure) with the transmitted field list.
  - [ ] 2.4 `ParallelHttpClient.research(payload)` (extend the 60.1 client): Task API submit with the fixed v1 output schema; request citations; retry with backoff on 429/5xx (NFR-PE5). This is the ONLY file naming Parallel endpoints.
  - [ ] 2.5 Define the closed v1 Zod schema (`ParallelResearchResultSchema`) with length caps on all strings and arrays; validate the response; invalid → error + no partial state; strip anything not in the schema.

- [ ] **Task 3 — Audit event type** (AC: 5)
  - [ ] 3.1 Add `'external_research'` to `AuditEventType` (`src/services/kg/privacy/AuditLogService.ts:20-26`). Verify the audit-log filter UI (`AuditLogView`) tolerates the new type (it renders `metadata_json` generically) and that the DB entity path (`createEntity('AuditLog', …)`) needs no migration (it does not — audit entries are KG entities).

- [ ] **Task 4 — IPC** (AC: 4, 6, 9)
  - [ ] 4.1 Extend `registerParallelHandlers`: `parallel:previewResearch` (`{ entity_id }` → returns the built `ParallelResearchPayload` + estimated cost; NO network, NO audit), `parallel:startResearch` (`{ entity_id }` → runs the gated send, returns the validated result or a coded error), `parallel:getResearchStatus` (`{ task_id }` → in-dialog lifecycle state).
  - [ ] 4.2 Zod schemas `schemas.parallel.*`; snake_case payloads. `previewResearch` must build the payload in main and return it — the renderer never assembles the outbound body.
  - [ ] 4.3 Update IPC contract snapshot + handler count test.

- [ ] **Task 5 — Contact-detail action + preview dialog** (AC: 1, 4, 9, 10)
  - [ ] 5.1 Add the "Research this contact" action to the contact detail view (find the contact-detail action cluster; reuse existing action-button patterns). Disabled state + reason when disconnected/not-consented/offline.
  - [ ] 5.2 Create `src/renderer/src/components/parallel/ResearchPreviewDialog.tsx`: renders the exact payload (from `parallel:previewResearch`), estimated cost, Confirm/Cancel. Cancel closes with zero side effects. On Confirm, call `parallel:startResearch` and show in-dialog queued/running/complete/failed states (AC9), then hand the result to 60.4's inbox (in this story: show a "results ready — review in Suggestions" terminal state; wiring the actual suggestions is 60.4).
  - [ ] 5.3 i18n keys `parallel.research.*` (en.json, fr.json, `tests/setup/i18n-setup.ts`); `DialogDescription`, aria-labels, keyboard nav.

- [ ] **Task 6 — Tests** (AC: 1–10)
  - [ ] 6.1 Payload contract test (Task 1.3) — the pinned NFR-PE1 guarantee.
  - [ ] 6.2 Gated-send unit tests: blocked when consent false / cap reached / allowlist rejects → assert `fetch` spy NEVER called and NO audit intent written. Allowed path → intent-before, completion-after, both with transmitted field list.
  - [ ] 6.3 Response validation tests: valid v1 response passes; oversized/invalid response → error + completion audit `success:false` + no partial state; extra fields stripped.
  - [ ] 6.4 Backoff test: 429 then 200 → one retry, succeeds; repeated 5xx → coded error.
  - [ ] 6.5 Handler tests: `previewResearch` returns built payload + cost and makes NO network call / NO audit; `startResearch` runs the gated path.
  - [ ] 6.6 Component tests: action disabled offline/disconnected; preview shows exact fields; Cancel = zero network; in-dialog state transitions render.

## Dev Notes

### Previous Story Intelligence (Stories 60.1, 60.2)

- **From 60.1:** `ParallelPlugin`, `ParallelConnector`, `ParallelHttpClient` (vendor-isolated, the only file naming Parallel endpoints — extend it here with `research()`), `ParallelApiKeyStore`, `registerParallelHandlers`, the `'parallel'` `ConsentService` member, `api.parallel.ai` in `ALLOWED_DOMAINS`, and the `parallel:` channel prefix all exist. The two-lock egress (consent + allowlist) is wired — 60.3 inserts the cap as the third gate and adds the write-ahead audit.
- **From 60.2:** `ParallelCostLedger.recordCostOrBlock(...)` is the atomic cap-check + reserve. Call it BEFORE the send (gate b). Use the same estimated-cost source it uses so the preview number matches what is charged. `parallel_cost_ledger` and the spend-cap setting exist.
- **Audit plumbing decision (60.1 OQ2):** add a single `'external_research'` `AuditEventType` with `phase: 'intent'|'completion'` in `metadata_json`. Do that here.
- **Payload chokepoint is NEW in this story** and is the epic's headline NFR (NFR-PE1). Everything else is wiring around it.

### Existing infrastructure to REUSE

| Need                                   | Reuse                                                                                                 | Source                                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Vendor-isolated HTTP + `fetch` in main | `ParallelHttpClient` (60.1); pattern                                                                  | `src/plugins/gmail/services/gmailApiClient.ts`                                                               |
| Cap gate (atomic)                      | `ParallelCostLedger.recordCostOrBlock`                                                                | Story 60.2 `src/plugins/parallel/services/ParallelCostLedger.ts`                                             |
| Consent gate                           | `ConsentService.hasConsent('parallel')`                                                               | `src/services/kg/privacy/ConsentService.ts:319`                                                              |
| Egress allowlist                       | `NetworkAllowlistService.verifyRequest(url)`                                                          | `src/services/kg/privacy/NetworkAllowlistService.ts`                                                         |
| Audit append                           | `AuditLogService.logEvent(eventType, description, { integration, processed_locally, metadata_json })` | `src/services/kg/privacy/AuditLogService.ts:88-96`                                                           |
| Untrusted-content handling             | Zod closed schema + length caps + plain-text; sanitize/wrap external content                          | project-context.md "Critical Don't-Miss" (untrusted content = never prompt-instructions); Story 51.5 pattern |
| Online/offline                         | `NetworkStatusService.isOnline()`                                                                     | `src/services/NetworkStatusService.ts`                                                                       |
| Preview/consent dialog patterns        | `AlertDialog`/`Dialog` + `DialogDescription`                                                          | Story 29.4 dialogs; `ResearchPreviewDialog` is new                                                           |

### Architecture decisions

- **Preview renders the builder's output, not a parallel display model.** The dialog must show the literal object that will be sent, obtained from `parallel:previewResearch` (which calls `buildResearchPayload` in main). If the preview showed a hand-written field list, it could drift from what actually ships — the whole point of NFR-PE1 is that preview == payload.
- **Renderer never assembles the outbound body.** The renderer only sends `{ entity_id }`; main builds the payload from the stored contact. This keeps the four-field guarantee entirely in main-process code the contract test covers.
- **Gate order is consent → cap → allowlist → intent-audit → send → completion-audit.** The cap reserve happens before the intent audit so a cap-blocked attempt writes neither audit nor network (it never "intended" to send). Confirm this ordering in review — it is deliberate.
- **Response is untrusted web content.** Validate against the closed schema with length caps; keep it as plain text; never let it be interpreted as instructions. Citation URLs are stored now, rendered (https-only, external browser) in 60.4.
- **No KG writes in this story.** The validated result is returned/handed off; suggestion creation and provenance observations are Story 60.4. "No partial KG state" on failure is therefore trivially satisfied — but the audit completion entry must still fire.

### What this story does NOT do

- No suggestion creation, no `web_research` type, no KG writes, no provenance observations — Story 60.4.
- No Activity Center registration — Story 60.5 (in-dialog progress is the fallback and must fully work here).
- No Monitor watches — Epic 47.

### Project Structure Notes

Files to CREATE:

- `src/plugins/parallel/services/ParallelPayloadBuilder.ts`
- `src/plugins/parallel/services/ParallelResearchService.ts`
- `src/plugins/parallel/services/ParallelResearchResultSchema.ts` (closed v1 Zod schema)
- `src/renderer/src/components/parallel/ResearchPreviewDialog.tsx`
- Tests under `tests/unit/plugins/parallel/**`, `tests/unit/components/parallel/**`

Files to UPDATE:

- `src/plugins/parallel/services/ParallelHttpClient.ts` — add `research(payload)` + Task API + backoff
- `src/plugins/parallel/index.ts` — construct the research service, thread into handlers
- `src/plugins/parallel/handlers/parallelHandlers.ts` — `previewResearch`, `startResearch`, `getResearchStatus`
- `src/services/kg/privacy/AuditLogService.ts` — `'external_research'` event type
- contact detail view — add the action (locate the existing action cluster)
- `src/electron/validation/schemas.ts`, i18n locales, `tests/setup/i18n-setup.ts`
- IPC contract snapshot + handler count test

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-60-parallel-contact-research.md` § "Story 60.3", FR-PE5/6/7/8, NFR-PE1/5/10; "Scope guards" (fixed v1 schema)
- Previous stories: `60-1-connect-parallel-ai-with-explicit-consent.md`, `60-2-cost-ledger-and-monthly-spend-cap.md`
- Vendor client precedent: `src/plugins/gmail/services/gmailApiClient.ts`
- Consent/audit/allowlist: `src/services/kg/privacy/ConsentService.ts`, `AuditLogService.ts`, `NetworkAllowlistService.ts`
- Untrusted-content rule: project-context.md → "Critical Don't-Miss Rules"

## Open Questions for Architect (resolve before merging the story PR)

1. **Public profile URL field.** Which stored contact field is the "public profile URL" disambiguator (LinkedIn URL from Epic 12/44? a generic public URL?). The builder must read a real field — confirm the exact property name and that it is user-curated (not scraped) before including it in the four-field payload.
2. **Parallel Task API shape.** Confirm the Task API request/response envelope, how the structured output schema is passed, whether results are synchronous or require Monitor-style polling for a task id, and the citation format — this shapes `research()` and `getResearchStatus`.
3. **Estimated vs charged cost.** Reconfirm the estimate source shared with 60.2 (constant vs API-returned) so preview cost == reserved cost.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
