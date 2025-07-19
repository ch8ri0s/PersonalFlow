# Gmail Services Module

This directory contains the modular Gmail service implementation, broken down from the original 1,781-line GmailService.ts into focused, single-responsibility modules.

## Architecture Overview

The Gmail service is split into specialized modules that handle different aspects of Gmail integration:

### Current Modules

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

### Planned Modules

#### `GmailAuthenticationService.ts` (~250 lines)
- OAuth2 client management
- Token refresh and validation
- Connection status management
- Credential storage/retrieval

#### `GmailApiService.ts` (~200 lines)
- Gmail API communication
- Message retrieval and parsing
- User profile management
- API error handling

#### `GmailCalendarService.ts` (~150 lines)
- Calendar API operations
- Event retrieval and processing
- Attendee management

#### `GmailContactSuggestionService.ts` (~400 lines)
- Main contact suggestion algorithm
- LLM-powered contact analysis
- Frequency-based scoring
- Contact deduplication

#### `GmailContactEnrichmentService.ts` (~200 lines)
- Contact detail enrichment
- Email signature extraction
- LLM field suggestions
- Interaction history building

#### `GmailSyncService.ts` (~200 lines)
- Contact interaction synchronization
- EmailMatcher integration
- Sync result management

#### `GmailFeedbackService.ts` (~400 lines)
- Suggestion feedback management
- Blacklist functionality
- Undo operations
- Analytics and reporting

#### `index.ts`
- Main Gmail service orchestrator
- Module coordination
- Public API exports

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