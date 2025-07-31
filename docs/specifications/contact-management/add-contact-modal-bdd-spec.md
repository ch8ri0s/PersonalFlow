# Add Contact Modal - Unified Contact Creation Interface

## Feature Overview

### Business Value
- **Purpose**: Provide a unified, intelligent modal for creating and editing contacts across all entry points in the application
- **User Problem**: Users need a consistent, efficient way to add contacts with smart deduplication, validation, and enrichment capabilities
- **Business Impact**: 
  - Reduce duplicate contacts by 85% through LLM-powered detection
  - Decrease contact creation time by 50% with smart prefilling
  - Improve data quality with real-time validation and enrichment
  - Increase contact completeness by 40% through intuitive multi-field interface

### Feature Description
The Add Contact Modal is a responsive, multi-column interface that serves as the single point of contact creation throughout PersonalFlow CRM. It features intelligent deduplication using LLM technology, real-time validation, drag-and-drop field reordering, and automatic enrichment from email domains and LinkedIn. The modal adapts to different contexts (new contact, edit, quick add) while maintaining a consistent user experience aligned with Attio CRM and Stripe's design principles.

The modal implements a sophisticated deduplication system powered by a configurable LLM prompt, ensuring near-zero duplicate entries while intelligently handling variations in names, phone formats, and email addresses. It seamlessly integrates with Gmail suggestions and LinkedIn data, providing a frictionless contact creation experience.

## Acceptance Criteria

### Functional Requirements
1. Modal must be accessible from main navigation, contact list, Gmail suggestions, and LinkedIn integration
2. Support three modes: Create New, Edit Existing, and Quick Add with prefilled data
3. First name and last name are always required fields
4. Support multiple entries for phone numbers, emails, and meeting IDs with drag-and-drop reordering
5. First entry in multi-value fields is marked as primary
6. Company field provides autocomplete from existing companies or inline creation
7. LLM-based deduplication with configurable prompt via settings
8. Real-time validation with inline error messages
9. Support for light and dark mode with smooth transitions
10. Auto-save draft functionality to prevent data loss
11. "Add another contact" checkbox to keep modal open after save

### Non-Functional Requirements
1. Modal render time must be under 200ms
2. Field validation response time under 100ms
3. Deduplication check completes within 500ms
4. Drag-and-drop reordering must feel instantaneous (<50ms)
5. Support for screen readers and keyboard navigation (WCAG 2.1 AA)
6. Responsive design working from 320px mobile to 4K displays
7. Memory efficient with large contact lists (10k+ companies for autocomplete)

## User Personas

### Primary User: Sales Manager (Alex)
- **Goal**: Quickly add new leads and contacts from various sources
- **Pain Point**: Manually checking for duplicates and incomplete contact information
- **Usage Pattern**: Adds 20-30 contacts daily, often from Gmail and LinkedIn
- **Success Metric**: 90% of contacts added without duplicates, 80% with complete information

### Secondary User: Relationship Manager (Diana)
- **Goal**: Maintain accurate, detailed contact records with full context
- **Pain Point**: Inconsistent data formats and missing relationship connections
- **Usage Pattern**: Carefully curates contact information, values enrichment features
- **Success Metric**: 95% of contacts have company relationships, standardized formats

### Tertiary User: Executive Assistant (Marcus)
- **Goal**: Bulk import contacts from events and meetings efficiently
- **Pain Point**: Time-consuming manual entry of multiple contacts
- **Usage Pattern**: Uses quick add and "add another" feature frequently
- **Success Metric**: Add 50+ contacts in under 15 minutes with high accuracy

## Feature: Add Contact Modal

### Background
```gherkin
Background:
  Given I am logged into PersonalFlow CRM
  And I have access to the Contacts module
  And the application theme is set to "light" or "dark" mode
  And the LLM deduplication service is configured
```

### Modal Access and States

#### Scenario: Opening modal from main navigation
```gherkin
Scenario: Access Add Contact from main navigation
  Given I am on any page in the application
  When I click the "+" button in the main navigation
  And I select "New Contact" from the dropdown
  Then the Add Contact Modal opens in "create" mode
  And all fields are empty except for defaults
  And the modal title shows "Add New Contact"
  And the primary action button shows "Create Contact"
```

#### Scenario: Opening modal from contact list
```gherkin
Scenario: Quick add from contact list
  Given I am viewing the contacts list
  When I click the "Add Contact" button
  Then the Add Contact Modal opens immediately
  And the focus is set to the first name field
  And the modal has a subtle slide-up animation
  And the background is dimmed with blur effect
```

#### Scenario: Opening modal from Gmail suggestion
```gherkin
Scenario: Prefilled modal from Gmail suggestion
  Given I am viewing Gmail contact suggestions
  And I see a suggestion for "sarah.chen@techcorp.com"
  When I click "Add to Contacts" on the suggestion
  Then the Add Contact Modal opens in "quick add" mode
  And fields are prefilled:
    | Field | Value | Source |
    | First Name | Sarah | Parsed from email |
    | Last Name | Chen | Parsed from email |
    | Email 1 | sarah.chen@techcorp.com | Gmail data |
    | Company | TechCorp | Domain extraction |
  And the modal shows a badge "Via Gmail"
  And the email field is marked as verified
```

### Core Contact Fields

#### Scenario: Entering required fields
```gherkin
Scenario: Fill in required contact information
  Given the Add Contact Modal is open
  And I see the multi-column layout:
    | Section | Fields |
    | Basic Information | First Name*, Last Name* |
    | Contact Methods | Emails, Phone Numbers |
    | Professional | Company, LinkedIn URL |
    | Communication | Meeting IDs, Notes |
  When I type "John" in the first name field
  Then the placeholder text "First name" moves to the field label
  And the field border highlights in the primary color
  When I tab to the last name field
  And I type "Smith"
  Then both required field indicators (red asterisks) turn green
  And the "Create Contact" button becomes enabled
```

#### Scenario: Real-time field validation
```gherkin
Scenario: Validate fields as user types
  Given I am in the Add Contact Modal
  When I type "john@" in an email field
  Then I see no error (partial entry)
  When I complete it as "john@invalid"
  Then I see an inline error "Please enter a valid email address"
  And the field border turns red
  When I correct it to "john@example.com"
  Then the error disappears immediately
  And I see a green checkmark indicating valid input
  And the domain "example.com" is extracted for company suggestion
```

### Multi-Value Fields Management

#### Scenario: Adding multiple phone numbers
```gherkin
Scenario: Manage multiple phone numbers with drag-and-drop
  Given I have entered one phone number "+1-555-0123"
  When I click "Add phone number"
  Then a new phone field appears below with smooth animation
  When I enter "+44 20 7946 0958" in the second field
  Then it's automatically formatted as "+44 20 7946 0958"
  And stored internally as "+442079460958" (E.164)
  And I see drag handles (⋮⋮) on the left of each phone field
  When I drag the second phone above the first
  Then the fields reorder with a smooth transition
  And the second phone is now marked as "Primary"
  And the order is preserved when saving
```

#### Scenario: Email management with primary designation
```gherkin
Scenario: Set primary email through reordering
  Given I have added three email addresses:
    | Order | Email | Status |
    | 1 | work@company.com | Primary |
    | 2 | personal@gmail.com | |
    | 3 | alternate@yahoo.com | |
  When I drag "personal@gmail.com" to the first position
  Then the emails reorder to:
    | Order | Email | Status |
    | 1 | personal@gmail.com | Primary |
    | 2 | work@company.com | |
    | 3 | alternate@yahoo.com | |
  And I see a subtle toast "personal@gmail.com set as primary"
```

### Company Field and Relationships

#### Scenario: Company autocomplete
```gherkin
Scenario: Select existing company with autocomplete
  Given the system has these companies:
    | Name | Domain | Employees |
    | Acme Corp | acme.com | 500 |
    | Acme Industries | acme-ind.com | 50 |
    | Ace Ventures | aceventures.com | 200 |
  When I type "Ac" in the company field
  Then I see an autocomplete dropdown with:
    | Company | Preview |
    | Acme Corp | acme.com • 500 employees |
    | Acme Industries | acme-ind.com • 50 employees |
    | Ace Ventures | aceventures.com • 200 employees |
  And results are sorted by relevance and size
  When I select "Acme Corp"
  Then the field shows "Acme Corp"
  And a relationship will be created on save
```

#### Scenario: Create new company inline
```gherkin
Scenario: Add new company while creating contact
  Given I type "NewStartup Inc" in the company field
  And no matching company exists
  When I see the autocomplete dropdown
  Then the first option shows:
    """
    Create company "NewStartup Inc"
    + Add company
    """
  When I select this option
  Then the company field shows "NewStartup Inc"
  And I see a "Title at NewStartup Inc" field appear
  When I enter "CTO" in the title field
  And save the contact
  Then both the contact and company are created
  And an employment relationship is established
```

### Meeting IDs Section

#### Scenario: Add multiple meeting IDs
```gherkin
Scenario: Manage video conferencing IDs
  Given I am in the Communication section
  When I click "Add meeting ID"
  Then I see a row with:
    | Platform Dropdown | ID Field | Drag Handle |
    | [Select platform] | Meeting ID | ⋮⋮ |
  When I select "Zoom" from the dropdown
  And enter "123-456-7890"
  Then the ID is validated for Zoom format
  When I add another meeting ID
  And select "Google Meet"
  And enter "abc-defg-hij"
  Then I have two meeting IDs that can be reordered
  And the first one is marked as primary
```

### Deduplication with LLM

#### Scenario: Detect exact duplicate
```gherkin
Scenario: Prevent exact duplicate contact
  Given these contacts exist in the system:
    | First Name | Last Name | Email |
    | Jane | Doe | jane.doe@example.com |
  When I enter:
    | Field | Value |
    | First Name | Jane |
    | Last Name | Doe |
    | Email | jane.doe@example.com |
  And I click "Create Contact"
  Then the LLM deduplication runs
  And I see a modal:
    """
    Duplicate Contact Detected
    
    This contact already exists:
    Jane Doe
    jane.doe@example.com
    
    [View Existing Contact] [Cancel]
    """
  When I click "View Existing Contact"
  Then the modal closes
  And I'm taken to Jane Doe's contact page
```

#### Scenario: Detect near duplicate with merge option
```gherkin
Scenario: Intelligent near-duplicate detection
  Given a contact exists:
    | First Name | Last Name | Email | Phone |
    | Jonathan | Smith | jon@company.com | +1-555-0100 |
  When I try to create:
    | First Name | Last Name | Email | Phone |
    | Jon | Smith | jonathan.smith@company.com | 555.0100 |
  Then the LLM detects similarity based on:
    | Check | Match Type |
    | Name similarity | Jon ≈ Jonathan |
    | Same last name | Exact |
    | Email pattern | Similar structure |
    | Phone number | Same (different format) |
  And shows a merge suggestion:
    """
    Possible Duplicate Detected
    
    This might be the same person as:
    Jonathan Smith (jon@company.com)
    
    New information to add:
    • Email: jonathan.smith@company.com
    
    [Merge Contacts] [Create Separate] [Cancel]
    """
```

#### Scenario: Configure LLM deduplication prompt
```gherkin
Scenario: Update deduplication sensitivity
  Given I am in Settings > Contact Management
  When I click "Configure Duplicate Detection"
  Then I see the LLM prompt editor:
    """
    Current Prompt:
    Analyze these contacts for duplicates considering:
    - Name variations (nicknames, abbreviations)
    - Phone number formatting differences
    - Email address patterns
    - Company relationships
    
    Return confidence score (0-100) and reasoning.
    """
  When I add "- Consider middle names and initials"
  And click "Save & Test"
  Then I can test with sample data
  And see the detection results
  And the new prompt is used for all future checks
```

### UI/UX Behaviors

#### Scenario: Responsive layout adaptation
```gherkin
Scenario: Modal adapts to screen size
  Given I open the Add Contact Modal on desktop (1920px)
  Then I see a 3-column layout:
    | Column 1 | Column 2 | Column 3 |
    | Basic Info | Contact Methods | Professional/Notes |
  When I resize to tablet (768px)
  Then the layout changes to 2 columns
  When I resize to mobile (375px)
  Then all sections stack in a single column
  And the action buttons stick to the bottom
  And scrolling is enabled for the content area
```

#### Scenario: Dark mode support
```gherkin
Scenario: Seamless theme switching
  Given I have the app in dark mode
  When I open the Add Contact Modal
  Then I see:
    | Element | Dark Mode Style |
    | Background | #1a1a1a with 0.9 opacity |
    | Modal | #2d2d2d with subtle shadow |
    | Input fields | #3a3a3a with #888 borders |
    | Text | #ffffff for content |
    | Placeholders | #666666 for hints |
  And all transitions are smooth (300ms)
  And there's no flash of light theme
```

### Success and Persistence

#### Scenario: Successfully create contact
```gherkin
Scenario: Create contact with success feedback
  Given I have filled all required fields
  And no duplicates are detected
  When I click "Create Contact"
  Then I see a loading state on the button
  And the contact is saved within 500ms
  And a success toast appears:
    """
    ✓ Contact created successfully
    John Smith added to contacts
    """
  And the modal closes with fade animation
  And I'm on the contacts list
  And the new contact appears at the top
```

#### Scenario: Add another contact
```gherkin
Scenario: Keep modal open for multiple entries
  Given I am creating a contact
  When I check "Add another contact" checkbox
  And click "Create Contact"
  Then the contact is saved
  And success message shows briefly
  But the modal remains open
  And all fields are cleared
  And focus returns to first name field
  And the checkbox remains checked
  And I see "Contact 2 of batch" indicator
```

### Error Handling

#### Scenario: Network error during save
```gherkin
Scenario: Handle save failure gracefully
  Given I have filled the contact form
  When I click "Create Contact"
  And the network request fails
  Then I see an error message:
    """
    Unable to save contact
    Please check your connection and try again
    
    [Retry] [Save Draft] [Cancel]
    """
  When I click "Save Draft"
  Then the form data is saved locally
  And I see "Draft saved locally"
  And the modal closes
  And a draft indicator appears in the contact list
```

#### Scenario: Validation prevents submission
```gherkin
Scenario: Show validation summary
  Given I try to submit with errors:
    | Field | Error |
    | Last Name | Required field |
    | Email | Invalid format |
    | Phone | Invalid country code |
  When I click "Create Contact"
  Then the form scrolls to the first error
  And each field shows its inline error
  And I see a summary: "Please fix 3 errors before saving"
  And the button shakes briefly (micro-interaction)
```

### Integration Features

#### Scenario: Gmail enhancement
```gherkin
Scenario: Enhance contact from Gmail data
  Given I created a contact from Gmail with email "ceo@techstartup.com"
  And the company field shows "TechStartup" (from domain)
  When the Gmail integration finds additional data:
    | Data | Source |
    | Full name in signature | Email signature |
    | Phone in signature | Email signature |
    | Recent email count | 15 emails |
  Then I see an enhancement suggestion:
    """
    Additional information found from Gmail:
    • Phone: +1-555-0200
    • Recent activity: 15 emails
    
    [Apply All] [Review Each] [Dismiss]
    """
```

#### Scenario: LinkedIn enrichment trigger
```gherkin
Scenario: Enrich via LinkedIn URL
  Given I have entered a LinkedIn URL
  When I blur the LinkedIn field
  And the URL is valid (linkedin.com/in/username)
  Then I see "Fetch LinkedIn data?" tooltip
  When I click "Fetch"
  Then a loading indicator appears
  And if data is found:
    | Field | Enriched Value |
    | Company | Current company from LinkedIn |
    | Title | Current title |
    | Profile Photo | LinkedIn photo URL |
  Then fields are highlighted with "From LinkedIn" badge
  And I can accept or modify each value
```

## Technical Implementation Notes

### Architecture
```typescript
// Modal state management
interface ContactModalState {
  mode: 'create' | 'edit' | 'quick-add';
  formData: ContactFormData;
  validation: ValidationState;
  duplicateCheck: DuplicateCheckResult;
  isDirty: boolean;
  isSubmitting: boolean;
}

// Deduplication service
interface DeduplicationService {
  checkDuplicate(contact: ContactData): Promise<DuplicateResult>;
  updatePrompt(newPrompt: string): Promise<void>;
  mergeSuggestions(existing: Contact, new: ContactData): MergeOptions;
}

// Real-time validation
const validators = {
  email: (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  phone: (value: string) => parsePhoneNumber(value, 'E.164'),
  linkedin: (value: string) => /linkedin\.com\/in\/[\w-]+/.test(value),
  required: (value: string) => value.trim().length > 0
};
```

### Component Structure
```typescript
// Modal component hierarchy
<AddContactModal>
  <ModalHeader />
  <ModalBody>
    <BasicInfoSection>
      <TextField name="firstName" required />
      <TextField name="lastName" required />
    </BasicInfoSection>
    <ContactMethodsSection>
      <MultiValueField type="email" />
      <MultiValueField type="phone" />
    </ContactMethodsSection>
    <ProfessionalSection>
      <CompanyAutocomplete />
      <TextField name="linkedinUrl" />
    </ProfessionalSection>
    <CommunicationSection>
      <MeetingIDManager />
      <TextArea name="notes" />
    </CommunicationSection>
  </ModalBody>
  <ModalFooter>
    <AddAnotherCheckbox />
    <CancelButton />
    <SaveButton />
  </ModalFooter>
</AddContactModal>
```

### Drag and Drop Implementation
```typescript
// Framer Motion for drag and drop
import { Reorder } from "framer-motion";

function MultiValueField({ items, onReorder }) {
  return (
    <Reorder.Group values={items} onReorder={onReorder}>
      {items.map((item, index) => (
        <Reorder.Item key={item.id} value={item}>
          <DragHandle />
          <Input value={item.value} />
          {index === 0 && <PrimaryBadge />}
        </Reorder.Item>
      ))}
    </Reorder.Group>
  );
}
```

### Performance Optimizations
1. **Lazy load company autocomplete data**: Load on first focus
2. **Debounce validation**: 300ms delay for expensive checks
3. **Virtual scrolling**: For large autocomplete lists
4. **Memoize LLM calls**: Cache duplicate checks for 5 minutes
5. **Progressive enhancement**: Basic form works without JS
6. **Code splitting**: Load enrichment features on demand

## Testing Strategy

### Unit Tests
```typescript
describe('Contact Form Validation', () => {
  it('should validate email format in real-time');
  it('should format phone numbers to E.164');
  it('should detect duplicate contacts via LLM');
  it('should handle required field validation');
  it('should manage multi-value field state');
});

describe('Drag and Drop', () => {
  it('should reorder items on drag');
  it('should update primary designation');
  it('should maintain form state during reorder');
  it('should provide keyboard alternative');
});
```

### Integration Tests
```typescript
describe('Contact Creation Flow', () => {
  it('should create contact from Gmail suggestion');
  it('should merge duplicate contacts');
  it('should enrich from LinkedIn URL');
  it('should handle network failures gracefully');
  it('should persist draft on modal close');
});
```

### E2E Tests
```typescript
describe('Add Contact Modal E2E', () => {
  it('should complete full contact creation flow');
  it('should handle batch contact creation');
  it('should work across all breakpoints');
  it('should maintain theme consistency');
  it('should integrate with external services');
});
```

## Monitoring and Analytics

### Key Metrics
1. **Modal Load Time**: Target < 200ms
2. **Form Completion Rate**: Track field-by-field
3. **Duplicate Prevention Rate**: % caught by LLM
4. **Enrichment Success Rate**: Gmail and LinkedIn
5. **Error Rate**: Validation and network failures
6. **Time to Complete**: Average form fill time
7. **Batch Creation Usage**: % using "add another"

### Analytics Events
```typescript
// Track user interactions
analytics.track('contact_modal_opened', { 
  source: 'navigation' | 'contact_list' | 'gmail' | 'linkedin',
  mode: 'create' | 'edit' | 'quick_add'
});

analytics.track('contact_created', {
  fields_filled: ['firstName', 'lastName', 'email', ...],
  enrichment_used: boolean,
  duplicates_prevented: boolean,
  time_to_complete: seconds,
  validation_errors: count
});

analytics.track('duplicate_detected', {
  detection_confidence: 0-100,
  user_action: 'merge' | 'create_separate' | 'cancel',
  llm_response_time: ms
});
```

### Success Indicators
- 95% form completion rate
- <5% duplicate contact creation
- 80% of contacts have company relationships
- 70% use enrichment features
- <2% validation error rate on submit
- Average completion time under 30 seconds

## Security Considerations

### Data Protection
- Sanitize all inputs before LLM processing
- Encrypt contact data in transit
- No sensitive data in analytics
- Audit log for all contact modifications
- GDPR-compliant data handling

### Integration Security
- OAuth tokens for Gmail stored securely
- LinkedIn scraping respects robots.txt
- Rate limiting on enrichment APIs
- Validate all external data
- Sandbox LLM prompts execution

## Future Enhancements

### Phase 2 (Q2 2025)
1. **Bulk Import**: CSV upload with mapping
2. **Smart Templates**: Role-based field presets
3. **Voice Input**: Dictate contact information
4. **OCR Business Cards**: Camera/upload integration
5. **Custom Fields**: User-defined properties

### Phase 3 (Q3 2025)
1. **AI Auto-Complete**: Predict field values
2. **Relationship Mapping**: Visual connection builder
3. **Social Enrichment**: Twitter, Facebook data
4. **Team Mentions**: Tag team members
5. **Contact Scoring**: Automatic importance rating

### Phase 4 (Q4 2025)
1. **Workflow Triggers**: Actions on contact creation
2. **Advanced Merge**: Multi-contact consolidation
3. **API Webhooks**: External system sync
4. **Mobile App**: Native modal experience
5. **Batch Operations**: Edit multiple contacts

## Glossary

- **Primary Field**: First entry in multi-value fields (email, phone)
- **E.164**: International phone number format (+1234567890)
- **LLM Deduplication**: AI-powered duplicate detection
- **Quick Add**: Prefilled modal from integrations
- **Enrichment**: Automatic data population from external sources
- **Company Relationship**: Link between contact and company entities
- **Drag Handle**: UI element (⋮⋮) for reordering items
- **Toast Notification**: Temporary success/error message
- **Modal State**: Current mode and data of the modal
- **Field Validation**: Real-time input checking

---

*Last Updated: January 2025*  
*Version: 1.0.0*  
*Status: Ready for Implementation*

## Change Log
- v1.0.0 (Jan 2025) - Initial specification created
