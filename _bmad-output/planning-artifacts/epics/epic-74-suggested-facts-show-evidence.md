---
epicNumber: 74
title: 'Every Suggested Fact Shows Its Evidence'
status: 'draft'
program: 'evidence-ledger'
programFile: './program-evidence-ledger.md'
sourceFile: '_bmad-output/planning-artifacts/epics-evidence-ledger.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 74: Every Suggested Fact Shows Its Evidence

Users see what was observed behind every producer-sourced value. A value they entered is never overwritten, a value they dismissed never returns, and disagreeing sources are shown side by side. The ledger advises the survivorship engine; it never writes a displayed value. Ships with no producer change: until Epic 75, producers reach the ledger through the `legacy.confidence` kind.

**Order is load-bearing:** 74.1–74.2 are pure modules; 74.3 creates the table; 74.4 is the write path every later story calls; 74.6 migrates before any UI reads the ledger; 74.7–74.10 are the surfaces.

### Story 74.1: Evidence is scored the same way every time

As a user reviewing suggestions,
I want the strength of a suggestion to come from what was observed, by fixed rules,
So that the same evidence never gets a different verdict on a different day.

**Acceptance Criteria:**

**Given** the evidence vocabulary
**When** it is defined
**Then** it lives in one `as const` module (`evidenceConfig.ts`) carrying a version, and for each kind a weight, a `primary` flag and an i18n label key; it contains the eighteen kinds named in FR-EL2, each tagged `identity` or `field`; floors (0.85 / 0.55 / 0.30), ceiling and contradiction cap (0.45) are in the same module with units and rationale inline (NFR-EL2)

**Given** the initial weights (approved 2026-10-03)
**When** the module is written
**Then** it carries exactly these values, and a snapshot test fails on any change that does not bump the vocabulary version:

| Kind                           | Class    | Weight              | Role                                     |
| ------------------------------ | -------- | ------------------- | ---------------------------------------- |
| `profile.email-match`          | identity | 0.75                | establishes identity alone               |
| `apple.card-field`             | field    | 0.72                | primary when identity passes             |
| `linkedin.own-session-capture` | field    | 0.70                | primary when identity passes             |
| `email.thread-reply`           | identity | 0.65                | establishes identity alone               |
| `dma.snapshot-field`           | field    | 0.65                | primary when identity passes             |
| `email.signature-block`        | field    | 0.60                | primary when identity passes             |
| `csv.import-field`             | field    | 0.58                | never primary                            |
| `linkedin.employer-and-name`   | identity | 0.55                | supports identity                        |
| `agent.user-request`           | field    | 0.50                | never primary                            |
| `agent.host-connector`         | field    | 0.45                | never primary                            |
| `web.cited-claim`              | field    | 0.40                | never primary                            |
| `calendar.meeting-attendance`  | identity | 0.35                | supports identity                        |
| `agent.pasted-content`         | field    | 0.35                | never primary                            |
| `search.cites-profile`         | identity | 0.30                | supports identity                        |
| `handle.name-form`             | identity | 0.15                | supports identity                        |
| `employer-only`                | identity | 0.15                | supports identity                        |
| `legacy.confidence`            | field    | stored number × 0.8 | never primary                            |
| `contradiction`                | field    | none; caps at 0.45  | makes the field's outcome `needs_manual` |

The weights are the ones approved on 2026-10-03; the split adds the Class and Role columns only, and the five worked examples below keep their results.

**And** the ceiling is 0.97, and these worked examples are tests (identity of the capture and the card passing because the user opened the capture from the contact, and the card's source record is aggregated to it): LinkedIn capture alone → 0.70 `PROBABLE`; LinkedIn capture + employer-and-name → 0.865 `VERIFIED`; Apple card alone → 0.72 `PROBABLE`; agent user-request alone → 0.50 `POSSIBLE`; agent user-request + pasted content → 0.675 `PROBABLE`

**Given** a value's field entries and the identity entries of their sources
**When** the scorer runs
**Then** each identity entry counts once per source, the score is `1 − Π(1 − wᵢ)` capped at the ceiling, and the band is `VERIFIED` only when the score is ≥ 0.85 **and** at least one field entry is primary, else `PROBABLE` ≥ 0.55, `POSSIBLE` ≥ 0.30, else none
**And** a table test pins each boundary from both sides, and a ≥ 0.85 score with no primary field entry bands `PROBABLE`

**Given** a field entry of a primary-eligible kind
**When** its source's identity verdict does not pass (no identity entry that establishes identity alone, and the user has not tied the source to the contact)
**Then** the entry is not primary, whatever the producer supplied; the entry type has no `primary` field a producer could set (FR-EL2)

**Given** two entries with the same kind and the same source reference
**When** they are scored
**Then** they count once (FR-EL3)

**Given** a `contradiction` entry in the list
**When** it is scored
**Then** the score is capped at 0.45 and the result carries a `contradiction` flag that survivorship reads (74.8), whatever the other evidence (FR-EL4)

**Given** any scored list
**When** the rationale is requested
**Then** one sentence is assembled from the entries' labels in the order primary → supporting → contradiction, and the rationale of a result with a `contradiction` begins "Held:" (FR-EL5)

**Given** an evidence entry whose `detail` is longer than 240 characters, spans more than one line, or whose kind is not in the vocabulary, or an `agent.*` entry that carries any producer-supplied `detail`
**When** it is validated
**Then** it is rejected with a reason naming the entry (FR-EL27, FR-EL1, FR-EL20)
**And** the entry type has no numeric confidence field, so passing one is a type error

**Given** the scorer module
**When** its imports are inspected by test
**Then** it reaches no database, clock, network or model code (NFR-EL1), and it is on the Stryker allowlist (NFR-EL11)

_Covers: FR-EL1, FR-EL2, FR-EL3, FR-EL4, FR-EL5, FR-EL27; NFR-EL1, NFR-EL2, NFR-EL11 (scorer)._

### Story 74.2: The same value written two ways is recognised as one

As a user,
I want "Acme.com/" and "https://www.acme.com" treated as the same value,
So that I am not asked twice about something I already answered.

**Acceptance Criteria:**

**Given** two text values
**When** they are compared canonically
**Then** they are trimmed, whitespace-collapsed and lower-cased before comparison

**Given** two `http(s)` URLs
**When** they are compared
**Then** scheme, `www.`, trailing slash and query string are ignored, host and path are compared, and `twitter.com` equals `x.com`

**Given** a value that is not a parsable URL but starts with `http`
**When** it is compared
**Then** it falls back to the text rule and never throws

**Given** any value passed through the comparison
**When** it is later stored
**Then** the stored value is byte-identical to what the source supplied; the canonical form is returned separately and never written to a contact field (FR-EL9)

**Given** the comparison module
**When** CI runs
**Then** it is on the Stryker allowlist (NFR-EL11)

_Covers: FR-EL9; NFR-EL11 (canonical comparison)._

### Story 74.3: Every proposed fact is kept in a ledger

As a user,
I want every value a source proposed, and what became of it, kept on record,
So that I can always find out where a value came from and what else was offered.

**Acceptance Criteria:**

**Given** the database
**When** the migration runs
**Then** a `fact_ledger` satellite table exists with entity id, field, value, canonical value, evidence JSON, score, band, status (`ACCEPTED · PROPOSED · DISMISSED · SUPERSEDED`), method, source reference, run or session id, `observed_at`, `decided_by`, `decided_at`, `superseded_at` and a reason column (≤ 120 chars), indexed on (entity, field, status) and (entity, field, canonical value)
**And** the migration is self-contained native ESM, idempotent, and has a working `down()` (AD-1, AD-17)

**Given** an inserted row
**When** anything updates `value`, `evidence`, `score`, `band` or `observed_at`
**Then** a trigger aborts the statement; only status, `decided_by`, `decided_at`, `superseded_at` and reason may change (NFR-EL6, NFR-S9)
**And** a test attempts each forbidden update against a real SQLite database, not a mock

**Given** the ledger repository
**When** a row is inserted
**Then** `method` is required and non-empty (FR-EL21), evidence is validated through 74.1, and the canonical value comes from 74.2

**Given** `evidence` JSON read back from the table
**When** it is malformed
**Then** the read returns a typed error for that row and does not raise mid-query or drop the row silently

**Given** the repository class
**When** `check:repo-coverage` runs
**Then** it passes

_Covers: FR-EL6, FR-EL21; NFR-EL6. Creates only the ledger table._

### Story 74.4: A value I entered is never overwritten by a source

As a user who edits contacts by hand,
I want every source to go through one set of rules before it can influence a field,
So that my own entries stay mine and nothing reaches a record without a reason.

**Acceptance Criteria:**

**Given** a fact proposal
**When** `recordFact` receives it
**Then** it applies these rules in this order, and a table test has one case per row: empty value → not stored; no band → not stored, reason returned; same canonical value already `DISMISSED` → refused; same canonical value already `ACCEPTED` → no-op; field is human-owned (pinned in `contact_field_pins`, or current winner from the `manual` source) → refused; otherwise → `PROPOSED`, refused if the same canonical value is already pending (FR-EL8)
**And** in this epic every band, `VERIFIED` included, is `PROPOSED`: no setting exists yet, which is the AD-10 default (FR34); Epic 76 adds the only automatic acceptance

**Given** the user approves a proposal
**When** the approval commits
**Then** the row becomes `ACCEPTED` with `decided_by = user` and keeps its producer source, so the field does not become human-owned and a later, stronger observation can still be proposed

**Given** an `ACCEPTED` row
**When** `recordFact` or the approval commits
**Then** neither writes `entities.properties` nor `entity_field_provenance`; the ledger only advises (FR-EL7)

**Given** the survivorship engine (Story 52.5)
**When** it projects a contact
**Then** it reads `ACCEPTED` rows as `FieldCandidate`s carrying their band, the `single` strategy orders by pin > `manual` source > band > source priority > `observed_at` recency, an unbanded candidate ranks below `POSSIBLE`, and survivorship remains the only writer of `entity_field_provenance`; the existing 52.5 suite passes unchanged

**Given** the fixture corpus with 74.6's backfill applied
**When** every contact is projected before and after this story
**Then** every displayed value is identical, so introducing the band into the sort key changes nothing a user can see until a new fact is accepted

**Given** an acceptance
**When** it commits
**Then** the contact's denormalised views (`contact_list_cache`, the FTS index) are refreshed from the projected value in the same transaction, and `kg:change` is broadcast (NFR-EL3, AD-16)
**And** a failure injected at each write leaves none of them behind (one `withTransaction` on the single writer)

**Given** a `VERIFIED` acceptance whose primary entry is `linkedin.own-session-capture` or `dma.snapshot-field`
**When** it commits
**Then** `last_verified_at` is written; nothing below `VERIFIED` writes it (Story 55.1 contract)

**Given** any status transition
**When** it commits
**Then** an audit entry names the actor (`user`, `migration`, or the producer method) (NFR-EL10)
**And** log lines carry no full email address from `detail` or the source reference (NFR-EL9)

**Given** `recordFact` and the ledger repository
**When** a plugin needs them
**Then** they are composed at the root and reach plugins through `PluginContext`; a static test finds no construction under `src/plugins/**` and no call from the renderer, the MCP process or the inference process (AD-2, AD-7, AD-8, AD-14)

**Given** a contact with 50 ledger rows per field in a 50k-entity database
**When** `recordFact` runs
**Then** it completes in under 10 ms in the benchmark suite (NFR-EL8); the decision table is on the Stryker allowlist (NFR-EL11)

_Covers: FR-EL7, FR-EL8, FR-EL12, FR34; NFR-EL3, NFR-EL8, NFR-EL9, NFR-EL10, NFR-EL11 (decision table)._

### Story 74.5: A value I dismissed never comes back

As a user,
I want a dismissal to be remembered for that exact value on that exact field,
So that the same wrong suggestion is not offered to me again by another source.

**Acceptance Criteria:**

**Given** a pending proposal of any suggestion type
**When** the user dismisses it from the Inbox
**Then** its ledger row becomes `DISMISSED` with `decided_by = user`, and `SuggestionApprovalServiceFacade` dismiss, bulk dismiss and `archiveStale` all reach the ledger through the same call (FR-EL11)

**Given** a dismiss action
**When** the user adds a reason
**Then** up to 120 characters of free text are stored on the row; the reason is optional and the action completes without it (FR-EL25)

**Given** a dismissed value
**When** any producer proposes the same canonical value for that field again
**Then** `recordFact` refuses it, changes nothing on the record or in the Inbox, and appends a `DISMISSED` row carrying the new evidence with `decided_by = dismissal-memory`, so the re-observation is visible in history without being re-offered

**Given** the existing `job_change_hint_suppressions` table and `SuggestionBlocklistService`
**When** a producer still consults them
**Then** they keep working as compatibility readers and their tests pass unchanged; new dismissals are written to the ledger only

**Given** a user approving one of several pending proposals for a field
**When** the approval commits
**Then** the others become `SUPERSEDED` and none of them appears as the next offer for that field (FR-EL12)

_Covers: FR-EL11, FR-EL12 (approval side), FR-EL25 (capture)._

### Story 74.6: What I already have carries over, and nothing becomes verified by backfill

As an existing user,
I want my current provenance, pending suggestions and past dismissals to move into the ledger,
So that upgrading loses nothing and promotes nothing.

**Acceptance Criteria:**

**Given** existing `entity_field_provenance` rows
**When** the backfill runs
**Then** each becomes an `ACCEPTED` ledger row with one `legacy.confidence` entry whose weight maps from the stored number, method `legacy_backfill_v1`, and no displayed value on any contact changes

**Given** pending `ai_suggestions` rows
**When** the backfill runs
**Then** each becomes a `PROPOSED` row the same way, and the Inbox shows the same set of cards before and after, less the dropped ones below

**Given** a pending suggestion whose mapped score is below the `POSSIBLE` floor (0.30)
**When** the backfill runs
**Then** it is deleted, not archived (ruling 2026-10-03); the backfill refuses to start unless the pre-migration backup has completed, and it writes the dropped count per suggestion type to the audit log with actor `migration`
**And** `down()` restores every other migrated row and documents that dropped suggestions cannot be restored

**Given** `job_change_hint_suppressions` rows and dismissed-email blocklist entries
**When** the backfill runs
**Then** each is copied to a `DISMISSED` row for the matching (entity, field, canonical value) (Assistant PRD FR-25)

**Given** any backfilled row
**When** its band is read
**Then** it is never `VERIFIED` — `legacy.confidence` is not primary — asserted over the whole migrated fixture, including a stored confidence of 1.0

**Given** the backfill has run
**When** it runs again
**Then** no row is added or changed, guarded by a seal and a `NOT EXISTS` check rather than `ON CONFLICT` on nullable keys (FR-EL28, AD-17)

**Given** a provenance row whose stored confidence is null, or a suggestion payload with no single field
**When** it is migrated
**Then** it is carried with the lowest legacy weight, or skipped and counted, and the run reports migrated / skipped counts to the audit log with actor `migration`

**Given** a migrated row
**When** the Inbox or the badge renders it
**Then** its rationale reads "Added before evidence tracking" and it shows no band chip, though it still sorts by its band

_Covers: FR-EL28, Assistant PRD FR-25; NFR-EL10 (migration actor)._

### Story 74.7: See what was observed on every Inbox card

As a user reviewing the Suggestions Inbox,
I want each card to say how strong the suggestion is and what it rests on,
So that I can decide without opening the contact.

**Acceptance Criteria:**

**Given** the Inbox (`pages/Suggestions.tsx`)
**When** a card has a ledger row
**Then** it shows the band as a chip with text label and icon (never colour alone), and the rationale sentence from 74.1 verbatim (FR-EL22, FR69, UX-DR-EL6)

**Given** a band chip
**When** the user hovers, focuses or activates it
**Then** a popover lists each evidence entry as label, detail and source link, ordered primary → supporting → contradiction, reachable and dismissible by keyboard and announced to screen readers; no key, weight or number is shown (UX-DR-EL5, NFR-EL7)

**Given** the "highest confidence first" sort
**When** it is applied
**Then** cards order by band, then score, with a stable tie-break on id

**Given** several cards in one band
**When** the user chooses a batch action within that band
**Then** approve or dismiss applies to exactly the listed cards of that band, each through the ledger, and one failure does not abort the rest (UX-DR-EL1)

**Given** a duplicate-contact suggestion
**When** it renders
**Then** merge, dismiss and defer are unchanged and the card shows its band and rationale (FR5)

**Given** the evidence detail request
**When** the renderer asks for it
**Then** it goes through a factory-registered, Zod-validated `suggestion:*` channel returning `ServiceResult`, snake_case behind the bridge (AD-4, AD-5, AD-6)
**And** every new string is an en/fr i18n key

_Covers: FR-EL22, FR5, FR69; UX-DR-EL1, UX-DR-EL5, UX-DR-EL6; NFR-EL7._

### Story 74.8: Decide between two sources that disagree

As a user,
I want to see both values when two sources disagree about a field,
So that I choose, instead of the app guessing.

**Acceptance Criteria:**

**Given** a single-strategy field with a `PROPOSED` row carrying a `contradiction` whose value differs from the current winner
**When** survivorship projects it
**Then** the outcome is `needs_manual: true` with both values, the displayed value stays the current winner (never blank), and no ledger status called "held" exists: holding is this outcome (FR-EL4)

**Given** a field whose outcome is `needs_manual`
**When** the Inbox renders it
**Then** a two-value card shows the two disagreeing source values side by side, each with its evidence, and the field's current value above them when it has one, under the rationale "Held: …", with an icon distinct from pending (FR-EL23, UX-DR-EL3, UX-DR-EL6)

**Given** the held card
**When** the user chooses _keep current_, _use this_ or _dismiss both_
**Then** _keep current_ dismisses the proposed values and leaves the field as it is; _use this_ (offered on each source value) writes that value as a `manual`-source user decision and supersedes the rest; _dismiss both_ dismisses both proposed values and leaves the field as it is
**And** no action on this card ever clears a field — asserted by a test that the field value is unchanged after _keep current_ and after _dismiss both_ (decided 2026-10-03)
**And** each outcome is audited with actor `user`

**Given** a held fact on a field that is currently empty
**When** the card renders
**Then** _keep current_ reads "Leave empty" and behaves as _dismiss both_

**Given** a field resolved through _use this_
**When** a source later proposes a different value
**Then** it is refused as human-owned (74.4), which is the point of recording the choice as `manual`

**Given** the held card
**When** it is operated by keyboard alone
**Then** all three actions are reachable in order, focus moves to the next card on resolve, and the 200 ms slide-out respects `prefers-reduced-motion` (NFR-EL7)

**Given** the current value was deleted or changed between render and action
**When** the user acts
**Then** the action is refused with a refresh prompt rather than applied to a stale pair

_Covers: FR-EL4 (surface), FR-EL23; UX-DR-EL3, UX-DR-EL6; NFR-EL7._

### Story 74.9: See where a field's value came from on the contact page

As a user looking at a contact,
I want each field to tell me its source and whether something is waiting for my review,
So that I know what to trust and what needs a decision.

**Acceptance Criteria:**

**Given** a field whose value came from a producer
**When** `SourceProvenanceBadge` renders
**Then** its popover shows the band, the rationale and the evidence list using the 74.7 popover component (FR-EL24, UX-DR-EL2)

**Given** a field the user entered or pinned
**When** the badge renders
**Then** it reads "Manual entry" or "Manual entry · pinned" and shows no band

**Given** a field with a `PROPOSED` row waiting or a `needs_manual` outcome
**When** the badge renders
**Then** it shows a dot with a text alternative that opens the Inbox filtered to that contact and field

**Given** a field with a dismissed value that was observed again
**When** the popover is open
**Then** it shows "You dismissed <value> on <date>" with the stored reason and the kind label of the later observation (FR-EL25)

**Given** a timeline item backed by a ledger row
**When** it renders
**Then** it shows the evidence kind label ("From LinkedIn capture", "From their signature") instead of the bare source name; items without a ledger row are unchanged (UX-DR-EL7)

**Given** a contact with no ledger rows
**When** the page renders
**Then** badges fall back to today's behaviour and no request fails

_Covers: FR-EL24, FR-EL25 (display), FR69; UX-DR-EL2, UX-DR-EL7; NFR-EL7._

### Story 74.10: See what changed on a field, and when

As a user,
I want the history of a field — what it was, what replaced it, when and from where,
So that job moves and corrections are visible without comparing snapshots.

**Acceptance Criteria:**

**Given** a field with `SUPERSEDED` → `ACCEPTED` pairs
**When** its history is queried
**Then** the ledger returns the ordered decisions with old value, new value, date, kind label and actor, labelled as what sources offered and what was decided (the displayed value remains survivorship's), through a factory-registered `ledger:*` channel (FR-EL14)

**Given** a contact
**When** `lastEmployerChange(entityId)` is called
**Then** it returns the most recent employer change from the ledger, or nothing when there is none, without running a diff pass

**Given** the career timeline and the Freshness Cockpit
**When** they need the last employer change
**Then** they read this query when ledger rows exist and keep their current source otherwise, so neither view regresses for a contact with only backfilled rows (FR61)

**Given** a field with 50 ledger rows
**When** history is requested
**Then** the query is served by the 74.3 index (asserted with `EXPLAIN QUERY PLAN`) and is paginated

_Covers: FR-EL14, FR61 (Freshness Cockpit feed)._

### Story 74.11: A model's own confidence can no longer enter a decision

As a user,
I want the app to stop accepting a model's self-assessment as a reason,
So that the numbers behind my suggestions keep meaning something.

**Acceptance Criteria:**

**Given** the codebase
**When** the new architecture gate runs
**Then** it fails on a numeric `confidence` passed to `recordFact` or the ledger repository, on a new write of `ai_suggestions.confidence`, and on a model prompt contract that requests a confidence field (FR-EL29, AD-20)

**Given** the sites that exist today — including `DuplicationAnalysisService`, `SenderClassificationService`, `ContactClassifier`, `LinkedInProfileLLMExtractor`, `CareerHistoryBackfillService` and `ChatEnhancedExtraction`
**When** the gate lands
**Then** they are listed in a committed baseline that may only shrink: a new site fails, a removed site must be deleted from the baseline in the same change

**Given** a confidence that the code computes itself from observable inputs — `CompanyDeduplicationService`'s weighted name and domain similarity, the Fellegi-Sunter pair score
**When** the gate runs
**Then** it is out of scope: the gate targets numbers a model reports about its own answer, and a test pins that these computed scores are not flagged

**Given** the baseline file is missing, empty when sites exist, or unparsable
**When** the gate runs
**Then** it fails rather than passing with nothing to compare

**Given** the gate
**When** a deliberately planted violation of each of the three classes is fed to it in its own test
**Then** each is reported with file and line, so the gate is shown to detect what it claims and not only to pass

**Given** CI
**When** a PR runs
**Then** the gate runs with the other architecture gates and is blocking

_Covers: FR-EL29; NFR-EL4 (enforcement). Baseline is shrunk by Epic 75 and emptied by the deferred D.1–D.3._

### Story 74.12: Re-grade stored facts when the weights change

As the maintainer,
I want to recompute bands from stored evidence after changing a weight,
So that a mis-weighted source can be corrected as a set without touching records by hand.

**Acceptance Criteria:**

**Given** ledger rows in a non-terminal status
**When** the re-banding command runs without `--apply`
**Then** it recomputes score and band from stored evidence against the current weights and reports, per method, how many rows would change band and how many would change status, writing nothing (FR-EL30)

**Given** `--apply`
**When** it runs
**Then** it writes through the same transition rules as `recordFact`, audits each status transition with actor `reband`, and never changes a human-owned field or a `DISMISSED` row

**Given** the immutability trigger from 74.3
**When** re-banding changes a score or band
**Then** it does so by superseding the row with a new one carrying the same evidence, not by updating in place

**Given** a `--method <name>` filter
**When** supplied
**Then** only rows from that producer method are considered (FR-EL21)

**Given** a run interrupted part-way
**When** it is run again
**Then** it converges to the same result without duplicating rows

_Covers: FR-EL30, FR-EL21 (use)._
