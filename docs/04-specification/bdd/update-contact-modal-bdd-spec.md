# Update Contact Modal - Unified Contact Editing Interface

## Feature Overview

### Business Value
- **Purpose**: Provide a unified, intelligent modal for editing existing contacts with validation consistency, deduplication prevention, and enrichment capabilities
- **User Problem**: Users need a consistent way to update contact information without creating duplicates or losing data integrity
- **Business Impact**: 
  - Maintain data consistency across all contact updates
  - Prevent data corruption through validation
  - Reduce editing time by 40% with smart field management
  - Increase data completeness through guided enrichment

### Feature Description
The Update Contact Modal extends the Add Contact Modal with edit-specific functionality while maintaining complete consistency in validation, field management, and user experience. It supports partial updates, field comparison with existing data, and intelligent merge suggestions when conflicts arise. The modal preserves all modern UI patterns including drag-and-drop reordering, real-time validation, and enrichment capabilities.

The modal seamlessly handles both simple edits and complex updates involving contact method changes, company relationships, and enrichment data integration. It maintains audit trails for changes and supports rollback functionality.

## Acceptance Criteria

### Functional Requirements
1. Modal must maintain all capabilities of the Add Contact Modal
2. Support edit mode with pre-populated fields from existing contact data
3. Preserve original data structure while allowing modifications
4. Show visual indicators for modified fields
5. Support partial updates (only changed fields are submitted)
6. Handle contact method updates with proper primary designation
7. Maintain company relationships and handle company changes
8. Support enrichment overlay on existing data
9. Provide change preview before saving
10. Handle concurrent edit detection and resolution

### Non-Functional Requirements
1. Modal render time with existing data must be under 250ms
2. Field population and validation response time under 100ms
3. Change detection and preview generation under 200ms
4. Support for rollback and draft functionality
5. Maintain accessibility standards (WCAG 2.1 AA)
6. Responsive design consistency with Add Contact Modal
7. Memory efficient handling of contact history

## User Personas

### Primary User: Sales Manager (Alex)
- **Goal**: Quickly update contact information as relationships evolve
- **Pain Point**: Losing context of previous data when making updates
- **Usage Pattern**: Updates 10-15 contacts daily with new information
- **Success Metric**: 95% of updates completed without data loss

### Secondary User: Relationship Manager (Diana)  
- **Goal**: Maintain accurate, detailed contact records with full change history
- **Pain Point**: Understanding what changed and when in contact records
- **Usage Pattern**: Careful updates with comparison to previous values
- **Success Metric**: 100% change tracking with clear audit trail

### Tertiary User: Data Manager (Sarah)
- **Goal**: Bulk update contacts while maintaining data integrity
- **Pain Point**: Inconsistent data formats after updates
- **Usage Pattern**: Systematic updates with validation enforcement
- **Success Metric**: Zero data corruption incidents, 95% validation compliance

## Feature: Update Contact Modal

### Background
```gherkin
Background:
  Given I am logged into PersonalFlow CRM
  And I have access to the Contacts module
  And an existing contact "Jane Smith" exists with:
    | Field | Value |
    | First Name | Jane |
    | Last Name | Smith |
    | Email | jane.smith@company.com |
    | Phone | +1-555-0100 |
    | Company | TechCorp |
    | LinkedIn | linkedin.com/in/janesmith |
```

### Modal Access and Pre-population

#### Scenario: Opening update modal from contact details
```gherkin
Scenario: Edit contact from details page
  Given I am viewing Jane Smith's contact details
  When I click the "Edit Contact" button
  Then the Update Contact Modal opens in "edit" mode
  And all fields are pre-populated with existing data:
    | Field | Value | Status |
    | First Name | Jane | Original |
    | Last Name | Smith | Original |
    | Email 1 | jane.smith@company.com | Primary, Original |
    | Phone 1 | +1-555-0100 | Primary, Original |
    | Company | TechCorp | Original |
    | LinkedIn | linkedin.com/in/janesmith | Original |
  And the modal title shows "Update Contact - Jane Smith"
  And the primary action button shows "Save Changes"
```

#### Scenario: Opening modal from contact list quick action
```gherkin
Scenario: Quick edit from contact list
  Given I am viewing the contacts list
  And I see Jane Smith in the list
  When I click the edit icon next to her name
  Then the Update Contact Modal opens immediately
  And fields are pre-populated with her current data
  And the focus is set to the first name field
  And I see a "Last updated: 2 days ago" indicator
```

### Field Modification and Change Tracking

#### Scenario: Modifying basic information with change indicators
```gherkin
Scenario: Update basic contact information
  Given the Update Contact Modal is open for Jane Smith
  When I change the first name from "Jane" to "Jane Marie"
  Then I see visual indicators showing the change:
    | Field | Original | New | Indicator |
    | First Name | Jane | Jane Marie | Modified (orange highlight) |
  And the field shows both old and new values on hover
  And the "Save Changes" button is enabled
  And I see "1 field modified" in the modal header
```

#### Scenario: Real-time validation with existing data context
```gherkin
Scenario: Validate changes against existing data
  Given I am editing Jane Smith's contact
  When I change her email to "invalid-email"
  Then I see an inline error "Please enter a valid email address"
  And the field shows the validation error
  When I change it to "jane.marie@company.com"
  Then the validation passes
  And I see a preview: "Email will change from jane.smith@company.com to jane.marie@company.com"
  And the duplicate detection runs in the background
```

### Multi-Value Field Management in Edit Mode

#### Scenario: Editing existing contact methods
```gherkin
Scenario: Modify existing email addresses
  Given Jane Smith has these email addresses:
    | Order | Email | Status |
    | 1 | jane.smith@company.com | Primary |
    | 2 | j.smith@personal.com | Secondary |
  When I open the Update Contact Modal
  Then I see both emails with drag handles
  When I change the primary email to "jane.marie@company.com"
  Then I see a change indicator on that field
  When I drag the personal email to first position
  Then the order changes to:
    | Order | Email | Status |
    | 1 | j.smith@personal.com | Primary, Modified |
    | 2 | jane.marie@company.com | Modified |
  And I see "2 fields modified" indicator
```

#### Scenario: Adding new contact methods to existing contact
```gherkin
Scenario: Add new phone number to existing contact
  Given Jane Smith has one phone number "+1-555-0100"
  When I click "Add phone number"
  Then a new phone field appears
  When I enter "+44-20-7946-0958"
  Then it's validated and formatted
  And I see the change preview:
    """
    Changes to Phone Numbers:
    • Existing: +1-555-0100 (Primary)
    • New: +44-20-7946-0958 (Secondary)
    """
  And the new phone is marked as "Added" with green indicator
```

### Company and Relationship Updates

#### Scenario: Updating company relationship
```gherkin
Scenario: Change contact's company
  Given Jane Smith works at "TechCorp"
  When I change the company field to "InnovateCorp"
  And "InnovateCorp" exists in the system
  Then I see a change preview:
    """
    Company Change:
    From: TechCorp
    To: InnovateCorp
    
    This will:
    • Update employment relationship
    • Preserve job title if specified
    • Update company-based enrichment data
    """
  When I save the changes
  Then the relationship is updated
  And the old TechCorp relationship is archived
  And the new InnovateCorp relationship is created
```

#### Scenario: Creating new company during contact update
```gherkin
Scenario: Add new company while updating contact
  Given I am editing Jane Smith
  When I change her company to "StartupXYZ" (new company)
  Then I see the autocomplete option:
    """
    Create company "StartupXYZ"
    + Add new company
    """
  When I select this option
  Then a job title field appears
  And I see a preview:
    """
    New Company Creation:
    • Company: StartupXYZ
    • Employee: Jane Smith
    • Relationship: Will be created on save
    """
```

### Enrichment Integration in Edit Mode

#### Scenario: Applying enrichment to existing contact
```gherkin
Scenario: Enrich existing contact with LinkedIn data
  Given Jane Smith's LinkedIn URL is outdated
  When I update it to her current LinkedIn profile
  And I click "Fetch LinkedIn data"
  Then I see an enrichment overlay:
    """
    LinkedIn Enrichment Available:
    
    Current Data → LinkedIn Data
    TechCorp → InnovateCorp (Current company)
    Software Engineer → Senior Software Engineer (Current title)
    No profile photo → [LinkedIn photo preview]
    
    [Apply All] [Review Each] [Skip]
    """
  When I click "Review Each"
  Then I can approve each change individually
  And see the impact of each enrichment
```

#### Scenario: Handling conflicting enrichment data
```gherkin
Scenario: Resolve conflicts between existing and enriched data
  Given Jane Smith has company "TechCorp" in our system
  And LinkedIn shows "InnovateCorp" as current company
  When I apply LinkedIn enrichment
  Then I see a conflict resolution dialog:
    """
    Data Conflict Detected:
    
    Field: Company
    Our Data: TechCorp (Last updated: 1 week ago)
    LinkedIn: InnovateCorp (Profile updated: 2 days ago)
    
    Which data is more accurate?
    [Keep Ours] [Use LinkedIn] [Manual Entry]
    """
  When I select "Use LinkedIn"
  Then the company field is updated
  And the change is marked as "From LinkedIn enrichment"
```

### Change Preview and Confirmation

#### Scenario: Review changes before saving
```gherkin
Scenario: Preview all changes before submission
  Given I have made multiple changes to Jane Smith:
    | Field | Original | New | Type |
    | First Name | Jane | Jane Marie | Modified |
    | Email | jane.smith@company.com | jane.marie@company.com | Modified |
    | Phone | +1-555-0100 | +1-555-0100 | Unchanged |
    | Company | TechCorp | InnovateCorp | Modified |
    | LinkedIn | old-profile | new-profile | Modified |
  When I click "Save Changes"
  Then I see a change preview modal:
    """
    Review Changes for Jane Smith
    
    4 fields will be updated:
    ✓ First Name: Jane → Jane Marie
    ✓ Email: jane.smith@company.com → jane.marie@company.com
    ✓ Company: TechCorp → InnovateCorp
    ✓ LinkedIn: [profile links]
    
    1 field unchanged:
    • Phone: +1-555-0100
    
    [Confirm Changes] [Back to Edit] [Cancel]
    """
```

### Error Handling and Validation

#### Scenario: Handle validation errors during update
```gherkin
Scenario: Prevent invalid updates
  Given I am editing Jane Smith
  When I clear the last name field (required)
  And try to save
  Then I see validation errors:
    | Field | Error |
    | Last Name | This field is required |
  And the modal scrolls to the first error
  And the save button is disabled
  And I see "Please fix 1 error before saving"
  When I restore the last name
  Then validation passes immediately
  And the save button is re-enabled
```

#### Scenario: Handle duplicate detection during update
```gherkin
Scenario: Detect potential duplicate after edit
  Given I am editing Jane Smith
  When I change her email to "john.doe@company.com"
  And "John Doe" already exists with that email
  Then the duplicate detection runs
  And I see a warning:
    """
    Potential Duplicate Detected
    
    This email belongs to:
    John Doe (john.doe@company.com)
    
    Are you sure Jane Smith should have this email?
    This might create a duplicate contact.
    
    [Continue Anyway] [Review Contact] [Cancel Change]
    """
```

### Concurrent Edit Detection

#### Scenario: Handle concurrent edits by different users
```gherkin
Scenario: Detect and resolve concurrent modifications
  Given I am editing Jane Smith's contact
  And another user updates her phone number
  When I try to save my changes
  Then I see a conflict notification:
    """
    Contact Updated by Another User
    
    Jane Smith was modified by Sarah Wilson 2 minutes ago
    
    Their changes:
    • Phone: +1-555-0100 → +1-555-0200
    
    Your changes:
    • Email: jane.smith@company.com → jane.marie@company.com
    
    [Merge Changes] [Overwrite Their Changes] [Reload and Start Over]
    """
  When I click "Merge Changes"
  Then both sets of changes are combined
  And I see a final review before saving
```

### Success and Persistence

#### Scenario: Successfully update contact
```gherkin
Scenario: Complete contact update with success feedback
  Given I have made valid changes to Jane Smith
  When I confirm the changes
  Then I see a loading state
  And the contact is updated within 500ms
  And I see a success toast:
    """
    ✓ Contact updated successfully
    Jane Marie Smith • 4 fields updated
    """
  And the modal closes with fade animation
  And I return to the updated contact details
  And I see the new information reflected
  And the "Last updated" timestamp is current
```

### Audit Trail and History

#### Scenario: Track change history
```gherkin
Scenario: Maintain audit trail of changes
  Given I have updated Jane Smith's contact
  When I view her contact details
  Then I see a "Recent Changes" section:
    """
    Updated 5 minutes ago by Alex Johnson
    • First Name: Jane → Jane Marie  
    • Email: jane.smith@company.com → jane.marie@company.com
    • Company: TechCorp → InnovateCorp
    
    [View Full History] [Revert Changes]
    """
  When I click "View Full History" 
  Then I see a complete timeline of all changes
  With timestamps, users, and change details
```

## Technical Implementation Notes

### Shared Component Architecture
```typescript
// Shared validation and form logic
interface SharedContactFormProps {
  mode: 'create' | 'edit';
  initialData?: Partial<ContactFormData>;
  onSubmit: (data: ContactFormData, changes?: FieldChanges) => Promise<void>;
  enableChangeTracking?: boolean;
}

// Change tracking for edit mode
interface FieldChange {
  field: string;
  originalValue: any;
  newValue: any;
  changeType: 'modified' | 'added' | 'removed';
}

interface FieldChanges {
  changes: FieldChange[];
  modifiedCount: number;
  addedCount: number;
  removedCount: number;
}
```

### Shared Validation Utilities
```typescript
// Unified validation rules
export const contactValidationRules = {
  firstName: {
    required: true,
    minLength: 1,
    maxLength: 50,
    pattern: /^[a-zA-Z\s'-]+$/
  },
  lastName: {
    required: true,
    minLength: 1,
    maxLength: 50,
    pattern: /^[a-zA-Z\s'-]+$/
  },
  email: {
    required: false,
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    maxLength: 254
  },
  phone: {
    required: false,
    validator: (value: string) => parsePhoneNumber(value, 'E.164')
  }
};

// Change detection utility
export const detectChanges = (original: ContactFormData, current: ContactFormData): FieldChanges => {
  // Implementation for deep field comparison
};
```

### Component Integration Strategy
```typescript
// Unified modal component that handles both modes
<UnifiedContactModal
  mode={contact ? 'edit' : 'create'}
  initialData={contact}
  onSubmit={handleSubmit}
  enableChangeTracking={!!contact}
  enableConcurrentEditDetection={!!contact}
  enrichmentSource="manual"
/>
```

## Testing Strategy

### Unit Tests
```typescript
describe('Update Contact Modal', () => {
  it('should pre-populate fields with existing contact data');
  it('should detect and highlight field changes');
  it('should validate changes with existing data context');
  it('should handle contact method modifications correctly');
  it('should track change history accurately');
  it('should detect concurrent edits');
});

describe('Shared Validation Logic', () => {
  it('should apply same validation rules in create and edit modes');
  it('should handle duplicate detection in both modes');
  it('should maintain validation state consistency');
});
```

### Integration Tests
```typescript
describe('Contact Modal Integration', () => {
  it('should maintain data integrity during updates');
  it('should handle company relationship changes');
  it('should integrate enrichment data correctly');
  it('should manage concurrent edit scenarios');
  it('should preserve contact method ordering');
});
```

## Success Indicators
- 100% validation rule consistency between create and edit modes
- 95% user satisfaction with update experience
- Zero data corruption incidents during updates
- 90% successful concurrent edit resolution
- <200ms change detection and preview generation
- 85% adoption of enrichment features during updates

## Security Considerations
- Audit all contact modifications with user attribution
- Validate all updates against user permissions
- Prevent unauthorized data disclosure in change previews
- Secure handling of enrichment data integration
- Rate limiting for concurrent edit detection

---

*Last Updated: January 2025*  
*Version: 1.0.0*  
*Status: Ready for Implementation*

## Change Log
- v1.0.0 (Jan 2025) - Initial specification based on Add Contact Modal