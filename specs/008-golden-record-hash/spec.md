# Feature Specification: Golden Record Hash-Based Deduplication

**Feature Branch**: `008-golden-record-hash`
**Created**: 2025-12-18
**Status**: Draft
**Input**: User description: "Implement golden record with hash-based deduplication keys for fast exact-match detection"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Instant Duplicate Detection on Import (Priority: P1)

When a user imports contacts (via CSV, LinkedIn, or manual entry), the system instantly identifies exact duplicates by comparing hash-based keys, eliminating the need for expensive pairwise comparisons on exact matches.

**Why this priority**: This is the core value proposition - significantly reducing duplicate detection time from O(n²) to O(1) for exact matches during the most common operation (import).

**Independent Test**: Can be fully tested by importing 100 contacts where 20 have identical email+phone combinations. System should identify all 20 exact duplicates in under 1 second.

**Acceptance Scenarios**:

1. **Given** a contact is being imported with email "john@example.com" and phone "+15551234567", **When** an existing contact has the same normalized email and phone, **Then** the system identifies this as an exact duplicate match instantly (under 100ms).

2. **Given** a contact with email "JOHN@Example.COM" and phone "(555) 123-4567" is imported, **When** an existing contact has email "john@example.com" and phone "+15551234567", **Then** the hash keys match after normalization and system flags as exact duplicate.

3. **Given** a contact is imported with only an email (no phone), **When** another contact exists with the same email and a different phone, **Then** the system still detects partial matches via individual email/phone hash keys.

---

### User Story 2 - Deterministic Merge Candidate Identification (Priority: P2)

Users reviewing duplicates can trust that contacts with matching hash keys are guaranteed exact matches (based on normalized email+phone), requiring no manual verification for these high-confidence pairs.

**Why this priority**: Reduces user cognitive load by clearly separating "definite duplicates" from "probable duplicates" that need review.

**Independent Test**: Present a user with a duplicate review queue where hash-matched pairs are auto-labeled as "Exact Match" and can be merged with one click.

**Acceptance Scenarios**:

1. **Given** two contacts have matching primary hash keys, **When** displayed in the duplicate review interface, **Then** they are labeled as "Exact Match" with 100% confidence.

2. **Given** two contacts share an email hash key but not a phone hash key, **When** displayed in the duplicate review interface, **Then** they are labeled as "Partial Match" with appropriate confidence score.

---

### User Story 3 - Cross-Source Duplicate Prevention (Priority: P3)

When contacts are imported from multiple sources (LinkedIn, email sync, manual entry), the system uses hash keys to identify the same person across sources, preventing fragmented contact records.

**Why this priority**: Addresses a common pain point where the same person appears multiple times due to different import sources.

**Independent Test**: Import the same contact from LinkedIn and then from a CSV with slightly different formatting. System should link them as the same person.

**Acceptance Scenarios**:

1. **Given** "John Doe" was imported from LinkedIn with email "john.doe@company.com", **When** the same email appears in a CSV import with different name formatting "JOHN DOE", **Then** the email hash key identifies this as a duplicate of the existing record.

2. **Given** a contact has multiple email addresses stored, **When** any of those emails appears in a new import, **Then** the individual email hash keys detect the match.

---

### Edge Cases

- What happens when a contact has no email and no phone? System falls back to fuzzy name matching; no hash key is generated for exact matching.
- How does the system handle contacts with multiple emails/phones? Generate individual hash keys for each email and phone, plus composite keys for primary email+phone.
- What happens when email/phone format contains special characters? Normalization strips all non-essential characters before hashing.
- How are hash collisions handled? SHA-256 with 16-character truncation provides collision probability of ~1 in 10^19 for volumes under 10 million contacts. System verifies normalized email+phone properties match after hash lookup as a secondary confirmation.
- How are concurrent updates handled? Row-level locking ensures hash key consistency when multiple processes attempt to update the same contact simultaneously.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST generate a cryptographic hash for each contact's primary email+phone combination after normalization.
- **FR-002**: System MUST normalize emails by trimming whitespace and converting to lowercase before hashing.
- **FR-003**: System MUST normalize phone numbers by removing all non-digit characters except leading '+' before hashing.
- **FR-004**: System MUST generate individual hash keys for each email address a contact has.
- **FR-005**: System MUST generate individual hash keys for each phone number a contact has.
- **FR-006**: System MUST store hash keys as part of the contact entity properties (within existing data schema).
- **FR-007**: System MUST provide O(1) lookup capability for exact hash matches via database index.
- **FR-008**: System MUST regenerate hash keys when a contact's email or phone is added, modified, or removed.
- **FR-009**: System MUST integrate hash-based exact matching as the first stage of the existing deduplication pipeline (before fuzzy matching).
- **FR-010**: System MUST preserve fuzzy matching for contacts that don't have exact hash matches.
- **FR-011**: System MUST include a migration that generates hash keys for all existing contacts during feature deployment.
- **FR-012**: System MUST use row-level locking when regenerating hash keys to prevent concurrent update conflicts.

### Key Entities

- **DedupeKeySet**: A collection of hash keys for a contact, containing:
  - `primary_key`: Hash of primary email + primary phone (composite key)
  - `email_keys`: Array of hashes for each individual email
  - `phone_keys`: Array of hashes for each individual phone
  - `generated_at`: Timestamp of key generation

- **Contact Entity (Extended)**: Existing Contact entity extended with `dedupe_keys` property storing the DedupeKeySet.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Exact duplicate detection completes in under 100ms for any single contact lookup.
- **SC-002**: Bulk import of 1000 contacts with 10% exact duplicates identifies all exact matches in under 5 seconds.
- **SC-003**: For imports where ≥50% of duplicates are exact matches (identical normalized email+phone), the duplicate review queue contains only fuzzy matches, reducing manual review items by at least 50%. Measured by: `(total_duplicates - exact_matches) / total_duplicates`.
- **SC-004**: Zero false positives for hash-matched pairs (100% precision for exact match classification).
- **SC-005**: System correctly identifies 100% of contacts with identical normalized email+phone as exact duplicates.

## Clarifications

### Session 2025-12-18

- Q: Should migration of existing contacts be included or deferred? → A: Include migration - generate hash keys for all existing contacts during feature deployment.
- Q: How should concurrent hash key update conflicts be handled? → A: Row-level locking - lock contact row during hash regeneration to prevent conflicts.

## Assumptions

- Primary email and primary phone are sufficient identifiers for exact matching.
- Existing deduplication pipeline remains in place for non-exact matches.
- Hash keys are stored within the existing entity data structure.
- Email normalization uses lowercase only; international domain handling follows standard encoding.
- Phone normalization preserves country code prefixes ('+') for international number matching.

## Out of Scope

- Phonetic/name-based hash keys (future enhancement).
- Hash keys for company entities (contacts only for this iteration).

## Dependencies

- Existing deduplication infrastructure (5-stage pipeline).
- Database JSON extension for property indexing.
- Cryptographic hashing capability.
