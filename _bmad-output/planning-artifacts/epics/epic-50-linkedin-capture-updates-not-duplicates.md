---
epicNumber: 50
title: 'LinkedIn Capture That Updates, Not Duplicates'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 50: LinkedIn Capture That Updates, Not Duplicates

Capturing a profile the user already knows updates that contact through the diff/apply engine with per-field provenance — never a duplicate row, and never stale-data-wins. (Issues #563 + #564; FR-AR1–8, UX-DR2/3.)

### Story 50.1: Canonical LinkedIn URL Normalization

As a networker capturing LinkedIn profiles,
I want profile URLs recognized as identical regardless of formatting,
So that the same person is never treated as two different contacts.

**Acceptance Criteria:**

**Given** a shared utility `normalizeLinkedInUrl()` in `src/shared/`
**When** it receives `https://www.linkedin.com/in/Jane-Doe/?utm_source=x`, `linkedin.com/in/jane-doe`, or `https://fr.linkedin.com/in/jane-doe/`
**Then** all three return the same canonical form (`linkedin.com/in/jane-doe`)
**And** query strings, fragments, trailing slashes, `www.`/country subdomains, and slug case are normalized
**And** non-profile URLs (`/company/`, `/posts/`) return a typed non-profile result, never a false canonical
**And** unit tests cover ≥8 variant forms (FR-AR1)

### Story 50.2: linkedin_url as Dedupe Hash + Blocking Key

As a networker,
I want the LinkedIn URL to act as a primary identity signal in duplicate detection,
So that re-captured profiles match their existing contact deterministically.

**Acceptance Criteria:**

**Given** `DedupeKeyService` generates hash keys for a contact with a `linkedin_url`
**When** dedupe keys are computed
**Then** a SHA-256 key over the normalized URL is stored alongside email/phone keys (FR-AR2)
**And** `linkedin_url_norm` is available as a blocking key in the dedup config
**Given** existing contacts in the database with a stored `linkedin_url`
**When** the story's backfill migration runs
**Then** every such contact has its URL dedupe key populated (key backfill only — the full historical dedup sweep is Epic 52 / FR-AR46)

### Story 50.3: Lookup-First Import — URL Match Means Update

As a networker re-capturing a profile I already have,
I want the import to recognize the existing contact and update it,
So that captures stop manufacturing duplicate rows.

**Acceptance Criteria:**

**Given** the local API receives a capture whose normalized URL matches an existing contact
**When** `handleContactImport` / `handleBatchImport` runs
**Then** the capture is routed as an update to that contact — no new entity row is created (FR-AR3)
**Given** `duplicate_handling: 'skip'` and a URL or hash match exists
**When** the import runs
**Then** nothing is persisted and the response says so truthfully — batch results never report `skipped_duplicate` for a persisted row (FR-AR4)
**Given** `duplicate_handling: 'check'`
**When** duplicates are found
**Then** the workflow short-circuits with the duplicate list and creates nothing
**Given** the same profile is captured twice in succession
**When** both captures complete
**Then** exactly one active Contact exists
**And** name-substring lookup (`LIKE %name%`) is demoted to a fallback used only when no URL is present

### Story 50.4: "Update Existing" Capture Affordance in the Extension

As a networker capturing a known profile,
I want the popup to tell me who it matched and what will change,
So that I confirm an update instead of accidentally creating a copy.

**Acceptance Criteria:**

**Given** the popup lookup finds a URL-matched contact
**When** the capture form renders
**Then** the primary action is "Update <name>" with a field-level preview of incoming changes (UX-DR2)
**And** the old "Merge" button that silently posted `create_anyway` is removed
**Given** no match is found
**When** the form renders
**Then** "Create contact" remains the primary action
**And** the rebuilt extension bundle passes `extension-bundle-sync.test.ts`

### Story 50.5: Matched Captures Reconcile Through the Diff/Apply Engine

As a networker,
I want extension captures to update contacts field-by-field like the embedded-tab diff does,
So that updates carry provenance and company changes preserve career history.

**Acceptance Criteria:**

**Given** a matched capture with changed fields
**When** the update path runs
**Then** changes flow through the diff/apply engine (`computeProfileDiff` → apply): non-conflicting new fields apply automatically, conflicting fields land in the unified Review Inbox (FR-AR5, UX-DR3/UX-DR7)
**Given** the capture's company differs from the current `works_at`
**When** the change is applied
**Then** the old relation is ended (`valid_to`) and a new one created (`valid_from`), identical to the embedded-tab rotation (FR-AR6)
**And** every applied field writes a provenance observation with `source`, `prior_value`, `new_value`, timestamp (FR-AR7)
**And** a populated local value is never deleted because the capture read null (never-delete rule)

### Story 50.6: Fresher Data Never Loses Silently

As a user whose LinkedIn data is newer than my stored record,
I want conflicts resolved explicitly instead of old data silently winning,
So that the product's freshness promise actually holds.

**Acceptance Criteria:**

**Given** the legacy `applyAutoMerge` spread (`{...incoming, ...existing}` at `ContactCreationWorkflow.ts:469`)
**When** this story ships
**Then** the stale-wins spread is removed or inverted behind explicit per-field logic — auto-merge either routes through diff/apply or is deleted (FR-AR8)
**And** a regression test proves: incoming newer value + existing older value ⇒ the incoming value is applied or queued for review, never silently dropped
**And** typecheck, lint, and the contact-workflow test suite pass
