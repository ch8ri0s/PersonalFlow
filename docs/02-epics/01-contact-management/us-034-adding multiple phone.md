# US-034: Adding multiple phone

## Story
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**As a** Sales Manager  
**I want to** adding multiple phone  
**So that** efficiently manage contacts

## Context
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
This story is part of [EPIC-001](../../02-epics/epic-001-*.md)

Source specification: [add-contact-modal-bdd-spec.md](../../04-specifications/bdd/add-contact-modal-bdd-spec.md)

## Acceptance Criteria

### AC1: Add First Phone Number
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am creating or editing a contact
- **When** I add a phone number in the phone field
- **Then** the phone number should be validated in real-time
- **And** the system should accept various formats (see validation patterns)
- **And** the phone number should auto-format on blur to standard format
- **And** the first phone number should be marked as "Primary" by default

### AC2: Add Additional Phone Numbers
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I have entered one phone number
- **When** I click the "Add Phone Number" button or press Tab after the last phone field
- **Then** a new phone number input field should appear immediately below
- **And** the new field should include a type selector (Mobile, Work, Home, Other)
- **And** I should be able to add up to 5 phone numbers total
- **And** each additional field should have validation applied independently

### AC3: Phone Number Type Selection
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am adding multiple phone numbers
- **When** I select a type for each phone number
- **Then** the available types should be:
  - Mobile (default for first number)
  - Work
  - Home
  - Fax
  - Other
- **And** each type can only be assigned once per contact
- **And** if I try to use the same type twice, I should see: "This phone type is already used"
- **And** the primary phone number indicator should be clearly visible

### AC4: Phone Number Formatting and Validation
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I enter phone numbers in various formats
- **When** I input the numbers
- **Then** the system should accept and auto-format:
  - (555) 123-4567 → (555) 123-4567
  - 555-123-4567 → (555) 123-4567
  - 555.123.4567 → (555) 123-4567
  - 5551234567 → (555) 123-4567
  - +1 555 123 4567 → +1 (555) 123-4567
  - International: +44 20 1234 5678 (preserved format)
- **And** invalid formats should show error: "Please enter a valid phone number"
- **And** formatting should occur on field blur, not while typing

### AC5: Remove Phone Numbers
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I have multiple phone numbers entered
- **When** I click the remove button (×) next to a phone number
- **Then** that phone number field should be removed immediately
- **And** remaining phone numbers should maintain their types and order
- **And** if I remove the primary phone, the next phone should become primary
- **And** at least one phone number field should always remain available
- **And** confirmation should be required if the phone number contains data

### AC6: Primary Phone Number Management
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I have multiple phone numbers
- **When** I designate which phone is primary
- **Then** I should be able to click a "Set as Primary" option for any phone
- **And** only one phone can be primary at a time
- **And** the primary phone should be visually distinguished (e.g., star icon, bold text)
- **And** the primary phone should appear first in contact displays
- **And** the primary phone should be used for quick dial actions

### AC7: Duplicate Phone Number Prevention
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am entering multiple phone numbers
- **When** I enter a phone number that already exists for this contact
- **Then** I should see a warning: "This phone number is already added"
- **And** the duplicate number should be highlighted in yellow
- **And** I should be prevented from saving until duplicates are resolved
- **And** the system should detect duplicates even with different formatting

### AC8: Accessibility and Keyboard Navigation
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am using keyboard navigation or assistive technology
- **When** I interact with multiple phone fields
- **Then** I should be able to:
  - Tab through all phone fields in logical order
  - Use keyboard shortcuts to add/remove fields
  - Have each field properly labeled for screen readers
  - Access type selection via keyboard
- **And** field labels should be clear: "Phone 1 (Primary)", "Phone 2 (Work)", etc.
- **And** Remove buttons should have accessible labels: "Remove work phone"

### AC9: Form State and Data Persistence
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I have entered multiple phone numbers
- **When** validation errors occur or I navigate between form sections
- **Then** all entered phone numbers should be preserved
- **And** phone types and primary designations should be maintained
- **And** partially formatted phone numbers should retain user input until blur
- **And** the form should remember the number of phone fields I've added

### AC10: Mobile and Responsive Behavior
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am using a mobile device or narrow screen
- **When** I add multiple phone numbers
- **Then** phone number fields should:
  - Stack vertically for optimal mobile viewing
  - Have adequate spacing for touch interaction
  - Show type indicators clearly without truncation
  - Provide easy access to add/remove actions
- **And** mobile keyboards should switch to numeric input for phone fields
- **And** formatting should work appropriately for mobile input methods

<<<<<<< HEAD
<<<<<<< HEAD


=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
## Scenarios

- Adding multiple phone numbers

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
- Epic: [EPIC-001](../../02-epics/epic-001-*.md)
- BDD Spec: [Detailed Scenarios](../../04-specifications/bdd/add-contact-modal-bdd-spec.md)
- Design: [Figma](#) (placeholder)
- API Spec: [OpenAPI](#) (placeholder)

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
