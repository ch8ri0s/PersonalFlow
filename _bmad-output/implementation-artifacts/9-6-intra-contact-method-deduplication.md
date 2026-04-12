# Story 9.6: Intra-Contact Method Deduplication

Status: done

<!--
Retroactive story file created 2026-04-09.

This story was implemented and reviewed without a BMad story artifact —
the sprint-status.yaml line was added directly in the implementation commit,
and the story sat in `review` for ~3 weeks because no artifact existed to
close. This file reconstructs the Acceptance Criteria from the shipping
commits and the test suite so Epic 9 can drain cleanly to retrospective.
-->

## Story

As a user syncing contacts from Apple Contacts,
I want duplicate emails and phone numbers within a single Apple Contact to be collapsed before they hit the Knowledge Graph,
so that I don't end up with duplicate ContactMethod entities and relations when the same address or number appears multiple times under different labels (e.g., "work" and "main" pointing to the same email).

## Acceptance Criteria

**AC1: Intra-Contact Email Deduplication**

- **Given** an Apple Contact has multiple email entries whose normalized values collide (case-insensitive, whitespace-trimmed)
- **When** `syncContactMethods` processes the contact
- **Then** only the first occurrence is persisted as a ContactMethod entity
- **And** subsequent duplicates are dropped before entity creation

**AC2: Intra-Contact Phone Deduplication**

- **Given** an Apple Contact has multiple phone entries whose normalized values collide (digits only, stripping `+`, `-`, spaces, parentheses, and dots)
- **When** `syncContactMethods` processes the contact
- **Then** only the first occurrence is persisted as a ContactMethod entity
- **And** formatting variants like `+1 (555) 123.4567` and `15551234567` are treated as the same number

**AC3: First-Wins Label Strategy**

- **Given** duplicate entries exist within a single Apple Contact with different labels
- **When** intra-contact dedup runs
- **Then** the label from the **first** occurrence is kept
- **And** later labels for the same normalized value are discarded

**AC4: Combined Intra + Cross-Contact Dedup**

- **Given** a contact has both intra-contact duplicates **and** contact methods that already exist in the KG from other sources
- **When** the sync processes the contact
- **Then** intra-contact dedup runs first, then cross-contact dedup queries the KG
- **And** the final relation set contains no duplicates in either dimension

**AC5: Accurate Logging**

- **Given** intra-contact duplicates are skipped
- **When** sync completes
- **Then** debug logs record each skipped duplicate (kept label vs skipped label)
- **And** the completion log reports `raw` vs `deduplicated` counts, not inflated originals

**AC6: No Property Leakage**

- **Given** the dedup code constructs new entity payloads
- **When** properties are copied from Apple source objects
- **Then** only explicitly picked fields are carried forward (no object-spread of unknown properties)

## Tasks / Subtasks

- [x] Task 1: Single-pass normalization with pre-computed keys (AC: #1, #2)
  - [x] 1.1: Normalize each email/phone once at entry time and store the key alongside the raw entry
  - [x] 1.2: Use a `Map<normalizedKey, firstEntry>` to detect intra-contact duplicates in a single loop
  - [x] 1.3: Phone normalization regex strips `+`, spaces, `-`, `()`, and `.`

- [x] Task 2: SQL-side parity for cross-contact lookups (AC: #2)
  - [x] 2.1: Extend the SQL `REPLACE` chain used for batch cross-contact phone lookups to also strip dots

- [x] Task 3: First-wins label preservation (AC: #3)
  - [x] 3.1: When a duplicate is detected, keep the `Map` entry from the first insert; discard subsequent labels

- [x] Task 4: Property-pick instead of spread (AC: #6)
  - [x] 4.1: Replace `{...entry}` spreads with explicit `{ value, label, normalizedKey }` picks to prevent carrying unknown Apple fields into ContactMethod entities

- [x] Task 5: Observability (AC: #5)
  - [x] 5.1: Add `logger.debug` when an intra-contact duplicate is skipped (both kept label and skipped label)
  - [x] 5.2: Fix completion log to distinguish `raw` (pre-dedup) vs `deduplicated` counts

- [x] Task 6: Tests (AC: all)
  - [x] 6.1: Intra-contact email dedup — 2 duplicates in one contact → 1 ContactMethod entity + 1 relation
  - [x] 6.2: Intra-contact phone dedup with format variants (`+1 555-123-4567` vs `15551234567`)
  - [x] 6.3: Dot-separated phone normalization (`555.123.4567`)
  - [x] 6.4: First-wins label — duplicates with labels `[work, main]` → kept label is `work`
  - [x] 6.5: Combined intra + cross-contact dedup path with relation count assertions
  - [x] 6.6: Mixed scenarios — partial intra-contact duplicates across multiple contacts in one batch

## Dev Notes

### Files Modified

| File                                                                      | Change                                                                  |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `src/services/kg/integrations/AppleContactsContactMethodSync.ts`          | Intra-contact dedup logic, single-pass normalization, SQL dot stripping |
| `tests/unit/services/integrations/AppleContactsContactMethodSync.test.ts` | 14 tests covering intra + combined + label strategy + dot normalization |

### Implementation Commits

- `68b32726 feat(sync): implement intra-contact method deduplication for Apple Contacts` (2026-03-17)
- `e8d548ec fix(sync): address review findings for intra-contact method dedup` (2026-03-17)

### Review Findings (resolved in e8d548ec)

1. Phone normalization missed dot-separated numbers (e.g., `555.123.4567`) — fixed in both regex and SQL `REPLACE` chain.
2. Object spread `{...entry}` could carry unknown Apple source properties into the KG — replaced with explicit property picks.
3. Completion log double-counted pre-dedup entries — now reports raw vs deduplicated.
4. Missing debug logging for skipped duplicates — added.
5. Test coverage gaps for combined intra+cross path and first-wins label strategy — added.
6. `isPrimaryLabel` helper and `PHONE_STRIP_REGEX` module constant were over-extracted for the actual reuse — inlined.

### Verification

- `npx vitest run tests/unit/services/integrations/AppleContactsContactMethodSync.test.ts` → 14/14 passing (verified 2026-04-09)
- No impact on other Apple Contacts sync tests (`AppleContactsImportSync`, `AppleContactsSyncService`, `AppleContactsChangeDetection`) — intra-contact dedup is scoped to `syncContactMethods` only.

## Retroactive Notes

This story file was created on 2026-04-09 to close the audit trail gap. The
feature shipped and was review-corrected in March 2026 without a
BMad artifact ever being created — `sprint-status.yaml` tracked it directly.

Process lesson: mid-sprint additions discovered during another story's review
should still go through `/bmad:create-story` before implementation, even if
the fix is small, so the retrospective has complete data.
