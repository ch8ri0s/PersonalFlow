# Feature Specification: Group Deduplication Backend

**Feature Branch**: `003-group-dedup-backend`
**Created**: 2025-12-07
**Status**: Draft
**Input**: User description: "implement deduplication of groups in the backend to avoid displaying multiple times the sames deduplicated potential candidates"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Entities Appear in Only One Pending Group (Priority: P1)

As a CRM user reviewing duplicate contacts, I want each contact to appear in at most one pending duplicate group, so I don't waste time reviewing the same contact multiple times across different groups.

**Why this priority**: This is the core problem. When users trigger duplicate detection multiple times or when the system creates overlapping groups, contacts can appear in multiple pending groups. This wastes user time and creates confusion about which group to process first.

**Independent Test**: Can be fully tested by triggering duplicate detection multiple times with overlapping contacts and verifying that any given contact ID appears in at most one pending group in the database.

**Acceptance Scenarios**:

1. **Given** a contact appears in an existing pending duplicate group, **When** duplicate detection runs again, **Then** that contact is excluded from any new groups
2. **Given** duplicate detection identifies contacts A, B, C as duplicates, **When** contact B already belongs to another pending group, **Then** the new group contains only A and C (or no group is created if fewer than 2 contacts remain)
3. **Given** the user resolves a duplicate group (merge, skip, or dismiss), **When** the group status changes from "pending", **Then** the contacts in that group become eligible for new duplicate groups
4. **Given** multiple overlapping clusters are detected in a single run, **When** groups are created, **Then** each contact appears in exactly one group based on highest confidence match

---

### User Story 2 - Clean Up Existing Overlapping Groups (Priority: P2)

As a CRM administrator, I want the system to consolidate existing overlapping duplicate groups, so the current duplicate queue is cleaned up without manual intervention.

**Why this priority**: Users may already have overlapping groups in their database from previous detection runs. This story addresses the data migration/cleanup aspect after the core fix is in place.

**Independent Test**: Can be tested by creating multiple overlapping groups manually, running the cleanup process, and verifying that entities now appear in at most one group.

**Acceptance Scenarios**:

1. **Given** contact A appears in pending groups G1 and G2, **When** the cleanup process runs, **Then** contact A remains in only one group (highest confidence)
2. **Given** a group would have fewer than 2 members after deduplication, **When** cleanup completes, **Then** that group is automatically deleted
3. **Given** overlapping groups exist, **When** cleanup consolidates them, **Then** field scores and metadata are preserved for the retained membership

---

### User Story 3 - Transparent Group Exclusion Feedback (Priority: P3)

As a CRM user, I want to understand why certain contacts were excluded from new duplicate groups, so I can verify the system is working correctly.

**Why this priority**: Provides visibility into the deduplication logic, helping users trust the system and debug unexpected behavior.

**Independent Test**: Can be tested by triggering detection with contacts already in pending groups and verifying the result includes exclusion information.

**Acceptance Scenarios**:

1. **Given** duplicate detection completes, **When** some contacts were excluded due to existing group membership, **Then** the detection result includes count of excluded entities
2. **Given** a contact was excluded from a new group, **When** viewing detection statistics, **Then** I can see how many potential duplicates were skipped

---

### Edge Cases

- What happens when all detected duplicates in a cluster already belong to existing groups? (No new group should be created)
- How does the system handle a contact that appears in multiple groups with different statuses (e.g., one pending, one merged)?
- What happens if a contact's existing group is deleted while detection is running?
- How does cleanup handle groups where the only non-overlapping member is not the representative?
- What happens when two contacts both belong to different existing groups and are detected as duplicates of each other?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST exclude entities from new duplicate groups if they already belong to a pending duplicate group
- **FR-002**: System MUST check group membership before creating new duplicate groups during detection
- **FR-003**: System MUST allow entities to be included in new groups once their existing group status changes from "pending" to any resolved status (merged, skipped, dismissed)
- **FR-004**: System MUST provide a method to query which pending group (if any) contains a given entity
- **FR-005**: System MUST report the count of entities excluded due to existing group membership in detection results
- **FR-006**: System MUST handle the case where filtering removes enough entities that a cluster no longer qualifies as a duplicate group (fewer than 2 members)
- **FR-007**: System MUST provide a cleanup operation to consolidate existing overlapping groups
- **FR-008**: System MUST preserve the highest-confidence group membership when consolidating overlapping groups
- **FR-009**: System MUST delete groups that would have fewer than 2 members after consolidation
- **FR-010**: System MUST support filtering entities by pending group membership in a single efficient query
- **FR-011**: System MUST prevent concurrent duplicate detection runs by acquiring a lock before detection and releasing after completion
- **FR-012**: System MUST automatically run cleanup of overlapping groups before each detection run to ensure a clean starting state

### Key Entities

- **DuplicateGroupMember**: Extended to support efficient lookup by entity_id to check existing membership
- **DetectDuplicatesResult**: Extended to include `excluded_entity_count` field showing how many entities were skipped

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After duplicate detection, no contact appears in more than one pending duplicate group
- **SC-002**: Duplicate detection with existing groups completes within 10% performance overhead compared to fresh detection
- **SC-003**: Users reviewing the duplicate queue see unique contacts across all groups (no repeated contacts)
- **SC-004**: Cleanup of 1000 overlapping groups completes in under 30 seconds
- **SC-005**: 100% of detection runs report accurate excluded entity counts

## Assumptions

- The duplicate_group_members table can be efficiently indexed by entity_id for membership lookups
- Pending status is the only status that blocks entity inclusion in new groups
- Group consolidation should favor keeping entities in higher-confidence groups
- The cleanup operation is an administrative action that can be run on-demand

## Dependencies

### Internal Dependencies

- DuplicateGroupRepository for membership queries and updates
- DuplicateReviewService for detection workflow integration
- ClusteringService for cluster filtering before group creation

## Out of Scope

- Cross-entity-type group deduplication (e.g., ensuring a Company doesn't appear in Contact groups)
- Real-time prevention during manual group creation
- UI changes to display excluded entity information (backend-only feature)
- Standalone scheduled cleanup (cleanup runs automatically as part of detection)

## Clarifications

### Session 2025-12-07

- Q: How should the system handle concurrent detection processes? → A: Prevent concurrent detection (lock during scan)
- Q: When should cleanup of overlapping groups run? → A: Auto-cleanup before each detection run

## Constraints

- Must not break existing duplicate detection workflow
- Must maintain backward compatibility with existing API contracts
- Cleanup operation must be idempotent (safe to run multiple times)
- Performance overhead for membership checks must be under 10% of total detection time
- System MUST prevent concurrent duplicate detection runs (only one detection process at a time)
