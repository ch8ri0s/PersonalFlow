# Gmail Services Module

This directory contains the modular Gmail service implementation, broken down from the original 1,781-line GmailService.ts into focused, single-responsibility modules.

## Architecture Overview

The Gmail service is split into specialized modules that handle different aspects of Gmail integration:

### Completed Modules

#### `types.ts`
- **Purpose**: Shared TypeScript interfaces and types
- **Contents**: GmailMessage, ContactSuggestion, CalendarEvent, authentication config types
- **Usage**: Import types across all Gmail service modules

#### `GmailUtilityService.ts` (~200 lines)
- **Purpose**: Email parsing and utility functions
- **Key Functions**:
  - `extractEmail()` - Extract email from "Name <email>" format
  - `extractName()` - Extract name from email string
  - `extractDomain()` - Get domain from email
  - `extractCompanyFromDomain()` - Derive company name from domain
  - `extractPhoneNumbers()` - Parse phone numbers from text
  - `extractCompanyFromSignature()` - Parse company from email signature
  - `formatName()` - Clean and format names
  - `calculateStringSimilarity()` - String comparison utility

#### `GmailFilteringService.ts` (~400 lines)
- **Purpose**: Email filtering and automated email detection (BDD compliant)
- **Key Functions**:
  - `isAutomatedEmail()` - Detect automated/system emails
  - `isFilteredEmail()` - Apply filtering rules
  - `isGroupEmail()` - Identify group/team emails
  - `calculateAutomationScore()` - Score automation likelihood
  - `getFilteringStats()` - Analytics for filtering performance
  - `createFilteringReport()` - Debugging and analysis reports
- **Features**:
  - Comprehensive automated email pattern detection
  - Mailing list identification
  - Content-based classification
  - Header analysis for automation indicators

#### `GmailAuthenticationService.ts` (~350 lines)
- **Purpose**: OAuth2 authentication and token management
- **Key Functions**:
  - `startOAuthFlow()` - Generate OAuth authorization URL
  - `handleOAuthCallback()` - Process OAuth callback with code
  - `getConnectionStatus()` - Check authentication status
  - `disconnect()` - Revoke tokens and clear credentials
  - `refreshTokenIfNeeded()` - Automatic token refresh
  - `setBiometricService()` - Enhanced security integration
- **Features**:
  - Secure credential storage with biometric integration
  - Automatic token refresh with retry logic
  - Connection validation and error handling

#### `GmailApiService.ts` (~300 lines)
- **Purpose**: Gmail API operations and message handling
- **Key Functions**:
  - `getRecentMessages()` - Fetch recent emails with filters
  - `getMessageDetail()` - Get detailed message information
  - `searchMessages()` - Search emails with queries
  - `getMessageBody()` - Extract message content
  - `getUserProfile()` - Get Gmail user information
- **Features**:
  - Comprehensive message parsing
  - Rate limiting and retry logic
  - Error handling with graceful degradation

#### `GmailCalendarService.ts` (~250 lines)
- **Purpose**: Google Calendar API operations
- **Key Functions**:
  - `getRecentCalendarEvents()` - Fetch calendar events
  - `searchCalendarEvents()` - Search events with filters
  - `getEventsWithAttendees()` - Find events with specific attendees
  - `getMeetingFrequency()` - Analyze meeting patterns
  - `getCalendarStats()` - Meeting analytics
- **Features**:
  - Attendee analysis and frequency tracking
  - Multi-calendar support
  - Meeting categorization

#### `GmailContactSuggestionService.ts` (~400 lines)
- **Purpose**: Main contact suggestion algorithm with LLM integration
- **Key Functions**:
  - `getContactSuggestions()` - Generate enhanced suggestions
  - `performLLMAnalysis()` - AI-powered relevance scoring
  - `mergeAndDeduplicateContacts()` - Contact consolidation
  - `performFallbackScoring()` - Non-LLM scoring algorithm
- **Features**:
  - LLM-powered contact analysis and scoring
  - Frequency-based contact analysis
  - Multi-source data aggregation (Gmail + Calendar)
  - Intelligent deduplication and merging

#### `GmailContactEnrichmentService.ts` (~350 lines)
- **Purpose**: Contact detail enrichment and field suggestions
- **Key Functions**:
  - `getContactDetail()` - Comprehensive contact information
  - `extractEmailSignature()` - Parse signatures for contact data
  - `getInteractionHistory()` - Build interaction timeline
  - `performLLMEnrichment()` - AI field suggestions
  - `getSimilarContacts()` - Find related contacts
- **Features**:
  - Email signature parsing for titles, companies, phones
  - LLM-powered field suggestions and enrichment
  - Interaction history building
  - Similar contact discovery

#### `GmailSyncService.ts` (~300 lines)
- **Purpose**: Contact interaction synchronization and integration
- **Key Functions**:
  - `syncContactInteractions()` - Sync email and calendar data
  - `syncContactSpecificInteractions()` - Individual contact sync
  - `getRecentInteractionSummary()` - Analytics and reporting
  - `matchInteractionsWithContacts()` - Contact matching
- **Features**:
  - Bi-directional sync with ContactEmailMatcher
  - Interaction recording and classification
  - Comprehensive sync statistics and reporting

#### `GmailFeedbackService.ts` (~400 lines)
- **Purpose**: Feedback management and blacklist functionality
- **Key Functions**:
  - `submitFeedback()` - Process user feedback
  - `rejectSuggestion()` / `undoRejection()` - Suggestion management
  - `getFeedbackAnalytics()` - Feedback analytics
  - `getBlacklistManagement()` - Blacklist interface data
- **Features**:
  - Suggestion rejection with undo functionality (30-second window)
  - Permanent blacklist management
  - Comprehensive feedback analytics
  - Data export for analysis

#### `index.ts` (~300 lines)
- **Purpose**: Main Gmail service orchestrator and public API
- **Key Functions**:
  - Service initialization and coordination
  - Unified public API for all Gmail functionality
  - Backward compatibility maintenance
  - Health checking and statistics
- **Features**:
  - Orchestrates all sub-services
  - Maintains backward compatibility
  - Comprehensive error handling
  - Service health monitoring

## Design Principles

### Single Responsibility Principle
Each module has a clear, focused purpose:
- Utilities handle parsing and formatting
- Filtering handles email classification
- Authentication handles OAuth flow
- API services handle external communication

### Dependency Injection
Services receive dependencies through constructors, enabling:
- Easy testing with mocks
- Clear dependency relationships
- Flexible configuration

### Error Handling
Consistent error handling patterns:
- Comprehensive logging with sanitized data
- Graceful degradation for non-critical operations
- Structured error responses

### Type Safety
Strong TypeScript typing throughout:
- Shared interfaces in `types.ts`
- Generic types for flexible APIs
- Runtime validation where needed

## Usage Examples

### Email Filtering
```typescript
import { GmailFilteringService } from './GmailFilteringService';

const filterService = new GmailFilteringService();

// Check if email is automated
const isAutomated = filterService.isAutomatedEmail(
  'noreply@company.com',
  'Weekly Newsletter',
  'This is an automated message...'
);

// Get detailed filtering report
const report = filterService.createFilteringReport(
  fromEmail,
  subject,
  content,
  headers
);
```

### Email Utilities
```typescript
import { GmailUtilityService } from './GmailUtilityService';

const utilityService = new GmailUtilityService();

// Extract clean email and name
const email = utilityService.extractEmail('John Doe <john@company.com>');
const name = utilityService.extractName('John Doe <john@company.com>');
const company = utilityService.extractCompanyFromDomain('company.com');
```

## Testing Strategy

Each module can be independently tested:

### Unit Tests
- Mock external dependencies (database, LLM, APIs)
- Test individual methods in isolation
- Validate edge cases and error conditions

### Integration Tests
- Test module interactions
- Validate data flow between services
- Test with real-like data scenarios

### Performance Tests
- Measure filtering performance on large email sets
- Validate memory usage with contact suggestions
- Test API rate limiting compliance

## Migration Notes

This modular structure maintains backward compatibility with the original GmailService interface while providing:

1. **Better Maintainability**: Easier to locate and modify specific functionality
2. **Improved Testing**: Each module can be tested independently
3. **Enhanced Reusability**: Utility functions can be used across modules
4. **Clearer Dependencies**: Explicit service relationships
5. **Performance Benefits**: Modules can be lazy-loaded as needed

## Development Guidelines

### Adding New Modules
1. Create module in this directory
2. Export types in `types.ts` if needed
3. Follow naming convention: `Gmail[Purpose]Service.ts`
4. Add comprehensive JSDoc documentation
5. Include error handling and logging
6. Update this README with module description

### Code Standards
- Use TypeScript strict mode
- Include comprehensive error handling
- Sanitize sensitive data in logs
- Follow existing patterns for consistency
- Add unit tests for new functionality

## Dependencies

### Internal Dependencies
- `../../utils/logger` - Structured logging
- `../BaseService` - Common service patterns
- `../LLMContactAnalyzer` - AI-powered analysis
- `../ContactEmailMatcher` - Email matching logic

### External Dependencies
- `googleapis` - Gmail and Calendar APIs
- `google-auth-library` - OAuth2 authentication
- Node.js crypto modules for secure operations

## Performance Considerations

### Filtering Performance
- Email filtering designed for batch processing
- Pattern matching optimized for common cases
- Caching for repeated pattern evaluations

### Memory Management
- Services designed to be stateless where possible
- Large data sets processed in batches
- Explicit cleanup in shutdown methods

### API Rate Limiting
- Built-in respect for Gmail API limits
- Exponential backoff for rate limit errors
- Batch operations where supported by APIs