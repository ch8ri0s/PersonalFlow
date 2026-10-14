---
stepsCompleted:
  [
    'step-01-document-discovery',
    'step-02-prd-analysis',
    'step-03-epic-coverage-validation',
    'step-04-ux-alignment',
    'step-05-epic-quality-review',
    'step-06-final-assessment',
  ]
readinessStatus: 'NEEDS WORK (as assessed) — every actionable finding since resolved; see Addenda 1 and 2'
blockingFindings: ['F1', 'F2', 'F5', 'F9']
findingsResolved: ['F1', 'F2', 'F3', 'F5', 'F6', 'F9', 'F10']
findingsOpenByIntent: ['F4', 'F8', 'F11']
addenda:
  - '2026-08-14 #1 — F1/F2/F5/F9 closed (FR32–FR37, Story 62.6); epic 6 stories / 58 ACs / 37 FRs'
  - '2026-08-14 #2 — F3/F6/F10 closed (FR38–FR39, AC edits); epic 6 stories / 61 ACs / 39 FRs, coverage 39/39 verified'
statusCaveat: 'Not re-declared READY. Epic, assessment and fixes were all authored by the same session; a fresh independent pass over the revised document is the remaining gap.'
findings:
  - 'F1 CRITICAL — NFR-I4: CONSENT_REQUIRED / CONSENT_UNAVAILABLE have no renderer story or AC'
  - 'F2 HIGH — FR55 + Integration Boundaries: mac_contacts consent is not per-direction'
  - 'F3 MEDIUM — FR27: no coverage of what happens to already-imported data on revoke'
  - 'F4 INFORMATIONAL — three parallel consent stores; dead IntegrationType members'
  - 'F5 HIGH — UX ConsentDialog "You can" control section + audit-log mention absent'
  - 'F6 MEDIUM — UX Integration Consent Flow step 4 (success confirmation with audit info) unimplemented'
  - 'F7 NOTE — F5 partly discharges F3'
  - 'F8 INFORMATIONAL — Adaptive Consent Depth not addressed (no action this epic)'
  - 'F9 MAJOR — Story 62.1 FR29 AC: "the failure threshold" undefined, untestable'
  - 'F10 MINOR — Story 62.1 backfill idempotency AC omits its seal precondition'
  - 'F11 MINOR — Story 62.1 has thinnest user value; accepted deviation, recorded'
prdRequirementCounts: { functional: 78, nonFunctional: 40 }
assessmentTarget: 'Epic 62 — Consent Asked, Enforced, and Withdrawable'
filesIncluded:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md
  - docs/superpowers/specs/2026-08-13-consent-on-activation-design.md
filesExcluded:
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md (Epic 62 declares uxDocumentIncluded: false; no UX-DRs)
  - _bmad-output/planning-artifacts/epics/program-architecture-remediation.md (holds Epics 50–59 only; disjoint from Epic 62)
reviewerCaveat: 'Epic 62 and its design spec were authored by this same agent session; self-review is a weak signal and an independent reviewer is recommended.'
---

# Implementation Readiness Assessment Report

**Date:** 2026-08-14
**Project:** PersonalFlow
**Assessment target:** Epic 62 — Consent Asked, Enforced, and Withdrawable

## Step 1 — Document Inventory

### PRD

**Whole documents:**

- `prd.md` (81 KB, modified 2026-08-09)

**Sharded:** none.

### Architecture

**Whole documents:**

- `architecture.md` (67 KB, modified 2026-08-09)

**Sharded:** none.

### UX Design

**Whole documents:**

- `ux-design-specification.md` (168 KB, modified 2026-08-08)

**Sharded:** none — no `ux-designs/` spine pair exists.

### Epics & Stories

**Whole documents:**

- `epics.md` (82 KB, modified 2026-08-08)

**Sharded documents:**

- Folder: `epics/` — 49 files
  - `index.md` (50 KB)
  - `epic-62-consent-on-activation.md` (30 KB) — assessment target
  - 47 further per-epic shards

## Issues Identified

### Duplicate epic formats — investigated, not blocking

Epics exist as both a whole document (`epics.md`) and a sharded folder
(`epics/`). The discovery rules treat that combination as a blocking
duplicate, so it was checked rather than assumed. It is deliberate:

- `epics/` is the sharded registry — Epics 1–49 plus 60, 61 and 62.
- `epics.md` holds **only** the Epics 50–59 architecture-remediation program.
  `epics/index.md` links to it explicitly as `../epics.md`, annotated
  "Whole-document format pending shard-into-registry after program approval."

The two are disjoint by epic number and cross-referenced; neither shadows the
other. Epic 62 exists in exactly one location,
`epics/epic-62-consent-on-activation.md`, with no second copy anywhere in the
tree. No resolution action is required for this assessment.

### Missing documents

None. PRD, Architecture and Epics are all present.

### UX document excluded

`ux-design-specification.md` exists but Epic 62 declares
`uxDocumentIncluded: false` and carries no UX-DRs: its consent dialog follows
the existing in-repo `LinkedInCaptureConsentRow` pattern, and the disclosure
copy already exists as en/fr-translated i18n keys in `IntegrationManifest.ts`.

> ⚠️ **Superseded by Step 4.** That exclusion turned out to be wrong. The UX
> specification contains a named `ConsentDialog` component spec and a dedicated
> Consent Dialogs pattern section covering exactly this component. See findings
> **F5** and **F6**.

## Reviewer Independence Caveat

Epic 62 and its source design spec were authored by this same agent session
immediately before this assessment. Self-review is the weakest form of review —
it tends to reproduce blind spots rather than expose them. Findings that
challenge the author's own earlier reasoning are flagged explicitly where they
arise, but an independent reviewer on this epic would carry more weight than
this pass.

## Step 2 — PRD Analysis

Source: `_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md` (841 lines, read in full).

The PRD opens its FR list with a binding scope statement: _"This FR list is
binding. Every downstream activity — UX design, architecture, epic breakdown —
is scoped to what's listed here. If a capability is not listed, it does not
exist in the product unless explicitly added."_ That clause makes PRD coverage
a hard gate on Epic 62, not a soft cross-reference.

### Functional Requirements

**Contact Management** — FR1 create contacts with structured fields · FR2 edit any field · FR3 delete with cascading propagation · FR4 merge duplicates preserving union · FR5 review AI-detected duplicates · FR6 text search · FR7 semantic search · FR8 view complete profile · FR9 undo merge

**Company Intelligence** — FR10 extract companies from Gmail · FR11 create/edit companies · FR12 typed contact–company relations · FR13 contacts by company · FR14 classify companies by inferred attributes

**Career History & Relationship Context** — FR15 record job history · FR16 view career timeline · FR17 freeform observations · FR18 view observations · FR19 most recent interaction date

**Graph Intelligence** — FR20 multi-degree traversal · FR21 2nd/3rd degree networks · FR22 relationship chain to self · FR23 present traversal paths

**Gmail Integration** — FR24 connect Gmail via OAuth · FR25 discover contacts/companies/relationships · FR26 review and approve before adding · **FR27 revoke Gmail access at any time, with clear confirmation of what happens to already-imported data** · FR28 refresh import

**Local AI & Intelligence** — FR29 on-device entity extraction · FR30 similarity computation · FR31 duplicate detection · FR32 fully offline AI · FR33 provider fallback · FR34 all AI suggestions user-confirmed

**Privacy, Security & Consent** — FR35 view database file path · FR36 view encryption status · **FR37 manage consent per integration (Gmail, Mac Contacts, LinkedIn, future MCP) independently — enabling, disabling, or revoking each** · FR38 audit log of all data-flow events · FR39 export vCard/CSV · FR40 core features offline · FR41 encrypted local storage + OS credential store · FR42 recently modified entities

**Settings & Application** — FR43 preferences · **FR44 view and manage connected integrations from a central settings panel** · FR45 user profile · FR46 auto-update

**Growth (Post-MVP)** — FR47 import Mac Contacts · FR48 detect Mac Contacts changes · FR49 CSV import · FR50 CSV export · FR51 meeting history · FR52 relationship strength · FR53 interaction timeline · FR54 network visualization · **FR55 write back to Mac Contacts with explicit consent and conflict resolution** · FR56 infer companies from email body · FR57 recent/frequent entities · FR58 bookmark paths · FR59 LinkedIn public-profile enhancement

**Vision (Future)** — FR60 MCP server with granular access controls · FR61 proactive suggestions · FR62 interactive graph viz · FR63 Android sync · FR64 team graph sharing

**Cross-Cutting (All Phases)** — FR65 no account required · FR66 graph statistics · FR67 no telemetry unless opted in · **FR68 view plain-language descriptions of what data each integration accesses before enabling it** · FR69 confidence indicators · FR70 connectivity status · FR71 no transmission to advertising/profiling/third parties · FR72 import progress · FR73 first-run onboarding · FR74 create entity from search context

**Addendum (2026-07-03)** — FR79 Outlook/Microsoft Graph delta sync (read + tombstones; write-back separately consented) · FR80 LinkedIn Member Data Portability API, EEA/CH only (consent ≤1 year, revocable, geo-gated, audit-logged)

_(FR75–FR76 exist and are shipped — Epic 29 multi-tier LLM provider abstraction and NL Knowledge Graph query — renumbered around the FR79/FR80 collision.)_

**Total FRs: 78.**

### Non-Functional Requirements

**Security & Privacy** — NFR-S1 AES-256 encryption at rest · NFR-S2 keys in OS credential store · NFR-S3 OAuth tokens in OS credential store, minimum scope · **NFR-S4 no network transmission unless the user has explicitly enabled a specific integration (Gmail, Mac Contacts, Calendar, LinkedIn)** · NFR-S5 typed validated IPC · NFR-S6 restricted preload surface · NFR-S7 input sanitisation · NFR-S8 export path restrictions · **NFR-S9 audit log tamper-resistant, append-only within a session, not editable by application logic** · **NFR-S10 Privacy by Design: zero data collection by default; every data flow requires explicit user action — "silent until activated"**

**Data Integrity** — NFR-D1 graph consistency · NFR-D2 cascading delete · NFR-D3 merge atomicity · NFR-D4 undo merge integrity · NFR-D5 import idempotency · NFR-D6 WAL mode · NFR-D7 duplicate rate <5% · NFR-D8 extraction accuracy >90% · NFR-D9 dedup precision >85%

**Reliability** — NFR-R1 no data loss on crash · NFR-R2 update failure non-blocking · NFR-R3 AI failure degrades gracefully · NFR-R4 connectivity loss does not interrupt local work · NFR-R5 corruption detected and reported · NFR-R6 Gmail OAuth expiry handled gracefully, no silent failure

**Accessibility** — NFR-A1 full keyboard navigation · NFR-A2 screen reader compatibility (semantic HTML, ARIA, async status announcements) · NFR-A3 WCAG 2.1 AA contrast · NFR-A4 visible focus indicators · **NFR-A5 no information conveyed by colour alone**

**Integration Reliability** — NFR-I1 OAuth completes <30s · NFR-I2 resumable import · NFR-I3 Mac Contacts pre-import validation · **NFR-I4 all integration errors produce user-readable messages — no raw API errors, HTTP codes, or stack traces shown to users** · NFR-I5 rate limiting with backoff · NFR-I6 MCP latency <2s

**Scalability** — NFR-SC1–SC4.

**Performance** — an 11-metric table (modal <200ms, text search <200ms, semantic search <1s, traversal <3s/10K and <5s/50K, Gmail import <10min/100 contacts, CRUD <100ms, extraction <5s/batch, dedup scan <30s/1K, cold start <5s, warm start <2s) with a degradation policy requiring progress indication beyond 2× target.

**Total NFRs: 40** (plus the performance table).

### Additional Requirements and Constraints

**Privacy by Design (GDPR & nLPD aligned)** lists **Right to Consent Management** as an **MVP** right, implemented as _"Per-integration consent (Gmail, Mac Contacts, LinkedIn, MCP), revocable at any time, with plain-language explanations."_ This is the clause Epic 62 most directly serves — and the one against which its scope decision must be judged.

**Integration Boundaries** table sets per-integration user-control contracts:

| Integration                | User control required by PRD                                                     |
| -------------------------- | -------------------------------------------------------------------------------- |
| Gmail                      | OAuth consent, revocable, audit logged                                           |
| Mac Contacts               | **Explicit consent per direction**, conflict resolution, blast-radius protection |
| MCP Server                 | Field- and contact-level access controls, explicit consent, audit logged         |
| LinkedIn (public profiles) | User-initiated per contact, no bulk scraping, audit logged                       |

**Data-minimization amendment (2026-07-03)** narrows the LinkedIn clause to permit the user's own consented data-portability API (FR80) while keeping scraping-based bulk discovery prohibited.

### PRD Completeness Assessment

The PRD is complete, internally numbered, and unusually explicit about consent:
consent appears as a first-class MVP privacy right, as four FRs (FR27, FR37,
FR55, FR68), as two NFRs (NFR-S4, NFR-S10), and as a per-integration control
contract in the Integration Boundaries table. There are no TBDs or placeholders
in the requirement sections.

Two structural notes that affect traceability rather than completeness:

1. **FR numbering carries a documented collision history** (FR75/FR76 shipped
   under Epic 29; the addendum's FR79/FR80 were renumbered from FR75/FR76 to
   avoid it). Any new requirement must be checked against `epics/index.md`'s FR
   Namespacing Convention and `sprint-status.yaml` before a number is assigned.
2. **Epic 62 introduces its own FR1–FR31 numbering**, local to the epic and
   distinct from the PRD's FR1–FR80. This mirrors the per-track convention the
   index already documents, but it means "FR27" denotes different requirements
   in the two documents — PRD FR27 is Gmail revocation, Epic 62 FR27 is Gmail
   status polling. The coverage analysis below always qualifies which is meant.

## Step 3 — Epic Coverage Validation

### Scoping the comparison honestly

Epic 62 is **one** epic in a programme of sixty-two. Comparing its FR1–FR31
against the PRD's 78 FRs mechanically would report ~74 "missing" requirements
and mean nothing — those are covered by Epics 1–61, most of them shipped.

The meaningful validation is narrower and stricter: **of the PRD requirements
that fall inside Epic 62's declared domain — consent, per-integration
activation, and privacy control — does Epic 62 cover each one?** A gap here is
a real gap, because no other epic is claiming this ground.

Epic 62 also uses its own local FR1–FR31 numbering, distinct from the PRD's
FR1–FR80. Every row below qualifies which document a number belongs to.

### Coverage Matrix — PRD requirements in Epic 62's domain

| PRD requirement                                           | Text (abridged)                                                                                                                 | Epic 62 coverage                                                                                                                                                                   | Status                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| **FR68**                                                  | View plain-language descriptions of what data each integration accesses **before enabling it**                                  | Epic FR2, Story 62.2 — dialog renders manifest accessed / not-accessed                                                                                                             | ✓ Covered (Gmail, Mac Contacts)                  |
| **FR44**                                                  | View and manage connected integrations from a central settings panel                                                            | Epic FR21, Story 62.5 — interactive consent row in `IntegrationDetailDialog`                                                                                                       | ✓ Covered                                        |
| **FR37**                                                  | Manage consent per integration (Gmail, Mac Contacts, LinkedIn, MCP) independently — enabling, disabling, revoking               | Gmail + Mac Contacts: Epic FR1–5, FR21–23. LinkedIn: `LinkedInCaptureConsentRow` (separate store). MCP: `MCPPermissionToggles`                                                     | ✓ Covered, with an architectural caveat (see F4) |
| **FR27**                                                  | Revoke Gmail access at any time, **with clear confirmation of what happens to already-imported data**                           | Revocation: Epic FR21–23, Story 62.5. Confirmation about imported data: **NOT FOUND**                                                                                              | ⚠️ **Partial**                                   |
| **FR55** + Integration Boundaries                         | Write back to Mac Contacts with explicit consent — boundary table requires **explicit consent per direction**                   | Epic FR7 bundles "sync, import, and write-back" under **one** `mac_contacts` consent                                                                                               | ❌ **Gap**                                       |
| **NFR-S4**                                                | No network transmission unless the user explicitly enabled a specific integration (Gmail, Mac Contacts, **Calendar**, LinkedIn) | Gmail ✓ (token gate), Mac Contacts ✓, LinkedIn ✓ (403 gate). Calendar: partially — Calendar API calls consume the Gmail token, but the separate `calendar:connect` path is ungated | ⚠️ **Partial**                                   |
| **NFR-S9**                                                | Audit log tamper-resistant, append-only, not editable by application logic                                                      | Epic FR19–20 widen the action union and add `decline`; no behaviour contradicts append-only                                                                                        | ✓ Consistent                                     |
| **NFR-S10**                                               | Privacy by Design — zero collection by default, every data flow requires explicit user action, "silent until activated"         | Epic 62's central thesis. Grandfathering (Epic FR17) writes consent without a user click, mitigated by `source: 'grandfathered'` provenance                                        | ✓ Covered (documented trade-off)                 |
| **NFR-I4**                                                | All integration errors produce **user-readable** messages — no raw API errors or codes shown to users                           | Epic introduces `CONSENT_REQUIRED` and `CONSENT_UNAVAILABLE`; **every mention is main-process**. No story or AC maps them to renderer i18n messages                                | ❌ **Gap**                                       |
| **NFR-A5**                                                | No information conveyed by colour alone                                                                                         | Story 62.2 AC and Story 62.5 AC both assert it explicitly                                                                                                                          | ✓ Covered                                        |
| **NFR-A1/A2/A4**                                          | Keyboard navigation, screen-reader support, visible focus                                                                       | `DialogDescription` and accessible names asserted; keyboard/focus inherited from the existing shadcn `Dialog`, not asserted                                                        | ⚠️ Inherited, not verified                       |
| **Privacy by Design — Right to Consent Management (MVP)** | Per-integration consent, revocable at any time, with plain-language explanations                                                | Delivered for Gmail and Mac Contacts by Stories 62.2 and 62.5                                                                                                                      | ✓ Covered                                        |

### Missing Requirements

#### F1 — CRITICAL: no path from the new error codes to the user (NFR-I4)

Epic 62 introduces two new failure reasons, `CONSENT_REQUIRED` and
`CONSENT_UNAVAILABLE`. Every occurrence across the epic's requirements and
acceptance criteria is main-process. Epic FR25 reads _"…so the UI can report
'couldn't verify consent' rather than 'you declined'"_ — but that is a
rationale clause explaining why the codes differ, **not a requirement on the
renderer**. No story owns the mapping, and no AC asserts it.

The design spec's own Risks section names this and it was never converted into
a requirement: _"`CONSENT_REQUIRED` is a new failure reason for callers that
currently read any token failure as 'not connected'. Each caller needs auditing
so the UI does not mislabel a consent refusal as a broken connection."_

- **Impact:** NFR-I4 violated on the most privacy-sensitive path in the
  product. A user who revokes consent, or hits an unreadable consent store,
  sees "Gmail not connected" — pointing them at reconnecting rather than at
  the consent control that actually governs it. The integration looks broken
  instead of intentionally blocked.
- **Recommendation:** add a story to Epic 62 covering renderer handling of both
  codes: distinct i18n messages, an affordance routing to the consent row, and
  an audit of existing `getValidAccessToken` callers that currently collapse
  any token failure to "not connected".

#### F2 — HIGH: Mac Contacts consent is not per-direction (PRD FR55 + Integration Boundaries)

The PRD's Integration Boundaries table requires **"Explicit consent per
direction"** for Mac Contacts, and FR55 requires write-back to carry explicit
consent. Epic 62 FR7 consults one `mac_contacts` gate for "sync, import, **and
write-back**" alike. `macContacts.writeBackEnabled` appears in the epic only as
a _backfill signal_ (Epic FR14), never as a consent in its own right.

- **Impact:** granting read consent silently grants write-back authority in the
  consent model. Write-back mutates the user's real Contacts database — the
  higher-blast-radius direction, which is exactly why the PRD separates it.
- **Recommendation:** either scope Epic 62's `mac_contacts` consent to the read
  direction and leave `writeBackEnabled` as the write-direction consent
  (documenting the split explicitly), or add a second consent type. The former
  is smaller and matches existing behaviour.

#### F3 — MEDIUM: FR27's "clear confirmation of what happens to already-imported data" is uncovered

PRD FR27 has two clauses. Epic 62 covers revocation at any time; it is silent
on the second. The string "already-imported" appears nowhere in the epic.

- **Impact:** the user revokes and is told nothing about the contacts already
  in their graph — do they remain, get flagged, get deleted? Under GDPR framing
  this is the difference between withdrawing consent to _future_ processing and
  exercising a deletion right; leaving it implicit invites the wrong assumption.
- **Recommendation:** add an AC to Story 62.5 requiring the revoke confirmation
  to state plainly what happens to already-imported data (the design's intent
  is that it is retained and simply no longer refreshed — say so).

#### F4 — INFORMATIONAL: three parallel consent stores

FR37 is satisfied for LinkedIn and MCP, but by mechanisms that do not share
Epic 62's store: `linkedin_extension_capture` (own store, 403-gated),
`MCPPermissionToggles` (per-category switches), and the LinkedIn DMA connector
consent. Meanwhile `ConsentService.IntegrationType` still declares `linkedin`
and three `ai_cloud_*` values that, after PR #775, have **no writer anywhere in
the renderer** — verified by grep against merged `dev`.

- **Impact:** no capability gap today; a correctness trap tomorrow. It is the
  same shape as the dormant AI-cloud defect Epic 62's design already cites as
  its cautionary tale — a consent type whose store nothing writes.
- **Recommendation:** out of scope for Epic 62. Worth a follow-up to either
  retire the dead `IntegrationType` members or converge the stores.

### Coverage Statistics

Scoped to Epic 62's declared domain (12 PRD requirements assessed):

- **Fully covered:** 7 (FR68, FR44, FR37, NFR-S9, NFR-S10, NFR-A5, Right to Consent Management)
- **Partial:** 3 (FR27, NFR-S4, NFR-A1/A2/A4)
- **Gaps:** 2 (NFR-I4, FR55 + per-direction boundary)
- **In-domain coverage:** 7/12 full, 10/12 at least partial — **83% partial-or-better, 58% full**

Whole-PRD coverage is not a meaningful statistic for a single epic and is
deliberately not reported.

### Requirements in Epic 62 with no PRD counterpart

Epic 62 FR10–FR11 (seal interlock) and FR28–FR31 (write serialisation, backfill
failure surfacing, inconsistent-record and duplicate-record resolution) have no
PRD requirement behind them. They are engineering safety properties added
during design elicitation, not scope creep against the capability contract —
they constrain _how_ consent is enforced rather than adding user-facing
capability. No action needed; recorded so the delta is visible.

## Step 4 — UX Alignment Assessment

### UX Document Status

**Found** — `ux-design-specification.md` (168 KB, 2026-08-08).

Epic 62 declares `uxDocumentIncluded: false`. That exclusion was decided during
epic creation on the stated reasoning that the consent dialog "follows an
existing in-repo pattern (`LinkedInCaptureConsentRow`)" and needs no new
disclosure copy. **This step's rule — "Don't assume UX is not needed" — was the
correct safety net, and it caught a real miss.**

The UX specification contains a named **`ConsentDialog` component
specification** (line 2096) with full anatomy and props, and a dedicated
**Consent Dialogs** pattern section (line 2667) with a five-step Integration
Consent Flow. These specify precisely the component Epic 62 designs. They were
never consulted.

### Alignment Issues

#### F5 — HIGH: the dialog's "You can" half is missing entirely

The UX spec's `ConsentDialog` anatomy has two halves. Epic 62 implements one.

| UX-specified element                                     | Epic 62                                       |
| -------------------------------------------------------- | --------------------------------------------- |
| "PersonalFlow will:" — bulleted list of what is accessed | ✓ Epic FR2 (manifest accessed / not-accessed) |
| "You can:" — **Revoke access anytime in Settings**       | ❌ absent                                     |
| "You can:" — **View all synced data in Audit Log**       | ❌ absent                                     |
| "You can:" — **Export or delete your data at any time**  | ❌ absent                                     |
| Cancel always available                                  | ✓ Decline                                     |

The Consent Dialogs pattern section states the requirement independently:
_"Clear 'You can' section showing user control"_ and _"Audit log mention"_.
Neither appears in any Epic 62 requirement or acceptance criterion.

- **Impact:** the dialog tells the user what is taken but not what control they
  retain. For the PRD's own "Privacy-Conscious Connector" persona — for whom
  the UX spec says consent dialogs are "compliance evidence, not friction" —
  the control half _is_ the evidence. Its absence also makes the disclosure
  feel like a terms-of-service gate rather than a genuine choice.
- **Recommendation:** add the "You can" section to Story 62.2's dialog, with an
  AC asserting all three control statements and the audit-log mention.

#### F6 — MEDIUM: step 4 of the Integration Consent Flow is unimplemented

The UX spec defines a five-step flow: (1) user initiates, (2) dialog explains
access, (3) OAuth/permission prompt, (4) **success confirmation with audit
info**, (5) settings shows connected status. Epic 62 covers 1, 2, 3 and 5.
Step 4 has no requirement or AC.

- **Impact:** consent is recorded silently. The user never sees confirmation
  that their grant was captured or where to inspect it, which weakens the audit
  trail's user-facing value (PRD FR38).
- **Recommendation:** add an AC to Story 62.2 covering post-connect confirmation
  that references the audit log entry just written.

#### F7 — NOTE: F5 supplies the answer F3 was missing

Finding F3 flagged that PRD FR27's clause "with clear confirmation of what
happens to already-imported data" is uncovered. The UX spec answers it in the
dialog itself: _"Export or delete your data at any time."_ Implementing F5
therefore partly discharges F3 — though F3's revoke-time confirmation is still
distinct from F5's connect-time disclosure, and both are needed.

#### F8 — INFORMATIONAL: Adaptive Consent Depth not addressed

The UX spec calls out **"Adaptive Consent Depth"** as a core innovation
(line 57): compliance-oriented users want detailed auditable consent,
relationship-oriented users want it streamlined. Epic 62 ships a single fixed
depth. The restored `IntegrationDataAccess` component does have
expand/collapse, which partially serves this, but no requirement ties it to the
persona intent.

- **Impact:** none for this epic — this is a product-strategy concern spanning
  more than consent dialogs.
- **Recommendation:** no action in Epic 62. Worth tracking as a separate
  concern if persona-adaptive UX is still on the roadmap.

### UX ↔ Architecture Alignment

No conflicts. The dialog is a standard modal over existing shadcn `Dialog`
primitives; the manifest data already flows through `useIntegrationManifest`
over established IPC. The architecture supports every UX-specified element,
including the missing ones — F5 and F6 are scope omissions, not architectural
blockers. Performance sits well inside the PRD's <200ms modal budget, since the
dialog renders already-loaded manifest data.

### Warnings

**Process warning — how this was missed.** During epic creation the UX document
was offered as an optional input with the framing _"worth including only if it
contains dialog/consent interaction patterns the new consent dialog should
follow."_ That condition was true — the spec contains exactly such patterns —
but nobody checked before the choice was made, and the option was declined on
the strength of an unverified premise. A thirty-second grep for "consent" in
the UX spec would have changed the input decision and prevented F5 and F6.

The lesson generalises: when offering to exclude a document on a conditional,
verify the condition first. Presenting an untested condition as a decision
input transfers the author's assumption to the reader as though it were a fact.

## Step 5 — Epic Quality Review

Standards applied from the create-epics-and-stories workflow: user value over
technical milestones, epic independence, no forward dependencies, story sizing,
AC testability, and just-in-time entity creation.

### Best Practices Compliance

| Check                                                | Result                                           |
| ---------------------------------------------------- | ------------------------------------------------ |
| Epic delivers user value (not a technical milestone) | ✓ Pass                                           |
| Epic functions independently (no Epic 63 required)   | ✓ Pass                                           |
| Stories appropriately sized for a single dev agent   | ✓ Pass, with one note (F11)                      |
| No forward dependencies                              | ✓ Pass — verified by scan                        |
| Entities created only when needed                    | ✓ Pass                                           |
| Clear, testable acceptance criteria                  | ⚠️ Two defects (F9, F10)                         |
| Traceability to FRs maintained                       | ✓ 31/31 within the epic; PRD-level gaps at F1–F6 |

### 🔴 Critical Violations

**None.** Epic 62 is not a technical epic, has no forward dependencies, and no
story is epic-sized.

### 🟠 Major Issues

#### F9 — "the failure threshold" is undefined and therefore untestable

Story 62.1, FR29 AC:

> **Given** the backfill has failed on consecutive startups
> **When** the failure threshold is reached
> **Then** the condition is surfaced …

Neither the AC nor FR29 ("fails on **repeated** startups") states what the
threshold is. Two startups? Five? A dev agent cannot implement this without
inventing a number, and a reviewer cannot verify it. This is precisely the
"non-measurable outcome" the standards forbid — and it sits on the mechanism
that makes a silently unenforced consent gate discoverable, so getting an
arbitrary value baked in matters.

- **Recommendation:** state the threshold explicitly (3 consecutive failed
  startups is a reasonable default — long enough to absorb a transient
  first-launch failure, short enough to surface within a day of normal use)
  and assert that exact count in the AC.

### 🟡 Minor Concerns

#### F10 — backfill idempotency AC omits its seal precondition

Story 62.1:

> **Given** the backfill has already created a Consent entity for an integration
> **When** the backfill runs a second time
> **Then** exactly one Consent entity exists …

FR12 states a set seal makes the backfill skip entirely, so "runs a second
time" is only reachable when the seal is **unset** — i.e. after a partial
failure. As written the AC is ambiguous about which state it exercises, and a
literal reading makes it untestable.

- **Recommendation:** add "and the seal is unset" to the Given.

#### F11 — Story 62.1 carries the thinnest user value in the epic

"Grandfather existing integrations without claiming a click" delivers no new
user capability; after it ships a user can do nothing they could not do before.
Its value is an honest audit record and the safety prerequisite for everything
after it. It is the closest thing in the epic to a foundation story of the kind
the standards discourage.

This was raised and consciously accepted during epic creation: splitting it
would produce an even thinner "extend the consent store" story, and its parts
(provenance, seal, backfill, serialisation) are tightly coupled. Recorded here
as an accepted deviation rather than an unnoticed one — but a reviewer who
disagrees would be applying the standard correctly.

### Story Sizing Detail

| Story | ACs | Assessment                                                                                                                                                          |
| ----- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 62.1  | 11  | Largest. Spans ConsentService provenance, backfill module, startup wiring, seal, serialisation, failure surfacing. Cohesive but at the upper bound for one session. |
| 62.2  | 9   | Well sized.                                                                                                                                                         |
| 62.3  | 11  | Large but cohesive — interlock predicate, Gmail gate, record-integrity rules, latency assertion, plugin boundary.                                                   |
| 62.4  | 6   | Well sized.                                                                                                                                                         |
| 62.5  | 7   | Well sized. Grows to ~10 once F5 and F6 are added.                                                                                                                  |

### Special Implementation Checks

- **Starter template:** `architecture.md` §Starter Template Evaluation states
  this is a brownfield project needing none. Epic 62 correctly has no
  project-setup story. ✓
- **Brownfield indicators:** the epic has explicit integration points with
  existing systems (`GmailService`, `appleConsentGate`, `IntegrationsPanel`,
  `IntegrationDetailDialog`) and a migration/compatibility story (62.1's
  sealed backfill). Both expected markers present. ✓
- **Entity creation timing:** no tables or entities created upfront. The
  `Consent` entity pre-exists; `source` is a JSON property requiring no
  migration. ✓

## Summary and Recommendations

### Overall Readiness Status

**NEEDS WORK**

Epic 62 is _structurally_ sound — no critical quality violations, no forward
dependencies, correct brownfield handling, no premature entity creation, and
complete internal traceability (31/31 of its own FRs mapped to acceptance
criteria). The story sequence is dependency-safe and the safety reasoning behind
it (backfill before strictness, seal interlock in both gates) is unusually well
developed for a first pass.

It is not ready because three findings would ship user-visible defects against
**binding** PRD and UX clauses — F1, F2 and F5 — and one acceptance criterion
(F9) cannot be implemented as written. None of these is architectural. All are
additive: they extend existing stories or add one, and none invalidates work
already specified.

### Findings by Severity

| ID      | Severity    | Finding                                                                                                                      | Source          |
| ------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **F1**  | 🔴 Critical | `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` have no renderer story or AC — NFR-I4 violated on the most privacy-sensitive path | PRD coverage    |
| **F2**  | 🟠 High     | `mac_contacts` consent is not per-direction; read consent silently grants write-back                                         | PRD coverage    |
| **F5**  | 🟠 High     | UX `ConsentDialog`'s "You can" control section and audit-log mention are absent                                              | UX alignment    |
| **F9**  | 🟠 Major    | Story 62.1's "the failure threshold" is undefined and untestable                                                             | Epic quality    |
| **F3**  | 🟡 Medium   | PRD FR27's "clear confirmation of what happens to already-imported data" uncovered                                           | PRD coverage    |
| **F6**  | 🟡 Medium   | UX Integration Consent Flow step 4 (success confirmation with audit info) unimplemented                                      | UX alignment    |
| **F10** | 🟡 Minor    | Backfill idempotency AC omits its seal precondition                                                                          | Epic quality    |
| **F11** | 🟡 Minor    | Story 62.1 has the thinnest user value; accepted deviation                                                                   | Epic quality    |
| **F4**  | ⚪ Info     | Three parallel consent stores; dead `IntegrationType` members after PR #775                                                  | PRD coverage    |
| **F7**  | ⚪ Note     | F5 partly discharges F3                                                                                                      | Cross-reference |
| **F8**  | ⚪ Info     | Adaptive Consent Depth not addressed — no action this epic                                                                   | UX alignment    |

### Critical Issues Requiring Immediate Action

**F1 is the one to fix first.** Epic 62 builds a consent gate whose entire
user-facing purpose is to distinguish "you declined" from "this is broken" —
and then never specifies how either state reaches the user. Every mention of
both error codes is main-process. The design spec named this risk explicitly
("each caller needs auditing so the UI does not mislabel a consent refusal as a
broken connection") and the risk was never converted into a requirement. As
specified, a user who revokes Gmail consent will be told Gmail is not
connected, and will go looking for a reconnect button instead of the consent
control that actually governs it.

**F2 is the one most likely to be argued away.** Bundling read and write-back
under one `mac_contacts` consent is convenient and matches the existing gate.
The PRD's Integration Boundaries table nonetheless says "Explicit consent per
direction", and write-back mutates the user's real Contacts database. Whichever
way it is resolved, it should be resolved deliberately and recorded — not left
to be discovered during implementation.

### Recommended Next Steps

1. **Add Story 62.6 — surface consent state to the user** (closes F1). Renderer
   handling for both error codes with distinct i18n messages, an affordance
   routing to the consent row, and an audit of existing `getValidAccessToken`
   callers that currently collapse any token failure to "not connected". This is
   a new story, not an AC — it has its own user value and its own test surface.
2. **Extend Story 62.2's dialog with the "You can" section** (closes F5, partly
   F3, and F6 if the success confirmation is included). Three control
   statements — revoke anytime in Settings, view synced data in the audit log,
   export or delete at any time — plus the audit-log mention the UX pattern
   requires.
3. **Decide the Mac Contacts consent direction question** (closes F2). Smallest
   coherent option: scope Epic 62's `mac_contacts` consent to the read
   direction and keep `macContacts.writeBackEnabled` as the write-direction
   consent, documenting the split explicitly in the epic.
4. **Define the backfill failure threshold** (closes F9). A concrete count —
   3 consecutive failed startups is a defensible default — asserted in the AC.
5. **Add an AC to Story 62.5** stating what happens to already-imported data on
   revoke (completes F3 at revoke time, which F5 covers only at connect time).
6. **Fix the F10 precondition** — add "and the seal is unset" to the backfill
   idempotency AC.
7. **No action** on F4, F8, F11. F4 and F8 are follow-ups beyond this epic;
   F11 is a recorded, accepted deviation.

Items 1–4 are prerequisites for implementation. Items 5–6 are small edits that
can ride along with them.

### Final Note

This assessment identified **11 findings across 3 categories** — PRD coverage,
UX alignment, and epic quality. Four require action before implementation
(F1, F2, F5, F9); three are small additive edits (F3, F6, F10); four need no
action (F4, F7, F8, F11).

Two process observations worth more than any individual finding:

**The UX document should not have been excluded.** It was offered as an optional
input during epic creation with the framing "worth including only if it contains
dialog/consent interaction patterns" — a condition that was true and was never
checked. It contains a named `ConsentDialog` specification. F5 and F6 both trace
to that single unverified premise. When offering to exclude a document on a
conditional, verify the condition first; presenting an untested condition as a
decision input hands the author's assumption to the reader as though it were
established fact.

**Self-review found less than an independent reviewer would.** Epic 62, its
design spec, and this assessment were produced by the same agent session. The
findings that landed hardest (F1, F5) were caught by the workflow's structure —
the PRD's NFR list and the step-4 rule "don't assume UX is not needed" — rather
than by re-reading the epic. That is the workflow doing its job, and it is also
evidence that the parts of Epic 62 no checklist interrogated remain the least
examined. An independent review of the seal interlock and the gate logic in
particular would be worth having before implementation begins.

---

**Assessed:** 2026-08-14
**Assessor:** Claude Opus 5 (PM role, bmad-check-implementation-readiness)
**Documents assessed:** `prd.md`, `architecture.md`,
`epics/epic-62-consent-on-activation.md`,
`docs/superpowers/specs/2026-08-13-consent-on-activation-design.md`,
`ux-design-specification.md`

---

## Addendum — 2026-08-14: Blocking Findings Resolved

The four blocking findings were addressed in
`epics/epic-62-consent-on-activation.md` after this assessment was issued. The
assessment body above is left unedited as the record of what was found.

| ID     | Status      | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F1** | ✅ Resolved | New **Story 62.6 — "Understand why an integration stopped"** (6 ACs) plus **FR34–FR36**. The renderer maps each code to its own message, offers an affordance opening the consent row, and all five `getValidAccessToken` callers are enumerated for audit rather than sampled. An AC explicitly forbids reporting a consent-blocked integration as disconnected.                                                                                                                            |
| **F2** | ✅ Resolved | **FR32–FR33** and five reworked Story 62.4 ACs. Write-back now requires **both** the `mac_contacts` read consent and `macContacts.writeBackEnabled`; each of the four consent combinations has its own AC, and one AC asserts that granting read consent must not modify `writeBackEnabled` as a side effect. No second `IntegrationType` was introduced — the existing setting already carries write-direction meaning.                                                                     |
| **F5** | ✅ Resolved | **FR37** and two new Story 62.2 ACs. The dialog now presents the UX-specified "You can" section — revoke in Settings, view in the audit log, export or delete — and names the audit log explicitly. One AC states that a dialog showing what is taken without what is retained fails the criterion. The UX document was added to `inputDocuments`, `uxDocumentIncluded` flipped to `true`, and a real **UX Design Requirements** section (UX-DR1–UX-DR3) replaced the "not applicable" note. |
| **F9** | ✅ Resolved | **FR29** now specifies **three consecutive failed startups**, with the rationale for that number stated, a persisted counter that survives restarts, and a reset on first success. Story 62.1 gained three ACs covering the threshold, the below-threshold quiet case, and counter reset/persistence.                                                                                                                                                                                        |

### Epic state after resolution

|                         | Before   | After                       |
| ----------------------- | -------- | --------------------------- |
| Stories                 | 5        | **6**                       |
| Acceptance criteria     | 44       | **58**                      |
| Functional requirements | FR1–FR31 | **FR1–FR37**                |
| FR coverage             | 31/31    | **37/37, verified**         |
| UX document             | excluded | **included**, with UX-DR1–3 |

Story 62.6 is sequenced last because it consumes the error codes Stories 62.3
and 62.4 introduce — placing it earlier would leave it nothing to surface. It is
recorded in the epic as a **release prerequisite**, not an optional tail: until
it ships, a refused operation still presents itself as a broken connection.

### Findings still open

- **F3** (medium) — partly discharged by F5: the "You can" section now tells the
  user at _connect_ time that they can export or delete their data. A
  revoke-time statement about already-imported data is still absent.
- **F6** (medium) — Integration Consent Flow step 4, "success confirmation with
  audit info", remains unimplemented and is now explicitly recorded in the
  epic's UX section as deferred.
- **F10** (minor) — the backfill idempotency AC still omits its "seal is unset"
  precondition.
- **F4, F8, F11** — informational or accepted; no action intended.

### Status

The four findings that blocked implementation are closed. Three non-blocking
items remain (F3, F6, F10), each a small additive edit. This addendum does not
re-declare the epic READY: that judgement belongs to a fresh assessment pass
over the revised document, ideally by a reviewer who did not author either the
epic or these fixes.

---

## Addendum 2 — 2026-08-14: Remaining Findings Resolved

The three findings left open by Addendum 1 are now closed.

| ID      | Status      | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F3**  | ✅ Resolved | **FR39** and two Story 62.5 ACs. The revoke confirmation now states that already-imported data is **retained** and simply stops being refreshed, and that it can be exported or deleted at any time. One AC requires the wording not to let a user infer deletion; a second asserts the behaviour actually matches — contacts imported before revocation are still present afterwards. This closes the second clause of PRD FR27, which Addendum 1 left only partly discharged by F5's connect-time disclosure. |
| **F6**  | ✅ Resolved | **FR38** and two Story 62.2 ACs. Step 4 of the UX Integration Consent Flow — success confirmation with audit info — is implemented: the confirmation names the audit entry just written and points to the audit log. A second AC pins the ordering, requiring the confirmation to appear only after the connect action resolves, so it never claims success for an integration that failed to connect. The epic's UX section gains **UX-DR4** and no longer records step 4 as deferred.                         |
| **F10** | ✅ Resolved | The backfill idempotency AC now carries its "**and the seal is unset**" precondition, making the retry path reachable and the criterion testable. An extra clause was added while there: the guard must _skip_ a pre-existing record rather than rewrite it, so a `user_granted` record is never restamped as `grandfathered` — the same defect F2 guarded against, reached by a different route.                                                                                                               |

### Epic state after both addenda

|                         | As assessed | After Addendum 1 | After Addendum 2    |
| ----------------------- | ----------- | ---------------- | ------------------- |
| Stories                 | 5           | 6                | **6**               |
| Acceptance criteria     | 44          | 58               | **61**              |
| Functional requirements | FR1–FR31    | FR1–FR37         | **FR1–FR39**        |
| FR coverage             | 31/31       | 37/37            | **39/39, verified** |

### All findings, final state

| ID  | Severity    | Status                                                                     |
| --- | ----------- | -------------------------------------------------------------------------- |
| F1  | 🔴 Critical | ✅ Resolved (Addendum 1)                                                   |
| F2  | 🟠 High     | ✅ Resolved (Addendum 1)                                                   |
| F5  | 🟠 High     | ✅ Resolved (Addendum 1)                                                   |
| F9  | 🟠 Major    | ✅ Resolved (Addendum 1)                                                   |
| F3  | 🟡 Medium   | ✅ Resolved (Addendum 2)                                                   |
| F6  | 🟡 Medium   | ✅ Resolved (Addendum 2)                                                   |
| F10 | 🟡 Minor    | ✅ Resolved (Addendum 2)                                                   |
| F4  | ⚪ Info     | Open by intent — three parallel consent stores; follow-up beyond this epic |
| F7  | ⚪ Note     | Cross-reference only; superseded by F3's resolution                        |
| F8  | ⚪ Info     | Open by intent — Adaptive Consent Depth, recorded in the epic's UX section |
| F11 | ⚪ Minor    | Accepted deviation — Story 62.1's thin user value, recorded                |

**Seven of eleven findings resolved. The remaining four require no action** —
two informational follow-ups beyond this epic's scope, one cross-reference, and
one consciously accepted deviation.

### Status

Every actionable finding from this assessment is closed. The status line at the
top of this report still reads NEEDS WORK because that was the finding **as
assessed**, and rewriting it would destroy the record. Whether the revised epic
is READY is a question for a fresh assessment pass over the current document —
one that should be run by a reviewer who authored neither the epic, this
assessment, nor these fixes. All three so far have been the same session, and
that is the largest remaining weakness in this artefact, not any individual
finding.
