# US-019: Extract company from

## Story
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**As a** Sales Manager  
**I want to** extract company from  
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

### AC1: Email Domain Company Extraction
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I create a contact with a business email address (e.g., john@acmecorp.com)
- **When** the contact is saved
- **Then** the system should extract the potential company name from the domain within 2 seconds
- **And** common domain patterns should be recognized:
  - acmecorp.com → "Acme Corp" or "AcmeCorp"
  - microsoft.com → "Microsoft"
  - john-doe-consulting.com → "John Doe Consulting"
- **And** known domains should be matched to existing companies in the database
- **And** extraction should happen in the background without blocking contact creation

### AC2: Email Signature Company Extraction
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I create a contact with email content or signature information
- **When** company extraction runs
- **Then** the system should identify company names from signatures using patterns like:
  - "Best regards, John Smith, Senior Developer, Acme Corporation"
  - "John Smith | Acme Corp | 555-123-4567"
  - Company names in signature blocks
  - Email footer company information
- **And** extraction should use NLP/LLM processing when available
- **And** confidence scores should be assigned to extracted company names
- **And** multiple potential companies should be ranked by confidence

### AC3: Company Name Normalization and Matching
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** a company name has been extracted from contact data
- **When** the system processes the extracted name
- **Then** company names should be normalized to handle:
  - "Inc.", "LLC", "Corp", "Corporation" variations
  - Case variations (ACME vs Acme vs acme)
  - Common abbreviations and expansions
  - Punctuation and spacing differences
- **And** the system should check against existing companies for potential matches
- **And** fuzzy matching should detect similar company names (> 80% similarity)
- **And** exact matches should be linked immediately

### AC4: Company Creation Suggestion Workflow
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** no existing company matches the extracted company name
- **When** extraction is complete
- **Then** I should see a company creation suggestion:
  - "Create new company: [Extracted Name]"
  - Suggested company name (editable)
  - Industry suggestion if determinable
  - Option to "Skip" or "Create Company"
- **And** the suggestion should appear in a non-intrusive way (toast or expandable section)
- **And** I should be able to edit the suggested company name before creating
- **And** company creation should be optional and not block contact creation

### AC5: Multiple Company Candidates Handling
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** multiple potential companies are extracted from contact data
- **When** the extraction process completes
- **Then** up to 3 company candidates should be presented:
  - Ranked by confidence score (highest first)
  - Each showing the source of extraction (domain, signature, etc.)
  - Clear indication of confidence level (High, Medium, Low)
- **And** I should be able to:
  - Select one of the suggested companies
  - Create a new company with extracted name
  - Skip company association entirely
- **And** only the selected company should be associated with the contact

### AC6: Privacy-Compliant Extraction
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** company extraction is running
- **When** processing contact information
- **Then** extraction should:
  - Process data locally when possible (domain extraction, pattern matching)
  - Use LLM/cloud services only with user consent for advanced extraction
  - Clearly indicate when cloud processing is used
  - Allow users to disable cloud-based extraction in settings
- **And** no personal contact data should be sent to external services without explicit consent
- **And** extraction preferences should be configurable per user

### AC7: Extraction Performance and Reliability
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** company extraction is triggered
- **When** the extraction process runs
- **Then** the system should:
  - Complete domain-based extraction within 500ms
  - Complete signature/content extraction within 2 seconds
  - Show progress indicators for operations > 1 second
  - Never block contact creation due to extraction delays
- **And** if extraction fails or times out, contact creation should proceed normally
- **And** extraction should be retryable from the contact detail page

### AC8: Existing Company Association
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** a company is successfully extracted and matches an existing company
- **When** the match is confirmed (automatically or by user)
- **Then** the contact should be associated with the existing company
- **And** the contact should appear in the company's contact list
- **And** the company's contact count should be updated
- **And** any employment relationship metadata should be recorded (current employment)

### AC9: Extraction Result Display and Feedback
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** company extraction has completed
- **When** results are available
- **Then** extraction results should be displayed with:
  - Clear visual indicators of confidence (icons, colors)
  - Source of extraction (domain, signature, manual entry)
  - Action buttons (Accept, Edit, Skip, Create New)
  - Timestamp of extraction
- **And** if no company is found, a clear message: "No company information detected"
- **And** users should be able to manually trigger re-extraction if needed

### AC10: Error Handling and Fallback
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** company extraction encounters an error
- **When** the extraction process fails
- **Then** the system should:
  - Log the error with context (but not personal data)
  - Display a user-friendly message: "Company detection unavailable, you can manually add company information"
  - Provide manual company entry as fallback
  - Allow retry of extraction process
- **And** partial failures should not prevent the parts that work (e.g., domain extraction works but signature extraction fails)
- **And** network errors should not affect local domain-based extraction

<<<<<<< HEAD
<<<<<<< HEAD


=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
## Scenarios

- Extract company from email signature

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
**Completion**: 85%
**Last Updated**: 2025-09-13

### Implementation Details
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Backend**: CompanyExtractionService and CompanyLLMExtractionService fully implemented
- **Frontend**: Company extraction integrated into StreamlinedContactWorkflow
- **Database**: Company extraction and matching with proper indexing
- **Tests**: Company extraction service tests with multiple extraction scenarios

### Technical Debt & Issues
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- LLM extraction needs additional prompt tuning for edge cases
- Company normalization could benefit from expanded business entity suffix handling
- Background processing throttling needs optimization for large batches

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
