---
epicNumber: 46
title: 'Email Metadata Tag-Based Linking (Subject + To + CC)'
status: 'draft'
dependencies: []
relatedEpics:
  - 5 # Gmail Integration (raw email metadata source)
  - 11 # Relationship Intelligence (analogous "infer from email" AI-suggestion pattern, Story 11.5)
  - 15 # Activity Center (unified review/approval surface)
  - 16 # UX Graph Experience (Tag entities + tagged_with edges already modeled)
  - 34 # Plugin Core & Gmail Plugin (this workflow lives inside the Gmail plugin boundary)
  - 37 # Outlook 365 Plugin (workflow must be plugin-agnostic so Outlook can reuse it)
sourceFile: 'authored 2026-06-02 from user request — "scan email subject and to, cc list in order to draw some links thanks to tags"'
authoredAt: '2026-06-02'
---

## Epic 46: Email Metadata Tag-Based Linking (Subject + To + CC)

A new dedicated AI-suggestion workflow that scans **email subject lines** and the **To / CC recipient lists** of synced messages, matches them against the user's existing `Tag` entities, and proposes two kinds of graph edges for explicit user review:

1. **`tagged_with` edges** from each email participant (sender + To + CC contacts) to the inferred `Tag` entity — when the subject line contains a known tag name or a learned subject-pattern alias.
2. **Implicit contact-to-contact links via shared tags** — when two or more contacts are repeatedly co-addressed on emails whose subject maps to the same tag, the workflow proposes the shared tag as an anchor for a discovered relationship (e.g., "Alice, Bob, and Carol appear together on 7 messages tagged `project-falcon`").

The workflow mirrors the existing **AI Suggestion** pattern (Epic 11.5 "Infer Companies from Email Content", Epic 5.4 "Review Gmail Suggestions"): all inferences land in the `ai_suggestions` table as `suggestion_type='relationship'` with a typed `payload.kind='tag_link'` discriminator and surface in the Suggestions Inbox for explicit approve / dismiss / defer. Nothing is applied to the Knowledge Graph without user confirmation.

**FRs covered:** FR25, FR28, FR29, FR34, FR38, FR48, plus this epic introduces **FR79, FR80, FR81, FR82** (defined in §"New Functional Requirements" below)
**NFRs:** NFR-EM1 (privacy: header-only scan — no email body access), NFR-EM2 (precision-first: default confidence floor ≥ 0.7), NFR-EM3 (on-device — no network calls beyond the existing Gmail/Outlook OAuth fetch), NFR-EM4 (a11y: suggestion cards keyboard-navigable, focus order matches DOM order), NFR-EM5 (i18n via `useTranslation()`), NFR-EM6 (snake_case backend / camelCase frontend), NFR-EM7 (plugin-agnostic: the workflow service depends on the connector plugin contract, not Gmail-specific types)
**Hard dependencies:** Epic 5 Story 5.2 (Gmail header scan pipeline must already be emitting `from`, `to`, `cc`, `subject` to a normalized envelope) **and** Epic 16 Story 16.1 (`Tag` entities + `tagged_with` relation must exist)
**Related but NOT prerequisites:** Epic 11.5 (analogous pattern, not a code dependency); Epic 37 (Outlook 365 — adopts this workflow without modification when delivered)

### Design Principles

1. **Header-only scan, forever.** The workflow reads `subject`, `from`, `to`, `cc` only. It MUST NOT open email bodies, attachments, or thread snippets — those would require a fresh user consent step and are explicitly out of scope for Epic 46. This is enforced by the connector-plugin contract: the workflow receives a `EmailHeaderEnvelope` value object, never a `RawEmail`.
2. **Tags must already exist OR be promoted from a strong signal.** By default the workflow only matches **existing user-created `Tag` entities** in the graph. Promoting a brand-new tag from a subject pattern requires a higher confidence floor (≥ 0.85) AND a minimum co-occurrence count (≥ 3 messages with the same recipient cluster).
3. **Precision over recall.** Suggestions are throttled, deduplicated, and filtered by a configurable confidence floor (default 0.7). The user can always lower the floor explicitly, but the workflow defaults to high precision to avoid Suggestions-Inbox fatigue.
4. **Confirmation always.** No `tagged_with` relation and no contact-to-contact link is written without explicit user approval through the Suggestions Inbox. Even bulk approve requires the inbox flow — there is no auto-apply mode in Epic 46 (a future epic may add trusted-tag auto-apply, gated by Epic 21.7 patterns).
5. **Provenance is durable.** Every approved tag-link suggestion writes an observation onto the resulting `tagged_with` relation (`source: 'email_metadata_v1'`, `source_message_ids: [...]`, `subject_excerpt: '...'`) so users can later see _why_ the link exists and Epic 40 (Universal Audit Log) can render the trail.
6. **Plugin-agnostic.** The workflow service consumes a `EmailHeaderEnvelope` published by any connector plugin that implements `IConnectorPlugin.emitHeaders()`. Gmail (Epic 34) is the first emitter; Outlook 365 (Epic 37) and any future mail connector reuse the workflow without changes.

---

### New Functional Requirements

This epic introduces four new FRs (`FR79`–`FR82`) since none of the existing FRs (FR1–FR78) cover subject+recipient tag inference or co-occurrence linking via tags:

- **FR79**: The system can scan email subject lines and recipient lists (To/CC) from connected email integrations and suggest `tagged_with` relations between email participants and existing `Tag` entities whose names appear in the subject (case-insensitive, word-boundary match).
- **FR80**: The system can detect co-occurrence patterns where multiple contacts are repeatedly co-addressed on emails mapped to the same tag, and suggest a tag-anchored contact-to-contact relationship summary (not a direct contact↔contact edge — the shared tag is the anchor).
- **FR81**: Users can configure which tags are eligible for email-metadata inference via a per-tag boolean (`tag.inferFromEmail`, default `true`) and a global denylist of subject patterns (regex) to ignore (e.g., `^(re:|fwd:)`, automated-system patterns).
- **FR82**: Users can review, approve, dismiss, defer, and undo email-metadata-driven tag suggestions through the existing AI Suggestions Inbox, with provenance (source message IDs, subject excerpts) preserved on the resulting graph edges.

---

### Story 46.1: Email Header Envelope Contract & Connector Emission

As a PersonalFLOW user with Gmail connected,
I want the Gmail plugin to publish a normalized header envelope for each synced message,
So that the email-metadata tag workflow can scan headers without depending on Gmail-specific code.

**FRs covered:** FR25, FR28, FR29 (extends), plus enables FR79
**Depends on:** Epic 5 Story 5.2 (Gmail header sync already running), Epic 34 (Plugin core + Gmail plugin extraction)

**Acceptance Criteria:**

**Given** the Gmail plugin syncs a batch of email headers
**When** each header is processed
**Then** the plugin emits an `EmailHeaderEnvelope` value object via `IConnectorPlugin.emitHeaders()` with fields `{ messageId, internalDate, subject, fromEmail, toEmails: string[], ccEmails: string[], sourcePlugin: 'gmail' }`
**And** `EmailHeaderEnvelope` is a typed re-export from `src/plugins/core/types.ts`, NOT a Gmail-specific type
**And** the envelope contains ONLY header fields — no body, no snippet, no attachment metadata (NFR-EM1)

**Given** a synced email lacks a subject, has empty To, or has only BCC recipients
**When** the envelope is emitted
**Then** `subject` is the empty string (never null), `toEmails` / `ccEmails` are empty arrays (never null), and the workflow consumer treats empty as "skip — no signal"

**Given** a synced email has BCC recipients
**When** the envelope is emitted
**Then** BCC addresses are deliberately excluded from `toEmails` / `ccEmails` (privacy: BCC implies the sender intentionally hid co-recipients; surfacing them in suggestions would leak that intent)

**Given** the Gmail plugin is disconnected or disabled
**When** the workflow polls for new envelopes
**Then** the poll returns `[]` and no error is raised — the workflow no-ops gracefully

**Given** a future connector (Outlook 365, Epic 37) implements `IConnectorPlugin.emitHeaders()`
**When** envelopes arrive at the workflow consumer
**Then** the workflow processes them identically with `sourcePlugin: 'outlook'` — no code changes in the workflow service itself (NFR-EM7)

**Implementation Notes:**

- Add `EmailHeaderEnvelope` to `src/plugins/core/types.ts` next to existing connector types.
- Extend `IConnectorPlugin` with optional `emitHeaders(): AsyncIterable<EmailHeaderEnvelope>` — optional so non-mail plugins (LinkedIn, Apple Contacts) need no changes.
- Gmail plugin maps existing internal header records to `EmailHeaderEnvelope`. No new Gmail API calls — this is a pure transformation of already-fetched data.

---

### Story 46.2: Subject-to-Tag Matcher (Existing Tags Only)

As a PersonalFLOW user with several `Tag` entities already in my graph,
I want the workflow to recognize when an email subject contains the name of one of my tags,
So that the system can propose linking the email's participants to that tag.

**FRs covered:** FR79
**Depends on:** Story 46.1 (envelope contract), Epic 16 Story 16.1 (`Tag` entities + `tagged_with` exist)

**Acceptance Criteria:**

**Given** I have a `Tag` entity named "Project Falcon"
**When** an email arrives with subject `"Re: Project Falcon — Q3 planning"`
**Then** the matcher returns a hit with `{ tagId, tagName: 'Project Falcon', confidence: ≥ 0.7, matchKind: 'subject_exact' }`
**And** matching is case-insensitive
**And** matching uses word-boundary regex so `"Falcon"` does NOT match a subject like `"falconry tips"` unless the tag is `"Falconry"`

**Given** an email subject contains TWO tag names (`"Project Falcon + Q3 roadmap planning"` where both `Project Falcon` and `Q3 roadmap` are existing tags)
**When** the matcher runs
**Then** it returns ONE hit per matched tag (two hits total)
**And** confidence is computed independently per hit

**Given** the subject denylist contains `^(re:|fwd:)\s+`
**When** an email subject is `"Re: Internal — no tags here"`
**Then** the matcher strips the `"Re: "` prefix BEFORE matching, so a tag hit later in the subject is still found
**And** subjects matching a full-denylist pattern (e.g., `^automated\s+notification:`) are skipped entirely with no matcher call

**Given** an email subject contains a multi-word tag name with non-ASCII characters (`"München-Meetup"` matched against tag `"München Meetup"`)
**When** the matcher runs
**Then** Unicode normalization (NFKC) and whitespace tolerance (`\s+` between words) are applied
**And** confidence is reduced by 0.05 when normalization was required (signal: weaker textual match)

**Given** a tag has `inferFromEmail: false` (FR81)
**When** the matcher iterates tags
**Then** that tag is skipped — no hit is returned regardless of subject content

**Given** the matcher is benchmarked against the user's tag list
**When** the user has up to 500 tags
**Then** matching a single subject completes in ≤ 5 ms p95 on the dev-machine baseline (precompiled regex set, NFR-EM3)

**Implementation Notes:**

- New service: `src/services/kg/workflows/EmailMetadataTagWorkflow.ts`, owning a `SubjectTagMatcher` helper.
- Tag regexes are precompiled once per workflow run (the tag list rarely changes mid-batch).
- All matching is deterministic and on-device — no LLM call in 46.2 (LLM is reserved for Story 46.5 promotion of new tags).

---

### Story 46.3: Suggest `tagged_with` Edges for Email Participants

As a PersonalFLOW user,
I want the workflow to suggest linking each email participant to the tag inferred from the subject,
So that I can confirm in one click that, e.g., Alice, Bob, and Carol are all part of "Project Falcon".

**FRs covered:** FR79, FR34
**Depends on:** Story 46.2 (matcher), `AISuggestion` repository (existing)

**Acceptance Criteria:**

**Given** the matcher returns a hit on tag `T` for an envelope with sender `alice@acme.com` and `toEmails: [bob@acme.com]`, `ccEmails: [carol@acme.com]`
**When** participants are resolved against the Knowledge Graph
**Then** each participant whose email address matches an existing Contact entity contributes a `tagged_with` suggestion candidate `{ fromContactId, toTagId: T.id, confidence: matchConfidence }`
**And** participants with NO matching Contact entity are skipped in Epic 46 (creating new contacts is Epic 5's job, not this epic's)

**Given** a participant Contact already has an ACTIVE `tagged_with` relation to tag `T`
**When** the candidate is generated
**Then** the candidate is dropped — no duplicate suggestion is created

**Given** a suggestion already exists in the `ai_suggestions` table with `status='pending'` for the same `(contactId, tagId)` pair
**When** another envelope produces the same candidate
**Then** the existing suggestion's `payload.evidence` is appended with the new `messageId` and `subject_excerpt`
**And** the suggestion's `confidence` is recomputed as `max(existing, new)` (NOT averaged — we want the best signal to surface)
**And** `updated_at` is bumped

**Given** suggestions are persisted
**When** the row is written to `ai_suggestions`
**Then** `suggestion_type='relationship'` and `payload` is `{ kind: 'tag_link', contactId, tagId, evidence: [{ messageId, subjectExcerpt, sourcePlugin, internalDate }] }`
**And** `source_context='email_metadata_v1'` (used by the inbox filter in Story 46.6)
**And** `confidence` is stored as the numeric matcher confidence (Story 46.2)

**Given** the daily envelope batch produces more than 50 new suggestions
**When** the workflow finishes the batch
**Then** suggestions are persisted but capped at the configured `maxSuggestionsPerBatch` (default 50) — overflow envelopes are queued for the next run, not silently dropped

**Given** the workflow runs end-to-end on 1000 envelopes with 200 tags
**When** measured on the dev-machine baseline
**Then** total wall time is ≤ 30 seconds p95 (NFR-EM3)

**Implementation Notes:**

- All writes go through `AISuggestionRepository.create()` — do not bypass the existing CRUD repo.
- Wrap the entire batch in a single SQLite transaction; partial failure rolls back the batch (the next run will retry).
- Emit `kg:change` after batch commit so the renderer's Suggestions Inbox refreshes live (per the `kg:change` discipline in MEMORY.md).

---

### Story 46.4: Co-Occurrence Anchor — Group Suggestions via Shared Tags

As a PersonalFLOW user,
I want the workflow to recognize when a group of contacts repeatedly appears together on emails tagged with the same anchor,
So that I see one consolidated "this cluster shares tag X" suggestion instead of N individual edges.

**FRs covered:** FR80
**Depends on:** Story 46.3 (per-participant suggestions already accumulating evidence)

**Acceptance Criteria:**

**Given** three or more contacts (sender + recipients combined) appear together on ≥ 3 distinct emails tagged with the same `T`
**When** the workflow processes the batch
**Then** ONE additional suggestion is created with `payload.kind='tag_link_cluster'`, listing all participant contactIds, the anchor tagId, and the evidence message IDs
**And** the per-participant suggestions from Story 46.3 are still created — the cluster suggestion is additive, not a replacement

**Given** a cluster suggestion exists
**When** the user approves it in the inbox
**Then** the approval creates `tagged_with` relations for every participant in one transaction
**And** approving the cluster automatically resolves (status `approved`) the individual per-participant suggestions covered by it — no duplicate inbox work

**Given** the cluster suggestion's participants change across batches (e.g., a new person joins the thread)
**When** the workflow re-runs
**Then** the existing cluster suggestion's payload is updated, not duplicated — keyed by `(tagId, sortedContactIdsHash)`

**Given** a cluster has only 2 contacts
**When** the workflow runs
**Then** NO cluster suggestion is created (threshold is `≥ 3`) — the per-participant suggestions from 46.3 are sufficient signal

**Given** the user dismisses a cluster suggestion
**When** the dismissal is recorded
**Then** the per-participant suggestions are NOT auto-dismissed — the user may still want to tag individual contacts
**And** the dismissal records `(tagId, sortedContactIdsHash)` in a "dismissed clusters" memo so subsequent batches do not re-propose the same cluster for 30 days (configurable)

**Implementation Notes:**

- Cluster detection is a post-pass over the in-memory accumulated evidence map keyed by `tagId → contactId → messageIds`.
- The dismissed-clusters memo lives in `ai_suggestion_audit` with `action='dismissed'` plus a `payload_hash` column to enable the 30-day suppression check without re-querying full payloads.

---

### Story 46.5: New-Tag Promotion from Subject Patterns (Higher Bar)

As a PersonalFLOW user,
I want the workflow to occasionally propose a brand-new `Tag` entity when a recurring subject pattern doesn't match any of my existing tags,
So that the system can surface emergent themes I haven't yet labeled — without flooding me with noise.

**FRs covered:** FR79 (extends), FR81
**Depends on:** Story 46.3 (existing-tag suggestion path is working)

**Acceptance Criteria:**

**Given** a recurring N-gram (2- to 4-word phrase) appears in ≥ 5 subjects with ≥ 3 distinct recipient clusters within the last 90 days
**When** the workflow runs the promotion pass
**Then** a NEW-tag suggestion is created with `payload.kind='tag_link_new_tag'`, proposed tag name (the cleaned N-gram), and the same `payload.evidence` shape as Story 46.3
**And** the confidence floor for promotion is ≥ 0.85 (higher than the 0.7 default for existing-tag matches)
**And** the proposed tag name is title-cased and stripped of common email noise tokens (`re:`, `fwd:`, `[external]`, etc.)

**Given** the user approves a new-tag suggestion
**When** the approval is processed
**Then** a new `Tag` entity is created with the proposed name and `inferFromEmail: true`
**And** the associated `tagged_with` relations are created in the same transaction
**And** a single `kg:change` broadcast covers both writes (one cache invalidation, not two)

**Given** the user dismisses a new-tag suggestion
**When** the dismissal is recorded
**Then** the proposed name is added to a per-user "rejected tag names" memo so the same name is not re-proposed for 90 days
**And** other unrelated N-grams from the same envelopes are still eligible

**Given** the proposed name collides (case-insensitive, after normalization) with an existing tag that has `inferFromEmail: false`
**When** the promotion pass evaluates the candidate
**Then** the candidate is dropped silently — the user has already opted that tag out of email inference

**Given** Epic 23 (Upgrade Local LLM Gemma) is deployed
**When** N-gram extraction runs
**Then** the LLM is OPTIONALLY consulted to clean the proposed tag name (capitalization, removal of generic words) — but the underlying detection (recurrence count + recipient diversity) is deterministic and does NOT depend on the LLM
**And** if the LLM is unavailable, the deterministic name is used as-is (graceful degradation per NFR-EM3 + AIProviderManager fallback discipline)

**Implementation Notes:**

- N-gram extraction is a simple sliding window over subject tokens after stop-word removal and denylist application.
- Recipient-cluster diversity = count of distinct sorted-tuples of participant contactIds across the matching messages — same cluster repeated 5 times is NOT diverse enough.
- The 0.85 floor and the ≥ 5 / ≥ 3 thresholds are exposed via settings (Story 46.7).

---

### Story 46.6: Review in the Suggestions Inbox (with Dedicated Filter)

As a PersonalFLOW user,
I want email-metadata tag suggestions to appear in the existing Suggestions Inbox with a dedicated filter and clear provenance,
So that I can triage them in the same flow I already use for Gmail company suggestions and duplicates.

**FRs covered:** FR82, FR34
**Depends on:** Story 46.3 + 46.4 + 46.5 (suggestions exist in `ai_suggestions`)

**Acceptance Criteria:**

**Given** I open the Suggestions Inbox
**When** the inbox renders
**Then** a new filter chip "Email tags" is available alongside existing chips (Duplicates, Gmail contacts, etc.)
**And** the chip count reflects only `source_context='email_metadata_v1'` pending suggestions
**And** filtering by the chip shows only those suggestions, grouped by `payload.kind` (`tag_link`, `tag_link_cluster`, `tag_link_new_tag`)

**Given** I view a `tag_link` suggestion card
**When** the card renders
**Then** I see: contact avatar + name, "→", tag chip in the tag's color, confidence percentage, and a collapsible "Evidence" section listing source subject excerpts and message dates (NOT message bodies, NOT full subjects of more than 80 chars — truncate with ellipsis)
**And** the card uses `useTranslation()` for every string (NFR-EM5)
**And** the card is keyboard-navigable, with Tab landing on Approve / Dismiss / Defer in DOM order (NFR-EM4)

**Given** I view a `tag_link_cluster` suggestion card
**When** the card renders
**Then** I see all participating contact avatars in a compact stack with overflow indicator (`+3 more`), the anchor tag, the count of supporting messages, and the same Approve / Dismiss / Defer actions
**And** an "Expand" affordance reveals the full participant list and per-message evidence

**Given** I click Approve on a `tag_link` or `tag_link_cluster` suggestion
**When** the write completes
**Then** the resulting `tagged_with` relation(s) carry an observation `source='email_metadata_v1'`, `source_message_ids=[...]`, `approved_at`, `approved_by` (per Epic 40 universal-audit-log convention)
**And** the suggestion's `status` becomes `approved` and `reviewed_at`/`reviewed_by` are set (existing `AISuggestionRepository` path)
**And** `kg:change` is broadcast so all live views refresh

**Given** I dismiss a suggestion
**When** the dismissal is recorded
**Then** the `(contactId, tagId)` pair (or cluster hash) is suppressed from re-suggestion for the configured cooldown (default 60 days for individual, 30 days for clusters, 90 days for rejected tag names — per Stories 46.3/46.4/46.5)

**Given** I defer a suggestion
**When** the defer is recorded
**Then** the suggestion stays in the inbox but is filtered out of the "Pending" view, available under a "Deferred" sub-filter
**And** deferring does NOT extend any cooldown

**Given** I bulk-select multiple suggestions and approve them
**When** the batch approval runs
**Then** each approval is wrapped in its own try/catch — a failure on one suggestion does NOT abort the batch (per Epic 5.4 batch-approve pattern)
**And** a summary toast reports `{ approved: N, failed: M }`

---

### Story 46.7: Per-Tag Opt-Out, Denylist, and Confidence Floor Settings

As a PersonalFLOW user,
I want to control which tags participate in email-metadata inference, ignore specific subject patterns, and tune the confidence floor,
So that I can keep precision high for my taste.

**FRs covered:** FR81
**Depends on:** Story 46.2 / 46.3 (matcher reads these settings)

**Acceptance Criteria:**

**Given** I open a `Tag` entity's edit view
**When** the form renders
**Then** a new toggle "Infer from email metadata" (i18n key `tag.inferFromEmail.label`) is present, defaulting to `true`
**And** toggling it OFF takes effect immediately — the next workflow run skips that tag (Story 46.2 AC)
**And** existing pending suggestions for that tag remain in the inbox until the user explicitly clears them (no surprise auto-deletion)

**Given** I open the Settings → Email Tag Workflow panel
**When** the panel renders
**Then** I see: a textarea for "Subject patterns to ignore" (one regex per line, with live validation), a numeric input for "Confidence floor" (0.50–0.95, default 0.70), a numeric input for "Max suggestions per batch" (10–500, default 50), and a button "Reset to defaults"
**And** invalid regex entries are flagged inline; saving is blocked until all entries are valid

**Given** I save denylist changes
**When** the next workflow run starts
**Then** the new denylist is applied — no app restart required
**And** changes persist via the existing `SettingsService` snake_case→camelCase pattern

**Given** I lower the confidence floor below 0.50
**When** I attempt to save
**Then** a warning explains the precision trade-off but the save proceeds — this is a power-user setting
**And** raising it above 0.95 is similarly allowed but warned

**Given** Epic 21 (Introductions & Permissions) is delivered
**When** the user is a recipient of an introduction email
**Then** the introduction's subject is NOT scanned for tags — introductions follow their own consent path (forward-compatibility note, no code in Epic 46)

---

### Story 46.8: Undo, Observation Provenance, and Audit Trail

As a PersonalFLOW user,
I want to undo an approved email-metadata tag suggestion within a short window AND see the full provenance of any tagged_with edge that came from this workflow,
So that I can recover from mis-approvals and trust the system over time.

**FRs covered:** FR38, FR82
**Depends on:** Story 46.6 (approval writes observations), Epic 40 (Universal Audit Log)

**Acceptance Criteria:**

**Given** I just approved a `tag_link` or `tag_link_cluster` suggestion (within the last 30 seconds)
**When** an "Undo" toast appears
**Then** clicking Undo reverses the write — `tagged_with` relations are soft-deleted (`is_current=0`, `valid_to=now`) and the `AISuggestion` status reverts from `approved` to `pending`
**And** the undo is atomic: either all relations from the cluster approval revert or none do
**And** after 30 seconds the toast auto-dismisses and the relation can still be ended manually, but no fast-undo is offered

**Given** I view any `tagged_with` relation in the contact's network panel
**When** the relation has `source='email_metadata_v1'`
**Then** the panel shows a small "From email" badge and clicking it opens a popover with: source plugin, count of supporting messages, the truncated subject excerpts, and approval timestamp + approver
**And** the popover surface is purely read-only — no message bodies, no full thread

**Given** I open the Audit Log (Epic 40)
**When** I filter by source `email_metadata_v1`
**Then** I see every approval, dismissal, deferment, and undo from this workflow, ordered by time, with the same field shape as other AI-suggestion audit entries
**And** the existing `AISuggestionAuditRepository` is reused — no new audit table

**Given** I export my graph (Epic 6 / vCard / CSV)
**When** tag relations are serialized
**Then** the `source='email_metadata_v1'` provenance is included as an observation note alongside the relation — exports are self-describing

**Implementation Notes:**

- The 30s undo window uses the existing soft-delete + `valid_to` mechanism, NOT a special "shadow" table.
- The Undo IPC handler must be idempotent — re-clicking Undo within the window is a no-op, not an error.

---

### FR Coverage Map (Epic 46)

| FR (existing or new)                                                    | Covered by Story       |
| ----------------------------------------------------------------------- | ---------------------- |
| FR25 (Gmail discovery) — extends to header envelope contract            | 46.1                   |
| FR28 (refresh Gmail import) — extends to header envelope re-emission    | 46.1                   |
| FR29 (entity extraction from email metadata) — extends to tag inference | 46.2, 46.5             |
| FR34 (AI suggestions require explicit confirmation)                     | 46.3, 46.4, 46.5, 46.6 |
| FR38 (audit log of data flow events)                                    | 46.6, 46.8             |
| FR48 (proactive AI relationship suggestions)                            | 46.3, 46.4             |
| **FR79** (NEW — subject + recipient tag inference)                      | 46.2, 46.3             |
| **FR80** (NEW — co-occurrence tag-anchored clusters)                    | 46.4                   |
| **FR81** (NEW — per-tag opt-out + denylist + confidence floor)          | 46.7                   |
| **FR82** (NEW — review, approve, dismiss, undo through inbox)           | 46.6, 46.8             |

---

### NFR Coverage (Epic 46)

| NFR     | Statement                                                                         | Covered by                                              |
| ------- | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| NFR-EM1 | Header-only scan, no body/snippet/attachment access                               | 46.1 envelope contract; enforced at the plugin boundary |
| NFR-EM2 | Default precision floor ≥ 0.7 (existing tags); ≥ 0.85 (new-tag promotion)         | 46.2, 46.5, 46.7                                        |
| NFR-EM3 | On-device, no network beyond existing OAuth fetch; LLM call optional in 46.5 only | 46.2, 46.3, 46.5                                        |
| NFR-EM4 | Keyboard navigation + DOM-order focus on suggestion cards                         | 46.6                                                    |
| NFR-EM5 | i18n via `useTranslation()` for every user-facing string                          | 46.6, 46.7                                              |
| NFR-EM6 | snake_case backend / camelCase frontend at the IPC boundary                       | all stories                                             |
| NFR-EM7 | Plugin-agnostic workflow service (consumes envelope, not Gmail types)             | 46.1, 46.3                                              |

---

### Out of Scope (deferred to follow-on epics)

- **Body-level scanning.** Reading email bodies for richer tag inference is explicitly out of scope. A future epic would require a fresh consent UI and likely a settings panel for content-storage policy.
- **Auto-apply for trusted tags.** Skipping the inbox for high-confidence tags is deferred; will reuse Epic 21.7 ("Auto-Accept From Trusted Contacts") patterns when delivered.
- **Cross-thread reasoning.** Inferring tags from the _reply chain_ (subject changes mid-thread) is out of scope — each envelope is processed independently in Epic 46.
- **Calendar event scanning.** The same header-envelope pattern could later apply to calendar event titles + attendee lists; explicitly NOT in this epic.

---

### Open Architectural Questions (for `/bmad-architect` review before story slicing)

1. **Suggestion-type enum vs. payload discriminator** — the epic assumes `suggestion_type='relationship'` with `payload.kind='tag_link'`. Confirm with the AI-suggestion repo owner that this is preferred over extending the `suggestion_type` enum with `'tag_link'`. Trade-off: enum extension = DB migration; discriminator = lighter but adds a runtime branch in every relationship-suggestion consumer.
2. **`tagged_with` direction convention** — verify that `from=Contact, to=Tag` is canonical (Epic 16 Story 16.1 implies it). If the graph viewer expects the opposite for any layout, document the convention here.
3. **N-gram extraction location (Story 46.5)** — should N-gram tokenization happen in the workflow service or in a shared text-utility module? If the latter, identify the existing module (likely `src/services/kg/utils/`).
4. **Cluster-hash collision handling (Story 46.4)** — confirm the sorted-contactIds hash is stable across reorderings and immune to UUID format drift.
