# Gmail Integration - Contact Suggestions Feature

## Feature Overview

### Business Value
- **Purpose**: Automatically discover and suggest contacts from Gmail interactions to enrich the CRM database
- **User Problem**: Users miss adding important contacts they frequently communicate with, leading to incomplete relationship tracking
- **Business Impact**: 
  - Increase contact database completeness by 40%
  - Reduce manual data entry time by 60%
  - Improve relationship tracking accuracy

### Feature Description
The Gmail Contact Suggestions feature analyzes the user's Gmail inbox and calendar to identify frequent or recent contacts that aren't already in their CRM. It provides an intelligent, ranked list of suggestions with one-click addition capabilities, smart rejection handling, and privacy-first data processing.

## Acceptance Criteria

### Functional Requirements
1. System must scan Gmail and Calendar for contacts not already in CRM
2. Suggestions must be ranked by relevance (frequency, recency, importance)
3. Users can accept, reject, or blacklist suggestions
4. Previously rejected contacts should not reappear unless blacklist is reset
5. System must handle Gmail API rate limits gracefully
6. Integration must preserve user privacy - no external data sharing
7. Support for both personal and Google Workspace accounts

### Non-Functional Requirements
1. Suggestion refresh should complete within 10 seconds for up to 1000 emails
2. UI must remain responsive during background scanning
3. OAuth tokens must be securely stored in system keychain
4. System must handle OAuth token refresh automatically
5. Memory usage should not exceed 200MB during scanning
6. API calls must be optimized with batch requests

## User Personas

### Primary User: Sales Professional (Sarah)
- **Goal**: Capture all business contacts automatically from email interactions
- **Pain Point**: Manually entering contact details is time-consuming and error-prone
- **Usage Pattern**: Reviews suggestions weekly, bulk processes contacts
- **Success Metric**: 80% of suggested contacts are accepted

### Secondary User: Freelancer (Mike)
- **Goal**: Track client communications efficiently
- **Pain Point**: Missing important client contacts, losing track of prospects
- **Usage Pattern**: Reviews suggestions after each project
- **Success Metric**: Reduced time to build contact database by 70%

### Tertiary User: Executive (Jennifer)
- **Goal**: Maintain high-level relationship overview
- **Pain Point**: Too many low-value contacts cluttering the system
- **Usage Pattern**: Reviews only high-importance suggestions
- **Success Metric**: Quality over quantity - 95% relevance rate

## Feature: Gmail Contact Suggestions

### Background
```gherkin
Background:
  Given the user has a PersonalFlow CRM account
  And the Gmail API is properly configured in the system
  And the contact database is accessible
  And the user is on the Contacts page
```

### Authorization and Setup

#### Scenario: First-time Gmail authorization
```gherkin
Scenario: User authorizes Gmail access for the first time
  Given I have not previously connected Gmail
  And I navigate to Settings > Integrations
  When I click "Connect Gmail" button
  Then I am redirected to Google OAuth consent screen
  And I see the application name "PersonalFlow CRM"
  And I see permission requests for:
    | Permission | Reason |
    | Gmail (Read) | To analyze email interactions |
    | Calendar (Read) | To identify meeting participants |
    | Contacts (Read) | To match existing Google contacts |
  When I click "Allow" on the consent screen
  Then I am redirected back to PersonalFlow
  And I see "Gmail connected successfully" message
  And the connection status shows "Active"
  And the "Gmail Suggestions" tab appears in the Contacts page
```

#### Scenario: Authorization with 2FA enabled
```gherkin
Scenario: User with 2FA completes Gmail authorization
  Given I have 2FA enabled on my Google account
  When I authorize Gmail access
  And Google requests 2FA verification
  And I complete the 2FA challenge
  Then the authorization continues normally
  And I am redirected back to PersonalFlow
  And Gmail integration is successfully connected
```

### Core Functionality

#### Scenario: Refreshing Gmail suggestions
```gherkin
Scenario: Refresh suggestions to show new contacts
  Given I am on the Gmail Suggestions tab
  And it has been more than 1 hour since last refresh
  When I click the "Refresh" button
  Then I see a loading indicator "Scanning Gmail..."
  And the system scans up to 1000 recent emails
  And the system scans calendar events from the last 90 days
  And excludes contacts that are:
    | Condition | Example |
    | Already in CRM | existing@company.com |
    | In blacklist | rejected@spam.com |
    | No-reply addresses | noreply@service.com |
    | Mailing lists | newsletter@list.com |
  And shows up to 10 new suggestions
  And each suggestion displays:
    | Field | Description |
    | Name | Parsed from email or display name |
    | Email | Primary email address |
    | Interaction count | "15 emails" |
    | Last interaction | "2 days ago" |
    | Relevance score | High/Medium/Low indicator |
```

#### Scenario: Intelligent contact ranking
```gherkin
Scenario: System ranks suggestions by relevance
  Given the system has identified potential contacts:
    | Email | Emails Sent | Emails Received | Last Contact | Calendar Meetings |
    | ceo@client.com | 5 | 8 | Yesterday | 3 |
    | info@vendor.com | 1 | 20 | Last month | 0 |
    | colleague@company.com | 10 | 15 | Today | 5 |
  When suggestions are displayed
  Then they are ordered by relevance score considering:
    | Factor | Weight |
    | Recency | 30% |
    | Frequency | 30% |
    | Bidirectional communication | 20% |
    | Calendar meetings | 20% |
  And the order should be:
    | Position | Contact | Reason |
    | 1 | colleague@company.com | High frequency + meetings + recent |
    | 2 | ceo@client.com | Good balance of all factors |
    | 3 | info@vendor.com | Low engagement, mostly one-way |
```

### Contact Management

#### Scenario: Viewing detailed contact information
```gherkin
Scenario: Preview contact details before adding
  Given I see a contact suggestion for "John Smith <john@example.com>"
  When I click on the contact name
  Then a modal opens showing:
    | Section | Content |
    | Basic Info | Name, email, company (if detected) |
    | Interaction Summary | "23 emails exchanged over 2 months" |
    | Recent Emails | Subject lines of last 3 emails |
    | Calendar Events | "2 meetings in the past month" |
    | Suggested Tags | Based on email content analysis |
  And I see action buttons:
    | Button | Action |
    | Add to Contacts | Opens pre-filled add contact form |
    | Reject | Removes from suggestions |
    | Blacklist | Prevents future suggestions |
```

#### Scenario: Adding a suggested contact
```gherkin
Scenario: Successfully add a contact from suggestions
  Given I see a suggested contact "Sarah Johnson"
  When I click the "Add" button
  Then the Add Contact modal opens
  And it is prefilled with:
    | Field | Value | Source |
    | First Name | Sarah | Parsed from email |
    | Last Name | Johnson | Parsed from email |
    | Email | sarah@company.com | Email address |
    | Company | Company Inc | Email domain analysis |
    | Notes | Auto-suggested from Gmail | System generated |
  When I review and click "Save Contact"
  Then the contact is added to my contact list
  And it is removed from the Gmail suggestions
  And I see a toast notification "Contact added successfully"
  And I see a feedback prompt: "Was this suggestion helpful?" 
  And the prompt includes thumbs up/down buttons
```

#### Scenario: Bulk operations on suggestions
```gherkin
Scenario: Add multiple contacts at once
  Given I have 5 contact suggestions displayed
  When I select 3 contacts using checkboxes
  And I click "Add Selected (3)"
  Then a bulk add modal appears
  And I can review all 3 contacts
  And I can edit details for each contact
  When I click "Add All"
  Then all 3 contacts are added to my CRM
  And they are removed from suggestions
  And I see "3 contacts added successfully"
```

### Rejection and Blacklisting

#### Scenario: Rejecting a suggested contact
```gherkin
Scenario: Temporarily reject a contact suggestion
  Given I see a suggested contact "vendor@sales.com"
  And I don't want to add them now but might later
  When I click the "Not now" button
  Then the contact is removed from current suggestions
  And the contact is marked as "postponed"
  And they may appear in future suggestion refreshes
  And I see an "Undo" option for 5 seconds
```

#### Scenario: Blacklisting a contact permanently
```gherkin
Scenario: Permanently blacklist a contact
  Given I see a suggested contact "spam@unwanted.com"
  When I click the ❌ (blacklist) icon
  Then I see a confirmation dialog:
    """
    Blacklist this contact?
    spam@unwanted.com will never be suggested again.
    This action can be undone in settings.
    """
  When I confirm the blacklist action
  Then the contact is removed from suggestions
  And added to the permanent blacklist
  And will not appear in any future scans
  And I see "Contact blacklisted" notification
```

#### Scenario: Managing the blacklist
```gherkin
Scenario: Reset the Gmail suggestion blacklist
  Given I have blacklisted 15 contacts over time
  And I want to reconsider some of them
  When I navigate to Settings > Gmail Integration
  And I click "Manage Blacklist"
  Then I see a list of all blacklisted emails
  And I can:
    | Action | Result |
    | Remove individual entries | Contact can be suggested again |
    | Clear entire blacklist | All contacts can be suggested again |
    | Export blacklist | Download as CSV |
  When I click "Clear Blacklist" and confirm
  Then the blacklist is emptied
  And I see "Blacklist cleared. Previously blocked contacts may appear in suggestions."
```

### Advanced Features

#### Scenario: Smart duplicate detection
```gherkin
Scenario: Prevent duplicate contact suggestions
  Given I have "John Doe <john@company.com>" in my contacts
  And I receive emails from "John Doe <jdoe@company.com>"
  When the system scans for suggestions
  Then it detects potential duplicate based on:
    | Check | Method |
    | Name similarity | Levenshtein distance < 3 |
    | Domain match | Same company domain |
    | Email pattern | Common email aliases |
  And "jdoe@company.com" is not suggested
  But a note is added to existing contact about alternate email
```

#### Scenario: Handling email groups and lists
```gherkin
Scenario: Filter out mailing lists and groups
  Given I receive emails from various sources:
    | Email | Type | Should Suggest |
    | team@company.com | Group email | No |
    | newsletter@service.com | Mailing list | No |
    | support@help.com | Support address | No |
    | john@personal.com | Individual | Yes |
    | ceo@client.com | Individual with role | Yes |
  When the system processes suggestions
  Then only individual contacts are suggested
  And system recognizes patterns:
    | Pattern | Classification |
    | Multiple recipients consistently | Group email |
    | No-reply patterns | Automated |
    | List headers present | Mailing list |
```

### Error Handling

#### Scenario: Gmail API rate limit exceeded
```gherkin
Scenario: Handle API rate limits gracefully
  Given the system is scanning Gmail
  And has made 900 API requests
  When the Gmail API returns 429 (Rate Limit Exceeded)
  Then the scan pauses automatically
  And I see a notification: "Scan paused due to Gmail limits. Will resume in 60 seconds."
  And a countdown timer shows remaining time
  And the scan automatically resumes after the cooldown
  And continues from where it left off
```

#### Scenario: OAuth token expiration
```gherkin
Scenario: Automatic token refresh
  Given I am using Gmail suggestions
  And my OAuth access token expires
  When the system attempts to fetch new suggestions
  Then it automatically uses the refresh token
  And obtains a new access token
  And continues the operation seamlessly
  And I am not interrupted or logged out
```

#### Scenario: Complete reauthorization required
```gherkin
Scenario: Handle revoked access
  Given my Gmail access has been revoked externally
  When I try to refresh suggestions
  Then I see an error message: "Gmail access has been revoked"
  And a "Reconnect Gmail" button appears
  And the Gmail Suggestions tab shows a disconnected state
  When I click "Reconnect Gmail"
  Then I go through the authorization flow again
```

### Performance and Limits

#### Scenario: Large inbox handling
```gherkin
Scenario: Process large inbox efficiently
  Given I have 50,000 emails in my inbox
  When I refresh Gmail suggestions
  Then the system:
    | Action | Details |
    | Limits initial scan | Most recent 1000 emails |
    | Uses date filtering | Last 90 days only |
    | Implements pagination | 50 emails per batch |
    | Shows progress | "Scanning... 450/1000" |
  And completes within 10 seconds
  And uses less than 200MB of memory
```

#### Scenario: Pagination of suggestions
```gherkin
Scenario: Load more Gmail contact suggestions
  Given I have scrolled to the bottom of the suggestion list
  And there are more suggestions available
  When I click "Load more"
  Then up to 10 additional suggestions are loaded
  And they are appended to the existing list
  And my scroll position remains unchanged
  And the "Load more" button is hidden if no more suggestions
```

#### Scenario: Undo rejection action
```gherkin
Scenario: Undo rejection shortly after action
  Given I have just rejected a contact "mistake@company.com"
  And the undo notification is visible
  When I click "Undo" within 5 seconds
  Then the contact is restored to the suggestions list
  And appears in its original position
  And the undo notification disappears
```

## Technical Implementation Notes

### API Integration
```typescript
// Gmail API configuration
const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/contacts.readonly'
];

// Batch request optimization
const BATCH_SIZE = 50;
const MAX_EMAILS_TO_SCAN = 1000;
const SCAN_PERIOD_DAYS = 90;

// Rate limiting configuration
const RATE_LIMIT_DELAY = 1000; // 1 second between batches
const MAX_RETRIES = 3;
const BACKOFF_MULTIPLIER = 2;
```

### Ranking Algorithm
```typescript
interface RelevanceFactors {
  recency: number;        // 0-1, based on days since last contact
  frequency: number;      // 0-1, based on email count
  bidirectional: number;  // 0-1, based on sent/received ratio
  meetings: number;       // 0-1, based on calendar interactions
}

// Weighted scoring
const WEIGHTS = {
  recency: 0.3,
  frequency: 0.3,
  bidirectional: 0.2,
  meetings: 0.2
};

// Calculate final score
function calculateRelevanceScore(factors: RelevanceFactors): number {
  return Object.entries(WEIGHTS).reduce((score, [factor, weight]) => {
    return score + (factors[factor] * weight);
  }, 0);
}
```

### Data Privacy
- All Gmail data processed locally on user's machine
- No email content stored permanently, only metadata
- Suggestions cache expires after 1 hour
- Blacklist stored locally in encrypted database
- No telemetry on email addresses or content
- OAuth tokens encrypted with system keychain
- Refresh tokens rotated on each use

### Performance Optimizations
1. **Incremental Scanning**: Only process new emails since last scan
2. **Smart Caching**: Cache suggestions for 1 hour to reduce API calls
3. **Background Processing**: Use Web Workers for email analysis
4. **Lazy Loading**: Load full email details only when needed
5. **Efficient Storage**: Store only essential metadata
6. **Connection Pooling**: Reuse API client connections
7. **Request Batching**: Combine multiple API calls

## Testing Strategy

### Integration Tests
```typescript
describe('Gmail Integration', () => {
  it('should complete OAuth flow successfully');
  it('should handle token refresh automatically');
  it('should respect rate limits with exponential backoff');
  it('should sync contacts without duplicates');
  it('should handle network failures gracefully');
  it('should clean up resources on error');
});
```

### Unit Tests
```typescript
describe('Contact Ranking Algorithm', () => {
  it('should rank by recency correctly');
  it('should weigh bidirectional communication higher');
  it('should filter out mailing lists');
  it('should detect duplicate contacts');
  it('should handle missing data gracefully');
  it('should normalize scores to 0-1 range');
});

describe('Email Parser', () => {
  it('should extract names from various formats');
  it('should parse company from email domain');
  it('should handle international characters');
  it('should detect group emails');
});
```

### End-to-End Tests
```typescript
describe('Contact Suggestion Flow', () => {
  it('should display suggestions after Gmail sync');
  it('should add contact with all fields populated');
  it('should persist blacklist across sessions');
  it('should handle large datasets efficiently');
  it('should recover from API errors');
  it('should maintain data consistency');
});
```

### Performance Tests
```typescript
describe('Performance Benchmarks', () => {
  it('should scan 1000 emails in under 10 seconds');
  it('should use less than 200MB memory');
  it('should handle 50 concurrent API requests');
  it('should cache effectively (90% hit rate)');
});
```

## Monitoring and Analytics

### Key Metrics to Track
1. **Adoption Rate**: % of users who connect Gmail
2. **Suggestion Quality**: % of suggestions accepted vs rejected
3. **Performance**: Average scan time and API calls used
4. **Errors**: OAuth failures, API errors, timeout rates
5. **Usage Patterns**: Frequency of refreshes, bulk operations
6. **Cache Efficiency**: Hit rate and memory usage
7. **User Satisfaction**: Feedback on suggestion quality

### Success Indicators
- 70% of users connect Gmail within first week
- 80% acceptance rate for suggestions
- <10 second scan time for 90% of users
- <0.1% error rate for API operations
- 90% positive feedback on suggestions
- 50% reduction in manual contact entry

### Analytics Events
```typescript
// Track key user actions
analytics.track('gmail_connected', { method: 'oauth' });
analytics.track('suggestions_refreshed', { count: suggestionsCount });
analytics.track('contact_added_from_suggestion', { relevanceScore });
analytics.track('contact_rejected', { reason: 'not_relevant' });
analytics.track('blacklist_updated', { action: 'add' | 'remove' | 'clear' });
```

## Security Considerations

### OAuth Security
- Use PKCE flow for additional security
- Store refresh tokens in system keychain
- Implement token rotation
- Monitor for suspicious authorization patterns
- Validate redirect URIs strictly
- Implement state parameter for CSRF protection

### Data Protection
- Encrypt suggestion cache at rest
- Clear sensitive data on logout
- Implement audit logging for data access
- Regular security reviews of Gmail permissions
- Implement data retention policies
- Use secure communication channels only

### Access Control
- Verify user owns the Gmail account
- Implement session timeout for OAuth tokens
- Log all data access for compliance
- Allow users to revoke access anytime
- Implement rate limiting per user

## Future Enhancements

### Phase 2 (Q2 2025)
1. **Email Signature Parsing**: Extract phone, title, company from signatures
2. **Attachment Analysis**: Find contacts from shared documents
3. **Smart Categorization**: Auto-tag as client, vendor, partner
4. **Bulk Import**: Import all Gmail contacts with smart filtering
5. **Email Thread Analysis**: Understand relationship context

### Phase 3 (Q3 2025)
1. **Predictive Suggestions**: ML-based importance prediction
2. **Relationship Insights**: Communication pattern analysis
3. **Team Suggestions**: Identify team members from group emails
4. **Calendar Integration**: Meeting-based relationship strength
5. **Smart Filters**: Custom rules for suggestions

### Phase 4 (Q4 2025)
1. **Multi-Account Support**: Multiple Gmail accounts per user
2. **Office 365 Integration**: Similar functionality for Outlook
3. **Smart Reminders**: Follow-up suggestions based on email patterns
4. **API for Third-Party**: Allow plugins to enhance suggestions
5. **Advanced Analytics**: Relationship network visualization

## Glossary

- **Blacklist**: Permanent list of emails to never suggest
- **Relevance Score**: Calculated importance of a contact (0-100)
- **Bidirectional Communication**: Both sent and received emails
- **Suggestion Cache**: Temporary storage of analyzed contacts
- **OAuth Refresh**: Automatic token renewal process
- **Batch Request**: Multiple API calls in single HTTP request
- **Rate Limiting**: API call restrictions to prevent overuse
- **Incremental Sync**: Processing only new data since last sync
- **Contact Metadata**: Non-content information about interactions

---

*Last Updated: January 2025*  
*Version: 1.0.0*  
*Status: Ready for Implementation*

## Change Log
- v1.0.0 (Jan 2025) - Initial specification created