# US-023: Detect and Handle Duplicates

## Story
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**As a** Sales Manager  
**I want to** detect and handle duplicates  
**So that** efficiently manage contacts

## Context
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
This story is part of [EPIC-006](../../02-epics/epic-006-*.md)

Source specification: [company-intelligence-bdd-spec.md](../../04-specifications/bdd/company-intelligence-bdd-spec.md)

## Acceptance Criteria

### AC1: Automatic Duplicate Detection on Contact Creation
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am creating a new contact
- **When** I enter contact information and submit the form
- **Then** the system should automatically check for duplicates using multiple algorithms:
  - Fuzzy name matching (Levenshtein distance)
  - Email exact and domain matching
  - Phone number normalization and matching
  - Vector similarity using embeddings (if available)
- **And** the detection process should complete within 300ms
- **And** the system should calculate a confidence score (0.0 to 1.0) for potential matches

### AC2: Confidence Threshold and User Decision Flow
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** potential duplicates are detected during contact creation
- **When** the system calculates confidence scores
- **Then** the behavior should be:
  - Confidence < 0.3: No action, proceed with creation
  - Confidence 0.3-0.6: Show optional merge suggestion (user can skip)
  - Confidence > 0.6: Show mandatory merge decision (user must choose)
- **And** the user should see clear similarity indicators for each potential match
- **And** confidence scores should be displayed as percentages (60%, 85%, etc.)

### AC3: Duplicate Match Display and Comparison
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** potential duplicates are found
- **When** the merge dialog appears
- **Then** I should see a side-by-side comparison showing:
  - Existing contact information (name, email, phone, company)
  - New contact information being entered
  - Highlighted differences and similarities
  - Match confidence percentage for each field
- **And** the display should clearly indicate which information is from which source
- **And** similar fields should be highlighted in green, differences in yellow

### AC4: Merge Decision Options
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am viewing potential duplicate matches
- **When** I need to make a decision
- **Then** I should have these options:
  - "Merge with [contact name]" - combines information intelligently
  - "Update existing contact" - replaces old information with new
  - "Create as separate contact" - proceeds with creation despite similarity
  - "Cancel and revise" - returns to form to modify information
- **And** each option should have clear explanations of what will happen
- **And** the default selection should be the highest confidence match if > 0.8

### AC5: Intelligent Data Merging Process
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I choose to merge contacts
- **When** the merge process begins
- **Then** the system should:
  - Preserve all unique information from both contacts
  - Use the most recent/complete information for conflicting fields
  - Combine email addresses and phone numbers (no duplicates)
  - Merge notes and interaction history chronologically
  - Update company relationships appropriately
- **And** the merge should preserve data integrity and relationships
- **And** a backup of the original contact should be maintained for 30 days

### AC6: Multiple Potential Matches Handling
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** multiple potential duplicates are found (2+ matches with confidence > 0.3)
- **When** the merge dialog displays
- **Then** matches should be:
  - Sorted by confidence score (highest first)
  - Limited to top 5 matches to avoid overwhelming the user
  - Each shown with their confidence percentage
  - Expandable to show full contact details
- **And** I should be able to compare new contact with each potential match individually
- **And** I can only select one match for merging or choose to create separate contact

### AC7: Company-Level Duplicate Detection
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am creating a contact with company information
- **When** duplicate detection runs
- **Then** the system should also check for:
  - Contacts at the same company with similar names
  - Contacts with similar email domains
  - Contacts with similar job titles or roles
- **And** company-based matches should have separate confidence scoring
- **And** the system should suggest if this might be the same person who changed companies

### AC8: Performance and Background Processing
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** duplicate detection is running
- **When** the system processes potential matches
- **Then** the detection should:
  - Complete within 300ms for fuzzy/exact matching
  - Use background processing for vector embeddings (if not cached)
  - Show progress indicators for any operations > 200ms
  - Never block the UI for more than 500ms total
- **And** if embeddings are unavailable, fallback to fuzzy matching only
- **And** the user should always be able to cancel the detection process

### AC9: Detection Result Logging and Learning
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** duplicate detection has completed
- **When** user makes merge/skip decisions
- **Then** the system should log:
  - Detection confidence scores and algorithms used
  - User decision (merge, skip, cancel)
  - Actual outcome (was it truly a duplicate?)
  - Processing time and performance metrics
- **And** logs should help improve future detection accuracy
- **And** no personally identifiable information should be logged

### AC10: Error Handling and Fallback Mechanisms
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** duplicate detection encounters an error
- **When** the detection process fails
- **Then** the system should:
  - Fall back to basic email/phone exact matching
  - Display a warning: "Advanced duplicate detection unavailable, using basic matching"
  - Allow the user to proceed with contact creation
  - Log the error for debugging purposes
- **And** the user should never be blocked from creating a contact due to detection errors
- **And** manual duplicate detection should be available later from contact details

<<<<<<< HEAD
<<<<<<< HEAD


=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
## Scenarios

- Detect duplicate companies

## Design Requirements
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Responsive layout (mobile to 4K)
- Dark mode support
- Accessibility (WCAG 2.1 AA)
- Loading states
- Error handling

## Technical Notes
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Real-time validation
- LLM integration for deduplication
- Background processing
- Performance: <200ms response time

## Definition of Done
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- [ ] BDD specification reviewed
- [ ] Design approved
- [ ] Unit tests written (>80% coverage)
- [ ] Integration tests passing
- [ ] Code reviewed
- [ ] Documentation updated
- [ ] Accessibility tested
- [ ] Performance validated

## Links
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Epic: [EPIC-006](../../02-epics/epic-006-*.md)
- BDD Spec: [Detailed Scenarios](../../04-specifications/bdd/company-intelligence-bdd-spec.md)
- Design: [Figma](#) (placeholder)
- API Spec: [OpenAPI](#) (placeholder)

## Implementation Status
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**Status**: Completed
**Completion**: 95%
**Last Updated**: 2025-09-13

### Implementation Details
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Backend**: ContactDeduplicationService with multiple strategies (Fuzzy, Vector, LLM) implemented
- **Frontend**: StreamlinedMergeDialog and duplicate decision UI fully implemented
- **Database**: Vector storage for embeddings with proper indexing for fast duplicate detection
- **Tests**: Comprehensive deduplication tests including edge cases (`contact.dedup.ipc.test.ts`, `contact.dedup.edgecases.ipc.test.ts`)

### Technical Debt & Issues
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Performance optimization needed for large contact databases (>10k contacts)
- Vector embedding service occasionally needs fallback to fuzzy matching
- UI could benefit from better visual similarity indicators

---
<<<<<<< HEAD
<<<<<<< HEAD
*Generated: 2025-08-12*
*Priority: SHOULD*
*Size: M*
=======
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)

_Generated: 2025-08-12_
_Priority: SHOULD_
_Size: M_
<<<<<<< HEAD
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
